import path from "node:path";
import { fileURLToPath } from "node:url";

import dotenv from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createPrismaClient, createTenantClient, withTenant } from "./index";
import type { PrismaClient } from "../generated/client/index.js";

// Pruebas de INTEGRACIÓN: validan el aislamiento multi-tenant de ADR-0002 (capa de aplicación +
// RLS) contra la BD de desarrollo. Requieren Postgres arriba (ver `pnpm dev:up`).
const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, "../../../.env"), quiet: true });

const suffix = Date.now().toString();
let base: PrismaClient;
let tenantA: string;
let tenantB: string;

beforeAll(async () => {
  base = createPrismaClient();
  const a = await base.tenant.create({
    data: { nombre: "Aislamiento A", slug: `iso-a-${suffix}` },
  });
  const b = await base.tenant.create({
    data: { nombre: "Aislamiento B", slug: `iso-b-${suffix}` },
  });
  tenantA = a.id;
  tenantB = b.id;

  // Cada tenant siembra un barbero y un cliente propios a través de su vista restringida.
  await withTenant(base, tenantA, async (tx) => {
    await tx.barber.create({ data: { tenantId: tenantA, nombre: "Barbero A", comisionPct: "50" } });
    await tx.customer.create({
      data: {
        tenantId: tenantA,
        nombre: "Cliente",
        apellido: "A",
        celular: `+57300${suffix.slice(-7)}`,
      },
    });
  });
  await withTenant(base, tenantB, async (tx) => {
    await tx.barber.create({ data: { tenantId: tenantB, nombre: "Barbero B", comisionPct: "50" } });
  });
});

afterAll(async () => {
  if (base) {
    await base.tenant.deleteMany({ where: { id: { in: [tenantA, tenantB] } } });
    await base.$disconnect();
  }
});

describe("aislamiento multi-tenant", () => {
  it("una barbería solo ve sus propios datos (lectura filtrada)", async () => {
    const barberosA = await withTenant(base, tenantA, (tx) => tx.barber.findMany());
    expect(barberosA).toHaveLength(1);
    expect(barberosA[0]?.nombre).toBe("Barbero A");
    expect(barberosA.every((b) => b.tenantId === tenantA)).toBe(true);
  });

  it("no puede leer por id un registro de otro tenant (findUnique con extendedWhereUnique)", async () => {
    const [barberoB] = await withTenant(base, tenantB, (tx) => tx.barber.findMany());
    expect(barberoB).toBeDefined();

    // Con el cliente de A, buscar el id del barbero de B devuelve null (filtro por tenantId).
    const fugado = await withTenant(base, tenantA, (tx) =>
      tx.barber.findUnique({ where: { id: barberoB!.id } }),
    );
    expect(fugado).toBeNull();
  });

  it("al escribir, el tenant del cliente sobre-escribe cualquier tenantId del payload (no se puede escribir en otra barbería)", async () => {
    const clienteA = createTenantClient(base, tenantA);
    // Intentamos colar tenantId=B desde el cliente de A: debe quedar con tenantId=A.
    const creado = await clienteA.barber.create({
      data: { tenantId: tenantB, nombre: "Intruso", comisionPct: "10" },
    });
    expect(creado.tenantId).toBe(tenantA);

    // Y B no lo ve.
    const visibleEnB = await withTenant(base, tenantB, (tx) =>
      tx.barber.findMany({ where: { nombre: "Intruso" } }),
    );
    expect(visibleEnB).toHaveLength(0);
  });

  it("RLS deny-by-default: sin tenant fijado, el rol de app no ve ninguna fila (defensa en profundidad)", async () => {
    const rows = await base.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL ROLE "barberia_app"`;
      return tx.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM "Barber"`;
    });
    expect(Number(rows[0]?.n)).toBe(0);
  });

  it("RLS WITH CHECK: una escritura cruda hacia otro tenant es rechazada por el motor", async () => {
    await expect(
      withTenant(base, tenantA, async (tx) => {
        await tx.$executeRaw`
          INSERT INTO "Barber" (id, "tenantId", nombre, "comisionPct", "updatedAt")
          VALUES (${`rawhack-${suffix}`}, ${tenantB}, 'Hack', 50, now())
        `;
      }),
    ).rejects.toThrow();
  });
});
