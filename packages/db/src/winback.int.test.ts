import path from "node:path";
import { fileURLToPath } from "node:url";

import dotenv from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createPrismaClient, processDueWinback, setLoyaltyConfig } from "./index";
import type { PrismaClient } from "../generated/client/index.js";

// Pruebas de INTEGRACIÓN (Etapa 4): "te extrañamos". Requieren Postgres.
const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, "../../../.env"), quiet: true });

const suffix = Date.now().toString();
let base: PrismaClient;
let tenantId: string;
let barberId: string;
let serviceId: string;
const celInactivo = `+57310${suffix.slice(-7)}`;
const celSinPromo = `+57311${suffix.slice(-7)}`;

const DIA = 86_400_000;

async function crearCitaAtendida(customerId: string, diasAtras: number): Promise<void> {
  const inicio = new Date(Date.now() - diasAtras * DIA);
  const appt = await base.appointment.create({
    data: {
      tenantId,
      customerId,
      barberId,
      serviceId,
      inicio,
      fin: new Date(inicio.getTime() + 30 * 60_000),
      estado: "ATENDIDA",
      origen: "WEB",
    },
  });
  await base.serviceClosure.create({
    data: {
      tenantId,
      appointmentId: appt.id,
      asistio: true,
      valorCobrado: "25000",
      precioLista: "25000",
      comisionPct: "50",
      gananciaBarbero: "12500",
      gananciaBarberia: "12500",
    },
  });
}

beforeAll(async () => {
  base = createPrismaClient();
  const tenant = await base.tenant.create({
    data: { nombre: "Winback A", slug: `winback-a-${suffix}`, plan: "PRO" },
  });
  tenantId = tenant.id;
  await setLoyaltyConfig(base, tenantId, {
    visitasActivo: false,
    cortesGratisCada: 10,
    cumpleanosActivo: true,
    winbackActivo: true,
    winbackDiasInactivo: 60,
  });
  const barber = await base.barber.create({
    data: { tenantId, nombre: "B", comisionPct: "50" },
  });
  barberId = barber.id;
  const service = await base.service.create({
    data: { tenantId, nombre: "Corte", duracionMin: 30, precio: "25000" },
  });
  serviceId = service.id;
});

afterAll(async () => {
  if (base) {
    await base.tenant.deleteMany({ where: { id: tenantId } });
    await base.$disconnect();
  }
});

describe("processDueWinback", () => {
  it("avisa al inactivo que aceptó marketing, una vez por ausencia", async () => {
    const inactivo = await base.customer.create({
      data: {
        tenantId,
        nombre: "Inactivo",
        apellido: "Uno",
        celular: celInactivo,
        aceptaMarketing: true,
      },
    });
    await crearCitaAtendida(inactivo.id, 70); // 1 visita hace 70 días, umbral 60 → aplica

    const sinPromo = await base.customer.create({
      data: {
        tenantId,
        nombre: "SinPromo",
        apellido: "Dos",
        celular: celSinPromo,
        aceptaMarketing: false,
      },
    });
    await crearCitaAtendida(sinPromo.id, 90);

    const enviados: { to: string; body: string }[] = [];
    const messenger = {
      sendText: async (m: { to: string; body: string }) => {
        enviados.push(m);
      },
    };

    const r1 = await processDueWinback({ base, messenger, now: new Date() });
    expect(r1.sent).toBeGreaterThanOrEqual(1);
    // El inactivo con permiso recibió mensaje; el que NO aceptó marketing, no.
    expect(enviados.some((m) => m.to === celInactivo)).toBe(true);
    expect(enviados.some((m) => m.to === celSinPromo)).toBe(false);

    const marcado = await base.customer.findUnique({
      where: { id: inactivo.id },
      select: { winbackSentAt: true },
    });
    expect(marcado?.winbackSentAt).not.toBeNull();

    // Segunda corrida inmediata: no reenvía (mismo episodio).
    const enviados2: { to: string; body: string }[] = [];
    const r2 = await processDueWinback({
      base,
      messenger: { sendText: async (m) => void enviados2.push(m) },
      now: new Date(),
    });
    expect(enviados2.some((m) => m.to === celInactivo)).toBe(false);
    void r2;

    // El cliente vuelve (nueva visita HOY) y luego se inactiva de nuevo → nuevo episodio.
    await crearCitaAtendida(inactivo.id, 0);
    // Avanzamos el "ahora" 70 días para que la nueva visita quede fuera del umbral.
    const futuro = new Date(Date.now() + 70 * DIA);
    const enviados3: { to: string; body: string }[] = [];
    await processDueWinback({
      base,
      messenger: { sendText: async (m) => void enviados3.push(m) },
      now: futuro,
    });
    expect(enviados3.some((m) => m.to === celInactivo)).toBe(true);
  });
});
