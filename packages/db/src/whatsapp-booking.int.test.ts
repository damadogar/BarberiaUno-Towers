import path from "node:path";
import { fileURLToPath } from "node:url";

import dotenv from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createPrismaClient, handleInboundMessage } from "./index";
import type { PrismaClient } from "../generated/client/index.js";

const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, "../../../.env"), quiet: true });

const suffix = Date.now().toString();
let base: PrismaClient;
let tenantId: string;
const now = new Date("2026-12-14T15:00:00Z"); // mediodía en Bogotá, aprox.
const common = { brandName: "WA Book", bookingUrl: "https://wa-book.example.com", now };

beforeAll(async () => {
  base = createPrismaClient();
  const t = await base.tenant.create({ data: { nombre: "WA Book", slug: `wa-book-${suffix}` } });
  tenantId = t.id;
  const service = await base.service.create({
    data: { tenantId, nombre: "Corte clásico", duracionMin: 30, precio: "30000" },
  });
  const barber = await base.barber.create({
    data: { tenantId, nombre: "Diego Luna", comisionPct: "40" },
  });
  await base.barberService.create({ data: { tenantId, barberId: barber.id, serviceId: service.id } });
  // Horario 9:00–18:00 todos los días, para que cualquier día futuro tenga cupos.
  for (let dia = 0; dia < 7; dia++) {
    await base.barberSchedule.create({
      data: { tenantId, barberId: barber.id, diaSemana: dia, horaInicio: 540, horaFin: 1080 },
    });
  }
});

afterAll(async () => {
  if (base) {
    await base.tenant.delete({ where: { id: tenantId } });
    await base.$disconnect();
  }
});

async function send(celular: string, text: string) {
  return handleInboundMessage({ base, tenantId, celular, text, ...common });
}

describe("reserva paso a paso por chat", () => {
  it("completa el flujo y crea la cita (origen WHATSAPP)", async () => {
    const cel = "+573001110000";

    const r1 = await send(cel, "reservar");
    expect(r1.replies[0]).toContain("Corte clásico");

    const r2 = await send(cel, "1"); // elige el servicio
    expect(r2.replies[0]).toContain("Diego Luna");
    expect(r2.replies[0].toLowerCase()).toContain("cualquiera");

    const r3 = await send(cel, "1"); // elige el barbero
    expect(r3.replies[0].toLowerCase()).toContain("día");

    const r4 = await send(cel, "mañana"); // elige el día
    expect(r4.replies[0]).toMatch(/a\.\s?m\.|p\.\s?m\./);

    const r5 = await send(cel, "1"); // elige la hora → nuevo cliente, pide nombre
    expect(r5.replies[0].toLowerCase()).toContain("nombre");

    const r6 = await send(cel, "Juan Pérez"); // da el nombre → resumen
    expect(r6.replies[0]).toContain("Confirmemos");
    expect(r6.replies[0]).toContain("Corte clásico");

    const r7 = await send(cel, "sí"); // confirma
    expect(r7.replies[0]).toContain("Juan");

    const citas = await base.appointment.count({ where: { tenantId, origen: "WHATSAPP" } });
    expect(citas).toBe(1);

    // El flujo quedó cerrado.
    const convo = await base.conversation.findFirst({ where: { tenantId, celular: cel } });
    expect(convo?.flujoReserva).toBeNull();
  });

  it("permite cancelar a mitad del flujo", async () => {
    const cel = "+573002220000";
    await send(cel, "reservar");
    const r = await send(cel, "cancelar");
    expect(r.replies[0].toLowerCase()).toContain("cancel");
    const convo = await base.conversation.findFirst({ where: { tenantId, celular: cel } });
    expect(convo?.flujoReserva).toBeNull();
  });
});
