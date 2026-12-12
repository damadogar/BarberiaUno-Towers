import type { PrismaClient } from "../generated/client/index.js";

/**
 * Habeas data / Ley 1581 (MT-7.8) — **stub interno** para el SUPERADMIN. Exporta y borra los datos
 * personales de una barbería (tenant). Sin UI todavía: cuando se expongan, deben ir **detrás de rol
 * SUPERADMIN** y de una confirmación explícita.
 *
 * Inventario de PII por tenant (todas con `tenantId`): `Customer`, `Consent`, `Conversation`,
 * `MessageLog`, `PhoneVerification`, `StyleAnalysis`, `UsageCost`, `AuditLog`. (`MessageLog` no
 * guarda el cuerpo del mensaje, solo metadatos.)
 *
 * Usa el cliente **base** (operación de plataforma, cruza tenants por diseño) y **filtra siempre por
 * `tenantId` de forma explícita** — el base omite la RLS, así que el filtro es responsabilidad de
 * cada consulta. Vive en `@barberia/db` (no en apps) por el guardia MT-5.
 */

export class HabeasDataError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "HabeasDataError";
  }
}

export interface TenantPiiExport {
  tenantId: string;
  exportadoEn: string;
  tenant: { nombre: string; slug: string } | null;
  customers: unknown[];
  consents: unknown[];
  conversations: unknown[];
  messageLogs: unknown[];
  phoneVerifications: unknown[];
  styleAnalyses: unknown[];
  usageCosts: unknown[];
  auditLogs: unknown[];
}

/**
 * Exporta todos los datos personales de un tenant (para atender una solicitud de habeas data o el
 * offboarding de un cliente). Devuelve un objeto serializable; el llamador decide el formato final.
 */
export async function exportTenantPii(
  base: PrismaClient,
  tenantId: string,
): Promise<TenantPiiExport> {
  if (!tenantId) {
    throw new HabeasDataError("Falta el tenantId.");
  }
  const where = { tenantId };
  const [
    tenant,
    customers,
    consents,
    conversations,
    messageLogs,
    phoneVerifications,
    styleAnalyses,
    usageCosts,
    auditLogs,
  ] = await Promise.all([
    base.tenant.findUnique({ where: { id: tenantId }, select: { nombre: true, slug: true } }),
    base.customer.findMany({ where }),
    base.consent.findMany({ where }),
    base.conversation.findMany({ where }),
    base.messageLog.findMany({ where }),
    base.phoneVerification.findMany({ where }),
    base.styleAnalysis.findMany({ where }),
    base.usageCost.findMany({ where }),
    base.auditLog.findMany({ where }),
  ]);

  return {
    tenantId,
    exportadoEn: new Date().toISOString(),
    tenant,
    customers,
    consents,
    conversations,
    messageLogs,
    phoneVerifications,
    styleAnalyses,
    usageCosts,
    auditLogs,
  };
}

export interface PurgeResult {
  tenantId: string;
  nombre: string;
  purgadoEn: string;
}

/**
 * **Borrado definitivo** de un tenant y todos sus datos (cascada por las FKs `onDelete: Cascade`).
 * Irreversible. Exige pasar `confirmTenantId` igual al `tenantId` como salvaguarda (evita borrados
 * accidentales). Cuando se exponga, además debe exigir rol SUPERADMIN y confirmación en la UI.
 */
export async function purgeTenant(
  base: PrismaClient,
  tenantId: string,
  opts: { confirmTenantId: string },
): Promise<PurgeResult> {
  if (!tenantId) {
    throw new HabeasDataError("Falta el tenantId.");
  }
  if (opts.confirmTenantId !== tenantId) {
    throw new HabeasDataError("La confirmación no coincide con el tenant a borrar.");
  }
  const tenant = await base.tenant.findUnique({
    where: { id: tenantId },
    select: { nombre: true },
  });
  if (!tenant) {
    throw new HabeasDataError("La barbería no existe.");
  }
  // El borrado del Tenant cascada a todas sus tablas hijas (FKs onDelete: Cascade, ver ADR-0002/DoD).
  await base.tenant.delete({ where: { id: tenantId } });
  return { tenantId, nombre: tenant.nombre, purgadoEn: new Date().toISOString() };
}
