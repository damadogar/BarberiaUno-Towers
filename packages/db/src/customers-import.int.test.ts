import path from "node:path";
import { fileURLToPath } from "node:url";

import type { CustomerImportRow } from "@barberia/core";
import dotenv from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createPrismaClient, importCustomers } from "./index";
import type { PrismaClient } from "../generated/client/index.js";

const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, "../../../.env"), quiet: true });

const suffix = Date.now().toString();
let base: PrismaClient;
let tenantId: string;
const cel = (n: string) => `+5730${n}${suffix.slice(-6)}`;

function row(partial: Partial<CustomerImportRow> & { celular: string; nombre: string }): CustomerImportRow {
  return {
    apellido: "",
    correo: null,
    cumpleanosDia: null,
    cumpleanosMes: null,
    cumpleanosAno: null,
    aceptaDatos: null,
    aceptaMarketing: false,
    fidelizado: false,
    clienteDesde: null,
    ...partial,
  };
}

beforeAll(async () => {
  base = createPrismaClient();
  const t = await base.tenant.create({
    data: { nombre: "Import A", slug: `import-a-${suffix}`, plan: "PRO" },
  });
  tenantId = t.id;
  // Cliente existente para probar la actualización (upsert por celular).
  await base.customer.create({
    data: { tenantId, nombre: "Viejo", apellido: "Nombre", celular: cel("1") },
  });
});

afterAll(async () => {
  if (base) {
    await base.tenant.deleteMany({ where: { id: tenantId } });
    await base.$disconnect();
  }
});

describe("importCustomers", () => {
  it("crea, actualiza, respeta consentimiento y deduplica", async () => {
    const rows: CustomerImportRow[] = [
      // actualiza al existente (mismo celular); marca marketing
      row({ celular: cel("1"), nombre: "Nuevo", apellido: "Apellido", aceptaMarketing: true }),
      // nuevo con consentimiento del lote (aceptaDatos null → usa defaultAceptaDatos)
      row({ celular: cel("2"), nombre: "Crea", cumpleanosDia: 5, cumpleanosMes: 6 }),
      // fila sin consentimiento explícito false → se omite aunque el lote tenga consent
      row({ celular: cel("3"), nombre: "SinConsent", aceptaDatos: false }),
      // duplicado dentro del archivo
      row({ celular: cel("2"), nombre: "Duplicada" }),
    ];

    const r = await importCustomers(base, tenantId, rows, { defaultAceptaDatos: true });
    expect(r.creados).toBe(1);
    expect(r.actualizados).toBe(1);
    expect(r.omitidos).toBe(2); // sin consentimiento + duplicado
    expect(r.errores).toHaveLength(2);

    const actualizado = await base.customer.findFirst({ where: { tenantId, celular: cel("1") } });
    expect(actualizado?.nombre).toBe("Nuevo");
    expect(actualizado?.apellido).toBe("Apellido");
    expect(actualizado?.aceptaMarketing).toBe(true);

    const creado = await base.customer.findFirst({ where: { tenantId, celular: cel("2") } });
    expect(creado?.nombre).toBe("Crea");
    expect(creado?.aceptaDatos).toBe(true);
    expect(creado?.cumpleanosMes).toBe(6);

    const noCreado = await base.customer.findFirst({ where: { tenantId, celular: cel("3") } });
    expect(noCreado).toBeNull();
  });

  it("sin consentimiento del lote omite las filas que no lo traen", async () => {
    const rows: CustomerImportRow[] = [row({ celular: cel("9"), nombre: "NoConsentLote" })];
    const r = await importCustomers(base, tenantId, rows, { defaultAceptaDatos: false });
    expect(r.creados).toBe(0);
    expect(r.omitidos).toBe(1);
    expect(await base.customer.findFirst({ where: { tenantId, celular: cel("9") } })).toBeNull();
  });
});
