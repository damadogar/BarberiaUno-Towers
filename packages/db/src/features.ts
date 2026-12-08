import {
  resolveFeatures,
  type Feature,
  type PlanId,
  type SubscriptionStatusId,
} from "@barberia/core";

import type { PrismaClient } from "../generated/client/index.js";

/**
 * Módulos efectivamente activos de un tenant, resolviendo plan + estado de suscripción + overrides
 * de `tenant_features` (§2). Usa el cliente BASE (resolución de configuración de plataforma).
 *
 * El plan y el estado se toman de la suscripción si existe; si no, se usa `Tenant.plan` y se asume
 * ACTIVA (tenant aún sin membresía registrada por el superadmin).
 */
export async function getEnabledFeatures(
  base: PrismaClient,
  tenantId: string,
): Promise<Set<Feature>> {
  const tenant = await base.tenant.findUnique({
    where: { id: tenantId },
    select: {
      plan: true,
      subscription: { select: { plan: true, estado: true } },
      features: { select: { feature: true, activo: true } },
    },
  });

  if (!tenant) {
    return new Set<Feature>();
  }

  const plan = (tenant.subscription?.plan ?? tenant.plan) as PlanId;
  const status = (tenant.subscription?.estado ?? "ACTIVA") as SubscriptionStatusId;

  const overrides: Record<string, boolean> = {};
  for (const flag of tenant.features) {
    overrides[flag.feature] = flag.activo;
  }

  return resolveFeatures({ plan, status, overrides });
}

export async function isFeatureEnabledForTenant(
  base: PrismaClient,
  tenantId: string,
  feature: Feature,
): Promise<boolean> {
  return (await getEnabledFeatures(base, tenantId)).has(feature);
}
