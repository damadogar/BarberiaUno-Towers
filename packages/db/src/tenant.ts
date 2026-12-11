import { tenantHostLookup } from "@barberia/core";

import type { PrismaClient } from "../generated/client/index.js";

/**
 * Capa de acceso multi-tenant (ADR-0002, cumplimiento a nivel de aplicación).
 *
 * `createTenantClient(base, tenantId)` devuelve una vista del cliente de Prisma restringida a un
 * tenant. Aísla por partida doble (defensa en profundidad, ADR-0002):
 *
 *  1. A nivel de aplicación, inyecta `tenantId` en el `where` de lecturas y mutaciones y en el
 *     `data` de escrituras. Gracias a `extendedWhereUnique` (GA en Prisma 7) el filtro también
 *     aplica a `findUnique`, `update` y `delete` por clave única, sin huecos.
 *  2. A nivel de motor, ejecuta cada operación dentro de una transacción que hace
 *     `SET LOCAL ROLE barberia_app` (rol sin bypass de RLS) y fija `app.current_tenant_id`, de
 *     forma que la Row Level Security de Postgres filtra incluso consultas crudas y escrituras
 *     anidadas. El cliente base (dueño/superusuario) omite la RLS a propósito.
 *
 * Para trabajo atómico multi-sentencia de un tenant usa `withTenant`, que fija rol+GUC una sola
 * vez en una transacción (no uses el `$transaction` interactivo del cliente de operaciones sueltas,
 * que anidaría transacciones). Para tareas de plataforma (login de SUPERADMIN, resolución de
 * tenant, auditoría global) úsese el cliente base sin restringir.
 */

/**
 * Modelos que NO llevan `tenantId`. Todo lo demás se considera tenant-scoped por defecto
 * (fail-safe): una tabla de negocio nueva queda aislada sin tener que acordarse de registrarla.
 */
export const TENANT_UNSCOPED_MODELS = new Set<string>([
  "Tenant",
  // Infraestructura de Better Auth: sin tenantId (el tenant se deriva de User).
  "Session",
  "Account",
  "Verification",
]);

export function isTenantScopedModel(model: string): boolean {
  return !TENANT_UNSCOPED_MODELS.has(model);
}

interface OperationArgs {
  where?: Record<string, unknown>;
  data?: unknown;
  create?: Record<string, unknown>;
}

/** Operaciones cuyo `where` debe filtrarse por tenant. */
const WHERE_OPERATIONS = new Set<string>([
  "findUnique",
  "findUniqueOrThrow",
  "findFirst",
  "findFirstOrThrow",
  "findMany",
  "count",
  "aggregate",
  "groupBy",
  "update",
  "updateMany",
  "updateManyAndReturn",
  "delete",
  "deleteMany",
]);

/** Operaciones cuyo `data` debe llevar el tenant inyectado. */
const DATA_OPERATIONS = new Set<string>(["create", "createMany", "createManyAndReturn"]);

function stampTenant(data: unknown, tenantId: string): unknown {
  if (Array.isArray(data)) {
    return data.map((row) => ({ ...(row as Record<string, unknown>), tenantId }));
  }
  return { ...(data as Record<string, unknown>), tenantId };
}

/**
 * Función pura que aplica el scoping de tenant a los argumentos de una operación de Prisma.
 * Separada del cliente para poder probarla sin base de datos.
 */
export function scopeOperationArgs(operation: string, args: unknown, tenantId: string): unknown {
  const scoped: OperationArgs = { ...((args as OperationArgs | undefined) ?? {}) };

  if (WHERE_OPERATIONS.has(operation)) {
    scoped.where = { ...(scoped.where ?? {}), tenantId };
  } else if (DATA_OPERATIONS.has(operation)) {
    scoped.data = stampTenant(scoped.data, tenantId);
  } else if (operation === "upsert") {
    scoped.where = { ...(scoped.where ?? {}), tenantId };
    scoped.create = { ...(scoped.create ?? {}), tenantId };
  }

  return scoped;
}

/**
 * Cliente de Prisma con el scoping de tenant inyectado en los argumentos (capa de aplicación),
 * sin fijar rol ni GUC. Es la base compartida por `createTenantClient` (operaciones sueltas) y
 * por `withTenant` (transacción atómica), que añaden el contexto de RLS de forma distinta.
 */
