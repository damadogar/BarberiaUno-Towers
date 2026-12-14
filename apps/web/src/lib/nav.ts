import { FEATURES, type Feature, STAFF_ROLES, type StaffRole } from "@barberia/core";

export interface NavItem {
  label: string;
  href: string;
  /** Módulo que lo habilita; si falta, siempre visible (cuando el rol lo permite). */
  feature?: Feature;
  /** Roles que lo ven; por defecto, todos los del personal. */
  roles?: StaffRole[];
  /** Ítem de PLATAFORMA (red): solo lo ve el SUPERADMIN; el resto del personal nunca. */
  platform?: boolean;
  /** Contador de aviso in-app (p. ej. conversaciones esperando asesor); se fija en el layout. */
  badge?: number;
}

const ALL: StaffRole[] = [...STAFF_ROLES];
const ADMINS: StaffRole[] = ["SUPERADMIN", "ADMIN"];
const SUPER: StaffRole[] = ["SUPERADMIN"];
/** Personal que atiende clientes por WhatsApp. */
const ATIENDEN: StaffRole[] = ["ADMIN", "ASESOR"];

/** Navegación del panel. El gating real combina feature habilitada + rol permitido. */
export const NAV_ITEMS: NavItem[] = [
  { label: "Resumen", href: "/panel", roles: ALL },
  { label: "Barberías", href: "/panel/barberias", roles: SUPER, platform: true },
  { label: "Agenda", href: "/panel/agenda", feature: FEATURES.AGENDA, roles: ALL },
  { label: "Barberos", href: "/panel/barberos", roles: ADMINS },
  { label: "Clientes", href: "/panel/clientes", feature: FEATURES.AGENDA, roles: ALL },
  {
    label: "Conversaciones",
    href: "/panel/conversaciones",
    feature: FEATURES.WHATSAPP_AGENT,
    roles: ATIENDEN,
  },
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
  {
    label: "Asesor de estilo",
    href: "/panel/estilo",
    feature: FEATURES.STYLE_ADVISOR,
    roles: ["ADMIN"],
  },
  { label: "Usuarios", href: "/panel/usuarios", roles: ["ADMIN"] },
  { label: "Configuración", href: "/panel/configuracion", roles: ["ADMIN"] },
];

/**
 * Filtra la navegación por rol y por módulos habilitados del tenant. El SUPERADMIN (dueño de la red)
 * ve el Resumen y los ítems de PLATAFORMA; el resto del personal ve los ítems del tenant (nunca los
 * de plataforma).
 */
export function visibleNav(role: StaffRole, enabled: ReadonlySet<Feature>): NavItem[] {
  const isSuper = role === "SUPERADMIN";
  return NAV_ITEMS.filter((item) => {
    if (isSuper) {
      if (!item.platform && item.href !== "/panel") return false;
    } else if (item.platform) {
      return false;
    }
    const roleOk = !item.roles || item.roles.includes(role);
    const featureOk = !item.feature || enabled.has(item.feature);
    return roleOk && featureOk;
  });
}
