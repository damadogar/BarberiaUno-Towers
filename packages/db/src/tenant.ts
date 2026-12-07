import type { PrismaClient } from "../generated/client/index.js";

/**
 * Capa de acceso multi-tenant (ADR-0002, cumplimiento a nivel de aplicación).
 *
 * `createTenantClient(base, tenantId)` devuelve una vista del cliente de Prisma restringida a un
 * tenant: inyecta `tenantId` en el `where` de lecturas y mutaciones y en el `data` de escrituras,
 * de modo que ninguna consulta pueda ver ni tocar filas de otro tenant. Gracias a
 * `extendedWhereUnique` (GA en Prisma 7) el filtro de tenant también se aplica a `findUnique`,
 * `update` y `delete` por clave única, sin huecos.
 *
 * Límite conocido: las escrituras anidadas (nested writes) deben incluir `tenantId` explícito en
 * cada nivel. La RLS de Postgres (defensa en profundidad, paso siguiente) cubre ese caso y las
 * consultas crudas. Para tareas de plataforma (login de SUPERADMIN, resolución de tenant,
 * auditoría global) úsese el cliente base sin restringir.
 */

/**
 * Modelos que NO llevan `tenantId`. Todo lo demás se considera tenant-scoped por defecto
 * (fail-safe): una tabla de negocio nueva queda aislada sin tener que acordarse de registrarla.
 */
export const TENANT_UNSCOPED_MODELS = new Set<string>(["Tenant"]);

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

/** Vista del cliente de Prisma restringida a un tenant. */
export function createTenantClient(base: PrismaClient, tenantId: string) {
  if (!tenantId) {
    throw new Error("createTenantClient requiere un tenantId no vacío.");
  }

  return base.$extends({
    name: "tenant-scope",
    query: {
      $allModels: {
        $allOperations({ model, operation, args, query }) {
          if (model === undefined || !isTenantScopedModel(model)) {
            return query(args);
          }
          return query(scopeOperationArgs(operation, args, tenantId) as typeof args);
        },
      },
    },
  });
}

export type TenantPrismaClient = ReturnType<typeof createTenantClient>;

/**
 * Resuelve el tenant a partir del host de una petición web (ADR-0002):
 * 1) dominio propio exacto (`Tenant.dominio`); 2) subdominio = `slug` (primer segmento del host).
 * El webhook de WhatsApp resolverá por `whatsappPhoneId` cuando se implemente ese canal.
 * Usa el cliente base (sin restringir), porque la resolución ocurre antes de tener un tenant.
 */
export async function resolveTenantByHost(base: PrismaClient, host: string) {
  const hostname = host.split(":")[0]?.trim().toLowerCase();
  if (!hostname) {
    return null;
  }

  const byDomain = await base.tenant.findUnique({ where: { dominio: hostname } });
  if (byDomain) {
    return byDomain;
  }

  const slug = hostname.split(".")[0];
  if (!slug) {
    return null;
  }
  return base.tenant.findUnique({ where: { slug } });
}
