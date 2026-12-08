import { isFeature, type Feature, type PlanId, type SubscriptionStatusId } from "./catalog";
import { PLAN_FEATURES } from "./plans";

export interface FeatureContext {
  plan: PlanId;
  status: SubscriptionStatusId;
  /** Overrides por tenant (tabla tenant_features): feature -> activo. Se aplican sobre el plan. */
  overrides?: Readonly<Record<string, boolean>>;
}

/**
 * Módulos efectivamente activos de un tenant (§2). Regla: parte de los módulos del plan y aplica
 * los overrides por tenant (activar/desactivar). Si la suscripción está SUSPENDIDA, se desactivan
 * todos los módulos (los datos se conservan; el agente responde con un mensaje básico de contacto).
 */
export function resolveFeatures(ctx: FeatureContext): Set<Feature> {
  if (ctx.status === "SUSPENDIDA") {
    return new Set<Feature>();
  }

  const enabled = new Set<Feature>(PLAN_FEATURES[ctx.plan] ?? []);

  for (const [feature, activo] of Object.entries(ctx.overrides ?? {})) {
    if (!isFeature(feature)) {
      continue;
    }
    if (activo) {
      enabled.add(feature);
    } else {
      enabled.delete(feature);
    }
  }

  return enabled;
}

export function isFeatureEnabled(feature: Feature, ctx: FeatureContext): boolean {
  return resolveFeatures(ctx).has(feature);
}
