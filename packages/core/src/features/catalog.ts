/**
 * Catálogo de módulos (feature flags) y tipos de plan/estado de suscripción (§2 de PROYECTO.md).
 * Los valores de plan y estado DEBEN coincidir con los enums `Plan` y `SubscriptionStatus` del
 * esquema Prisma (packages/db), que son la representación canónica en la BD.
 */
export const FEATURES = {
  WHATSAPP_AGENT: "whatsapp_agent",
  PUBLIC_WEB: "public_web",
  REMINDERS: "reminders",
  AGENDA: "agenda",
  SERVICE_CLOSURE: "service_closure",
  RATINGS: "ratings",
  LOYALTY: "loyalty",
  REPORTS_COMMISSIONS_RANKING: "reports_commissions_ranking",
  STATISTICS: "statistics",
  SCHEDULED_REPORTS: "scheduled_reports",
  STYLE_ADVISOR: "style_advisor",
  PREMIUM_IDEAS: "premium_ideas",
} as const;

export type Feature = (typeof FEATURES)[keyof typeof FEATURES];

const FEATURE_VALUES = new Set<string>(Object.values(FEATURES));

export function isFeature(value: string): value is Feature {
  return FEATURE_VALUES.has(value);
}

export const PLAN_IDS = ["BASICO", "PRO", "PREMIUM"] as const;
export type PlanId = (typeof PLAN_IDS)[number];

export const SUBSCRIPTION_STATUS_IDS = ["ACTIVA", "EN_MORA", "SUSPENDIDA"] as const;
export type SubscriptionStatusId = (typeof SUBSCRIPTION_STATUS_IDS)[number];
