import path from "node:path";
import { fileURLToPath } from "node:url";

import dotenv from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createPrismaClient, exportTenantPii, HabeasDataError, purgeTenant } from "./index";
import type { PrismaClient } from "../generated/client/index.js";

// Pruebas de INTEGRACIÓN (MT-7.8): export y borrado de PII por tenant. Requieren Postgres
// (`pnpm dev:up`). Usan tenants efímeros propios, no el seed.
const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, "../../../.env"), quiet: true });

const suffix = Date.now().toString();
let base: PrismaClient;
let tenantA: string;
let tenantB: string;

async function seedPii(tenantId: string, celular: string) {
  const customer = await base.customer.create({
    data: { tenantId, nombre: "Cliente", apellido: "Prueba", celular, correo: "c@demo.test" },
  });
  await base.consent.create({
    data: { tenantId, customerId: customer.id, tipo: "TRATAMIENTO_DATOS", versionPolitica: "v1" },
  });
  const conv = await base.conversation.create({ data: { tenantId, celular } });
  await base.messageLog.create({
    data: { tenantId, conversationId: conv.id, direccion: "ENTRANTE", tipo: "TEXTO" },
  });
  await base.phoneVerification.create({
    data: {
      tenantId,
      celular,
      codigoHash: "hash",
      expiraEn: new Date(Date.now() + 600_000),
    },
  });
  await base.auditLog.create({ data: { tenantId, accion: "prueba", entidad: "test" } });
  return customer.id;
}

beforeAll(async () => {
  base = createPrismaClient();
  const a = await base.tenant.create({ data: { nombre: "HD A", slug: `hd-a-${suffix}` } });
  const b = await base.tenant.create({ data: { nombre: "HD B", slug: `hd-b-${suffix}` } });
  tenantA = a.id;
  tenantB = b.id;
});

afterAll(async () => {
  if (base) {
    await base.tenant.deleteMany({ where: { id: { in: [tenantA, tenantB] } } });
    await base.$disconnect();
  }
});

describe("exportTenantPii", () => {
  it("exporta solo los datos del tenant pedido (aislamiento)", async () => {
    await seedPii(tenantA, `+57300${suffix.slice(-7)}`);
    await seedPii(tenantB, `+57301${suffix.slice(-7)}`);

    const dump = await exportTenantPii(base, tenantA);
    expect(dump.tenant?.slug).toBe(`hd-a-${suffix}`);
    expect(dump.customers.length).toBe(1);
    expect(dump.consents.length).toBe(1);
    expect(dump.conversations.length).toBe(1);
    expect(dump.messageLogs.length).toBe(1);
    expect(dump.phoneVerifications.length).toBe(1);
    expect(dump.auditLogs.length).toBeGreaterThanOrEqual(1);
    // Ninguna fila del tenant B se cuela.
    const celulares = (dump.customers as { celular: string }[]).map((c) => c.celular);
    expect(celulares.every((c) => c.startsWith("+57300"))).toBe(true);
  });

  it("rechaza tenantId vacío", async () => {
    await expect(exportTenantPii(base, "")).rejects.toBeInstanceOf(HabeasDataError);
  });
});

describe("purgeTenant", () => {
  it("exige confirmación que coincida con el tenantId", async () => {
    await expect(purgeTenant(base, tenantB, { confirmTenantId: "otro" })).rejects.toBeInstanceOf(
      HabeasDataError,
    );
  });

  it("borra el tenant y sus datos en cascada", async () => {
    const victima = await base.tenant.create({
      data: { nombre: "HD Purge", slug: `hd-purge-${suffix}` },
    });
    await seedPii(victima.id, `+57309${suffix.slice(-7)}`);

    const res = await purgeTenant(base, victima.id, { confirmTenantId: victima.id });
    expect(res.nombre).toBe("HD Purge");

    expect(await base.tenant.findUnique({ where: { id: victima.id } })).toBeNull();
    expect(await base.customer.count({ where: { tenantId: victima.id } })).toBe(0);
    expect(await base.consent.count({ where: { tenantId: victima.id } })).toBe(0);
    expect(await base.phoneVerification.count({ where: { tenantId: victima.id } })).toBe(0);
  });

  it("falla si el tenant no existe", async () => {
    await expect(
      purgeTenant(base, "no-existe", { confirmTenantId: "no-existe" }),
    ).rejects.toBeInstanceOf(HabeasDataError);
  });
});
