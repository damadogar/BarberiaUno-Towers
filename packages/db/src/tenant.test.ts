import { describe, expect, it } from "vitest";

import { isTenantScopedModel, scopeOperationArgs } from "./tenant";

const TENANT = "tenant_abc";

describe("isTenantScopedModel", () => {
  it("considera Tenant como NO scoped (es la raíz)", () => {
    expect(isTenantScopedModel("Tenant")).toBe(false);
  });

  it("considera tenant-scoped a las tablas de negocio (fail-safe por defecto)", () => {
    for (const model of ["Appointment", "Customer", "User", "AuditLog", "ModeloNuevo"]) {
      expect(isTenantScopedModel(model)).toBe(true);
    }
  });
});

describe("scopeOperationArgs", () => {
  it("inyecta tenantId en el data de create", () => {
    const out = scopeOperationArgs("create", { data: { nombre: "Ana" } }, TENANT) as {
      data: Record<string, unknown>;
    };
    expect(out.data).toEqual({ nombre: "Ana", tenantId: TENANT });
  });

  it("inyecta tenantId en cada fila de createMany", () => {
    const out = scopeOperationArgs("createMany", { data: [{ a: 1 }, { a: 2 }] }, TENANT) as {
      data: Record<string, unknown>[];
    };
    expect(out.data).toEqual([
      { a: 1, tenantId: TENANT },
      { a: 2, tenantId: TENANT },
    ]);
  });

  it("inyecta tenantId en el where de findMany conservando filtros existentes", () => {
    const out = scopeOperationArgs("findMany", { where: { activo: true } }, TENANT) as {
      where: Record<string, unknown>;
    };
    expect(out.where).toEqual({ activo: true, tenantId: TENANT });
  });

  it("filtra findUnique por clave única + tenantId (extendedWhereUnique)", () => {
    const out = scopeOperationArgs("findUnique", { where: { id: "x1" } }, TENANT) as {
      where: Record<string, unknown>;
    };
    expect(out.where).toEqual({ id: "x1", tenantId: TENANT });
  });

  it("filtra update y delete por tenantId", () => {
    const upd = scopeOperationArgs(
      "update",
      { where: { id: "x1" }, data: { activo: false } },
      TENANT,
    ) as {
      where: Record<string, unknown>;
    };
    expect(upd.where).toEqual({ id: "x1", tenantId: TENANT });

    const del = scopeOperationArgs("delete", { where: { id: "x1" } }, TENANT) as {
      where: Record<string, unknown>;
    };
    expect(del.where).toEqual({ id: "x1", tenantId: TENANT });
  });

  it("construye el where aunque la operación venga sin argumentos", () => {
    const out = scopeOperationArgs("deleteMany", undefined, TENANT) as {
      where: Record<string, unknown>;
    };
    expect(out.where).toEqual({ tenantId: TENANT });
  });

  it("inyecta tenantId en where y en create del upsert", () => {
    const out = scopeOperationArgs(
      "upsert",
      { where: { id: "x1" }, create: { nombre: "Ana" }, update: { nombre: "Ana" } },
      TENANT,
    ) as { where: Record<string, unknown>; create: Record<string, unknown> };
    expect(out.where).toEqual({ id: "x1", tenantId: TENANT });
    expect(out.create).toEqual({ nombre: "Ana", tenantId: TENANT });
  });

  it("no toca operaciones que no filtran por tenant", () => {
    const out = scopeOperationArgs("findRaw", { foo: 1 }, TENANT);
    expect(out).toEqual({ foo: 1 });
  });
});
