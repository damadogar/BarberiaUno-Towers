import path from "node:path";
import { fileURLToPath } from "node:url";

import dotenv from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  createPrismaClient,
  getRatingContext,
  processDueRatingRequests,
  submitRating,
  verifyRatingToken,
} from "./index";
import type { PrismaClient } from "../generated/client/index.js";

// Pruebas de INTEGRACIÓN (Etapa 4): solicitud de calificación + guardado. Requieren Postgres.
const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, "../../../.env"), quiet: true });

const suffix = Date.now().toString();
const secret = "secreto-int-ratings";
let base: PrismaClient;
let tenantId: string;
let appointmentId: string;

beforeAll(async () => {
  base = createPrismaClient();
  // Plan PRO → la feature RATINGS queda activa (sin suscripción se asume ACTIVA).
  const tenant = await base.tenant.create({
    data: { nombre: "Rate A", slug: `rate-a-${suffix}`, plan: "PRO" },
  });
  tenantId = tenant.id;
  const barber = await base.barber.create({
    data: { tenantId, nombre: "Barbero Rate", comisionPct: "50" },
  });
  const service = await base.service.create({
    data: { tenantId, nombre: "Corte", duracionMin: 30, precio: "25000" },
  });
  const customer = await base.customer.create({
    data: { tenantId, nombre: "Cliente", apellido: "Rate", celular: `+57302${suffix.slice(-7)}` },
  });
  const inicio = new Date(Date.now() - 3 * 3_600_000); // hace 3 h → dentro de la ventana (2–72 h)
  const appt = await base.appointment.create({
    data: {
      tenantId,
      customerId: customer.id,
      barberId: barber.id,
      serviceId: service.id,
      inicio,
      fin: new Date(inicio.getTime() + 30 * 60_000),
      estado: "ATENDIDA",
      origen: "WEB",
    },
  });
  appointmentId = appt.id;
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
});

afterAll(async () => {
  if (base) {
    await base.tenant.deleteMany({ where: { id: tenantId } });
    await base.$disconnect();
  }
});

describe("processDueRatingRequests", () => {
  it("envía la solicitud una vez y es idempotente", async () => {
    const enviados: { to: string; body: string }[] = [];
    const messenger = {
      sendText: async (m: { to: string; body: string }) => {
        enviados.push(m);
      },
    };
    const baseUrlFor = () => "https://demo.test";

    const r1 = await processDueRatingRequests({ base, messenger, secret, baseUrlFor });
    expect(r1.sent).toBeGreaterThanOrEqual(1);
    // El mensaje lleva un enlace /calificar/<token> con token válido para esta cita.
    const msg = enviados.find((m) => m.body.includes("/calificar/"));
    expect(msg).toBeDefined();
    const token = msg!.body.split("/calificar/")[1]!.trim();
    expect(verifyRatingToken(token, secret)).toBe(appointmentId);

    // La cita quedó marcada como solicitada.
    const appt = await base.appointment.findUnique({
      where: { id: appointmentId },
      select: { ratingRequestedAt: true },
    });
    expect(appt?.ratingRequestedAt).not.toBeNull();

    // Segunda corrida: no reenvía (ya tiene ratingRequestedAt).
    const r2 = await processDueRatingRequests({ base, messenger, secret, baseUrlFor });
    const reenvio = r2.sent;
    expect(reenvio).toBe(0);
  });
});

describe("getRatingContext + submitRating", () => {
  it("guarda una calificación y marca la cita como ya calificada", async () => {
    const ctx1 = await getRatingContext(base, appointmentId);
    expect(ctx1?.yaCalificada).toBe(false);
    expect(ctx1?.barberoNombre).toBe("Barbero Rate");

    const res = await submitRating(base, appointmentId, {
      barbero: 5,
      servicio: 4,
      herramientas: 5,
      higiene: 5,
      comentario: "Excelente",
    });
    expect(res.ok).toBe(true);

    const ctx2 = await getRatingContext(base, appointmentId);
    expect(ctx2?.yaCalificada).toBe(true);

    // Segundo intento: ya calificada, no duplica.
    const dup = await submitRating(base, appointmentId, {
      barbero: 1,
      servicio: 1,
      herramientas: 1,
      higiene: 1,
    });
    expect(dup.ok).toBe(false);
    expect(dup.yaCalificada).toBe(true);
    expect(await base.rating.count({ where: { appointmentId } })).toBe(1);
  });

  it("rechaza puntajes fuera de 1–5", async () => {
    // una cita nueva sin calificar
    const customer = await base.customer.create({
      data: { tenantId, nombre: "C2", apellido: "R", celular: `+57303${suffix.slice(-7)}` },
    });
    const barber = await base.barber.findFirst({ where: { tenantId } });
    const service = await base.service.findFirst({ where: { tenantId } });
    const inicio = new Date(Date.now() - 4 * 3_600_000);
    const appt = await base.appointment.create({
      data: {
        tenantId,
        customerId: customer.id,
        barberId: barber!.id,
        serviceId: service!.id,
        inicio,
        fin: new Date(inicio.getTime() + 30 * 60_000),
        estado: "ATENDIDA",
        origen: "WEB",
      },
    });
    await expect(
      submitRating(base, appt.id, { barbero: 6, servicio: 3, herramientas: 3, higiene: 3 }),
    ).rejects.toThrow();
  });
});
