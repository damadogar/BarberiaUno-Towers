import { FEATURES, type Feature, type PlanId } from "./catalog";

/**
 * Módulos incluidos POR DEFECTO en cada plan (celdas "Sí" de la §2). "Adicional" (p. ej. reportes
 * programados en Pro) NO se incluye por defecto: queda disponible y se activa con un flag por
 * tenant (tabla tenant_features). Los overrides por tenant se aplican encima en `resolveFeatures`.
 */
const BASICO: readonly Feature[] = [
  FEATURES.WHATSAPP_AGENT,
  FEATURES.PUBLIC_WEB,
  FEATURES.REMINDERS,
  FEATURES.AGENDA,
  FEATURES.SERVICE_CLOSURE,
];

const PRO: readonly Feature[] = [
  ...BASICO,
  FEATURES.RATINGS,
  FEATURES.LOYALTY,
  FEATURES.REPORTS_COMMISSIONS_RANKING,
  FEATURES.STATISTICS,
];

const PREMIUM: readonly Feature[] = [
  ...PRO,
  FEATURES.SCHEDULED_REPORTS,
  FEATURES.STYLE_ADVISOR,
  FEATURES.PREMIUM_IDEAS,
];

export const PLAN_FEATURES: Record<PlanId, readonly Feature[]> = { BASICO, PRO, PREMIUM };
