import { FEATURES, type Feature, STAFF_ROLES, type StaffRole } from "@barberia/core";

export interface NavItem {
  label: string;
  href: string;
  /** Módulo que lo habilita; si falta, siempre visible (cuando el rol lo permite). */
  feature?: Feature;
  /** Roles que lo ven; por defecto, todos los del personal. */
  roles?: StaffRole[];
}

const ALL: StaffRole[] = [...STAFF_ROLES];
const ADMINS: StaffRole[] = ["SUPERADMIN", "ADMIN"];

/** Navegación del panel. El gating real combina feature habilitada + rol permitido. */
export const NAV_ITEMS: NavItem[] = [
  { label: "Resumen", href: "/panel", roles: ALL },
  { label: "Agenda", href: "/panel/agenda", feature: FEATURES.AGENDA, roles: ALL },
  { label: "Barberos", href: "/panel/barberos", roles: ADMINS },
  { label: "Clientes", href: "/panel/clientes", feature: FEATURES.AGENDA, roles: ALL },
  { label: "Fidelización", href: "/panel/fidelizacion", feature: FEATURES.LOYALTY, roles: ADMINS },
  {
    label: "Reportes",
    href: "/panel/reportes",
    feature: FEATURES.REPORTS_COMMISSIONS_RANKING,
    roles: ADMINS,
  },
  {
    label: "Estadísticas",
    href: "/panel/estadisticas",
    feature: FEATURES.STATISTICS,
    roles: ADMINS,
  },
  {
    label: "Reportes programados",
    href: "/panel/reportes-programados",
    feature: FEATURES.SCHEDULED_REPORTS,
    roles: ADMINS,
  },
  { label: "Asesor de estilo", href: "/panel/estilo", feature: FEATURES.STYLE_ADVISOR, roles: ALL },
];

/** Filtra la navegación por rol y por módulos habilitados del tenant. */
export function visibleNav(role: StaffRole, enabled: ReadonlySet<Feature>): NavItem[] {
  return NAV_ITEMS.filter((item) => {
    const roleOk = !item.roles || item.roles.includes(role);
    const featureOk = !item.feature || enabled.has(item.feature);
    return roleOk && featureOk;
  });
}
