import path from "node:path";
import { fileURLToPath } from "node:url";

import { utcFromLocal } from "@barberia/core";
import dotenv from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createAppointment, getAvailableSlots, holdSlot } from "./index";
import type { PrismaClient } from "../generated/client/index.js";
import { createPrismaClient } from "./index";

const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, "../../../.env"), quiet: true });

const TZ = "America/Bogota";
const DATE = "2027-03-15"; // futuro (nowMin = null), lunes
const suffix = Date.now().toString();

let base: PrismaClient;
let tenantId: string;
let barberId: string;
let serviceId: string;
let customerId: string;

beforeAll(async () => {
  base = createPrismaClient();
  const tenant = await base.tenant.create({
    data: { nombre: "Agenda Test", slug: `ag-${suffix}` },
  });
  tenantId = tenant.id; // paso 15, colchón 10 por defecto
  const barber = await base.barber.create({
    data: { tenantId, nombre: "Barbero", comisionPct: "50" },
  });
  barberId = barber.id;
  const service = await base.service.create({
    data: { tenantId, nombre: "Corte", duracionMin: 30, precio: "25000" },
  });
  serviceId = service.id;
  const customer = await base.customer.create({
    data: { tenantId, nombre: "Cliente", apellido: "Test", celular: `+57301${suffix.slice(-7)}` },
  });
  customerId = customer.id;

  // Horario 9:00–17:00 (540–1020) todos los días, para que DATE tenga jornada.
  for (let dia = 0; dia <= 6; dia++) {
    await base.barberSchedule.create({
      data: { tenantId, barberId, diaSemana: dia, horaInicio: 540, horaFin: 1020 },
    });
  }
});

afterAll(async () => {
  if (base) {
    await base.tenant.deleteMany({ where: { id: tenantId } });
    await base.$disconnect();
  }
});

describe("motor de agenda (capa de datos)", () => {
  it("ofrece horas desde las 9:00 locales, alineadas al paso", async () => {
    const slots = await getAvailableSlots(base, tenantId, { barberId, serviceId, dateKey: DATE });
    expect(slots.length).toBeGreaterThan(0);
    expect(slots[0]?.getTime()).toBe(utcFromLocal(DATE, 540, TZ).getTime()); // 9:00 local
  });

  it("apartar una hora la retira de la disponibilidad", async () => {
    const before = await getAvailableSlots(base, tenantId, { barberId, serviceId, dateKey: DATE });
    const target = before[0]!;
    const hold = await holdSlot(base, tenantId, { barberId, serviceId, startUtc: target });
    expect(hold?.token).toBeTruthy();

    const after = await getAvailableSlots(base, tenantId, { barberId, serviceId, dateKey: DATE });
    expect(after.some((s) => s.getTime() === target.getTime())).toBe(false);
  });

  it("crear una cita la fija y bloquea doble-reserva en el mismo horario", async () => {
    const slots = await getAvailableSlots(base, tenantId, { barberId, serviceId, dateKey: DATE });
    const target = slots[0]!;

    const appt = await createAppointment(base, tenantId, {
      barberId,
      serviceId,
      customerId,
      startUtc: target,
      origen: "WEB",
    });
    expect(appt.estado).toBe("PENDIENTE");

    // Ya no se ofrece ese horario…
    const after = await getAvailableSlots(base, tenantId, { barberId, serviceId, dateKey: DATE });
    expect(after.some((s) => s.getTime() === target.getTime())).toBe(false);

    // …y crear otra cita en el mismo inicio es rechazado.
    await expect(
      createAppointment(base, tenantId, {
        barberId,
        serviceId,
        customerId,
        startUtc: target,
        origen: "WEB",
      }),
    ).rejects.toThrow();
  });

  it("un día libre (LIBRE) no ofrece horas", async () => {
    const libreDate = "2027-03-16";
    await base.scheduleException.create({
      data: { tenantId, barberId, fecha: new Date(`${libreDate}T00:00:00.000Z`), tipo: "LIBRE" },
    });
    const slots = await getAvailableSlots(base, tenantId, {
      barberId,
      serviceId,
      dateKey: libreDate,
    });
    expect(slots).toHaveLength(0);
  });
});
