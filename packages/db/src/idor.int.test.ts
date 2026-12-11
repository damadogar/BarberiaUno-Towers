import path from "node:path";
import { fileURLToPath } from "node:url";

import dotenv from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  BarberError,
  CustomerError,
  createPrismaClient,
  getAvailableSlots,
  getBarberDetail,
  getBookingCatalog,
  getCustomerDetail,
  holdSlot,
  withTenant,
} from "./index";
import type { PrismaClient } from "../generated/client/index.js";

// Pruebas de INTEGRACIÓN (MT-5): IDOR por id cruzado. Con el tenant A resuelto, pedir recursos de B
// por id (barbero/servicio/cliente) nunca debe devolver datos de B. Requieren Postgres (`pnpm dev:up`).
const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, "../../../.env"), quiet: true });

const suffix = Date.now().toString();
// Día lejano (30 días) en la zona de la barbería: evita que "ahora" recorte las horas pasadas.
const dateKey = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(
  new Date(Date.now() + 30 * 86_400_000),
);

let base: PrismaClient;
let tenantA: string;
let tenantB: string;
let aBarberId = "";
let aServiceId = "";
let bBarberId = "";
let bServiceId = "";
let bCustomerId = "";

beforeAll(async () => {
  base = createPrismaClient();
  const a = await base.tenant.create({ data: { nombre: "IDOR A", slug: `idor-a-${suffix}` } });
  const b = await base.tenant.create({ data: { nombre: "IDOR B", slug: `idor-b-${suffix}` } });
  tenantA = a.id;
  tenantB = b.id;

  // A: un barbero y un servicio propios (control positivo de su propio catálogo).
  await withTenant(base, tenantA, async (tx) => {
    const barber = await tx.barber.create({
      data: { tenantId: tenantA, nombre: "Barbero A", comisionPct: "50" },
    });
    const service = await tx.service.create({
      data: { tenantId: tenantA, nombre: "Corte A", duracionMin: 30, precio: "25000" },
    });
    aBarberId = barber.id;
    aServiceId = service.id;
  });

  // B: barbero con jornada todos los días, servicio, enlace barbero-servicio y un cliente.
  await withTenant(base, tenantB, async (tx) => {
    const barber = await tx.barber.create({
      data: { tenantId: tenantB, nombre: "Barbero B", comisionPct: "50" },
    });
    const service = await tx.service.create({
      data: { tenantId: tenantB, nombre: "Corte B", duracionMin: 30, precio: "30000" },
    });
    // Jornada 08:00–18:00 los 7 días (evita fragilidad por el día de la semana del dateKey).
    for (let dia = 0; dia < 7; dia++) {
      await tx.barberSchedule.create({
        data: { tenantId: tenantB, barberId: barber.id, diaSemana: dia, horaInicio: 480, horaFin: 1080 },
      });
    }
    await tx.barberService.create({
      data: { tenantId: tenantB, barberId: barber.id, serviceId: service.id },
    });
    const customer = await tx.customer.create({
      data: { tenantId: tenantB, nombre: "Cliente", apellido: "B", celular: `+57301${suffix.slice(-7)}` },
    });
    bBarberId = barber.id;
    bServiceId = service.id;
    bCustomerId = customer.id;
  });
});

afterAll(async () => {
  if (base) {
    await base.tenant.deleteMany({ where: { id: { in: [tenantA, tenantB] } } });
    await base.$disconnect();
  }
});

describe("IDOR multi-tenant (id cruzado)", () => {
  it("el catálogo de A no incluye barbero/servicio de B; B sí ve los suyos", async () => {
    const catA = await getBookingCatalog(base, tenantA);
    const catB = await getBookingCatalog(base, tenantB);

    expect(catB.barbers.map((x) => x.id)).toContain(bBarberId);
    expect(catB.services.map((x) => x.id)).toContain(bServiceId);

    expect(catA.barbers.map((x) => x.id)).not.toContain(bBarberId);
    expect(catA.services.map((x) => x.id)).not.toContain(bServiceId);
    // Control: A sí ve lo suyo.
    expect(catA.barbers.map((x) => x.id)).toContain(aBarberId);
    expect(catA.services.map((x) => x.id)).toContain(aServiceId);
  });

  it("disponibilidad: B tiene horas; A, pidiendo el barbero/servicio de B, recibe vacío", async () => {
    const slotsB = await getAvailableSlots(base, tenantB, {
      barberId: bBarberId,
      serviceId: bServiceId,
      dateKey,
    });
    expect(slotsB.length).toBeGreaterThan(0); // control positivo: la ruta funciona para el dueño

    const slotsLeakedToA = await getAvailableSlots(base, tenantA, {
      barberId: bBarberId,
      serviceId: bServiceId,
      dateKey,
    });
    expect(slotsLeakedToA).toEqual([]);
  });

  it("apartar: A no puede apartar una hora del barbero/servicio de B", async () => {
    const [primera] = await getAvailableSlots(base, tenantB, {
      barberId: bBarberId,
      serviceId: bServiceId,
      dateKey,
    });
    expect(primera).toBeInstanceOf(Date);

    const hold = await holdSlot(base, tenantA, {
      barberId: bBarberId,
      serviceId: bServiceId,
      startUtc: primera!,
    });
    expect(hold).toBeNull();
  });

  it("ficha de cliente: A no puede leer el cliente de B por id", async () => {
    await expect(getCustomerDetail(base, tenantA, bCustomerId)).rejects.toBeInstanceOf(CustomerError);
    // Control: B sí puede.
    const ok = await getCustomerDetail(base, tenantB, bCustomerId);
    expect(ok.id).toBe(bCustomerId);
  });

  it("ficha de barbero: A no puede leer el barbero de B por id", async () => {
    await expect(getBarberDetail(base, tenantA, bBarberId)).rejects.toBeInstanceOf(BarberError);
    // Control: B sí puede.
    const ok = await getBarberDetail(base, tenantB, bBarberId);
    expect(ok.id).toBe(bBarberId);
  });
});