function createScopedClient(base: PrismaClient, tenantId: string) {
  return base.$extends({
    name: "tenant-scope-args",
    query: {
      $allModels: {
        $allOperations({ model, operation, args, query }) {
          const scoped =
            model !== undefined && isTenantScopedModel(model)
              ? (scopeOperationArgs(operation, args, tenantId) as typeof args)
              : args;
          return query(scoped);
        },
      },
    },
  });
}

/**
 * Vista del cliente de Prisma restringida a un tenant para operaciones sueltas. Cada operación
 * corre en su propia transacción con `SET LOCAL ROLE barberia_app` + `app.current_tenant_id`, de
 * modo que la RLS aísla incluso consultas crudas y escrituras anidadas.
 *
 * Para trabajo atómico multi-sentencia de un tenant usa `withTenant` (no el `$transaction` de esta
 * vista, que abriría una transacción anidada).
 */
export function createTenantClient(base: PrismaClient, tenantId: string) {
  if (!tenantId) {
    throw new Error("createTenantClient requiere un tenantId no vacío.");
  }
  return createScopedClient(base, tenantId).$extends({
    name: "tenant-rls-context",
    query: {
      $allModels: {
        $allOperations({ args, query }) {
          return base
            .$transaction([
              base.$executeRaw`SET LOCAL ROLE "barberia_app"`,
              base.$executeRaw`SELECT set_config('app.current_tenant_id', ${tenantId}, true)`,
              query(args),
            ])
            .then((results) => results[2]);
        },
      },
    },
  });
}

export type TenantPrismaClient = ReturnType<typeof createTenantClient>;

/** Cliente de tenant dentro de una transacción (sin los métodos de control a nivel de cliente). */
export type TenantTransactionClient = Omit<
  ReturnType<typeof createScopedClient>,
  "$connect" | "$disconnect" | "$on" | "$use" | "$transaction" | "$extends"
>;

/**
 * Ejecuta `fn` dentro de UNA transacción atómica restringida a un tenant: fija el rol de app y el
 * GUC de tenant una sola vez (la RLS aplica a todas las sentencias) y entrega un cliente con el
 * scoping de tenant ya aplicado. Si `fn` lanza, toda la transacción se revierte. Úsalo cuando
 * varias escrituras/lecturas de un mismo tenant deban ser atómicas.
 */
export function withTenant<T>(
  base: PrismaClient,
  tenantId: string,
  fn: (tx: TenantTransactionClient) => Promise<T>,
): Promise<T> {
  if (!tenantId) {
    throw new Error("withTenant requiere un tenantId no vacío.");
  }
  return createScopedClient(base, tenantId).$transaction(async (tx) => {
    await tx.$executeRaw`SET LOCAL ROLE "barberia_app"`;
    await tx.$executeRaw`SELECT set_config('app.current_tenant_id', ${tenantId}, true)`;
    return fn(tx as TenantTransactionClient);
  });
}

/**
 * Resuelve el tenant a partir del host de una petición web (ADR-0002 + MT-7.1):
 * 1) dominio propio exacto (`Tenant.dominio`, sin `www.`); 2) subdominio = `slug` (primera etiqueta).
 * Un **host de plataforma** (SUPERADMIN) o un **slug reservado** (`app`, `api`, `www`, …) nunca
 * resuelven a un tenant → `null`. El webhook de WhatsApp resolverá por `whatsappPhoneId` cuando se
 * implemente ese canal. Usa el cliente base (sin restringir), porque la resolución ocurre antes de
 * tener un tenant. `platformHosts` se inyecta desde la capa web (que lo lee del entorno).
 */
export async function resolveTenantByHost(
  base: PrismaClient,
  host: string,
  opts?: { platformHosts?: readonly string[] },
) {
  const look = tenantHostLookup(host, { platformHosts: opts?.platformHosts });
  if (look.kind !== "tenant") {
    return null;
  }

  const byDomain = await base.tenant.findUnique({ where: { dominio: look.domain } });
  if (byDomain) {
    return byDomain;
  }

  return base.tenant.findUnique({ where: { slug: look.slug } });
}
