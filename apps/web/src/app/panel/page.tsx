import { FEATURES, type Feature } from "@barberia/core";
import { getDashboard, getEnabledFeatures, withTenant } from "@barberia/db";

import { prisma } from "@/lib/prisma";
import { getPanelSession } from "@/lib/session";

const FEATURE_LABEL: Record<Feature, string> = {
  [FEATURES.WHATSAPP_AGENT]: "Agente de WhatsApp",
  [FEATURES.PUBLIC_WEB]: "Web pública",
  [FEATURES.REMINDERS]: "Recordatorios",
  [FEATURES.AGENDA]: "Agenda",
  [FEATURES.SERVICE_CLOSURE]: "Cierre de servicio",
  [FEATURES.RATINGS]: "Calificaciones",
  [FEATURES.LOYALTY]: "Fidelización",
  [FEATURES.REPORTS_COMMISSIONS_RANKING]: "Reportes y comisiones",
  [FEATURES.STATISTICS]: "Estadísticas",
  [FEATURES.SCHEDULED_REPORTS]: "Reportes programados",
  [FEATURES.STYLE_ADVISOR]: "Asesor de estilo",
  [FEATURES.PREMIUM_IDEAS]: "Ideas premium",
};

const cop = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 });

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="staff-stat">
      <div className="staff-stat__label">{label}</div>
      <div className="staff-stat__value">{value}</div>
      {hint && <div className="staff-stat__hint">{hint}</div>}
    </div>
  );
}

export default async function PanelHome() {
  const session = await getPanelSession();
  if (!session) {
    return null; // El layout ya redirige; esto solo satisface al type-checker.
  }

  // Vista de plataforma para el SUPERADMIN sin tenant.
  if (!session.tenantId) {
    const totalTenants = await prisma.tenant.count();
    return (
      <div className="flex flex-col gap-6">
        <h1 className="staff-title" style={{ margin: 0 }}>
          Plataforma
        </h1>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <Stat label="Barberías registradas" value={String(totalTenants)} />
        </div>
      </div>
    );
  }

  const tenantId = session.tenantId;
  const esBarbero = session.role === "BARBERO";
  const canMoney = session.role !== "ASESOR";

  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { zonaHoraria: true } });
  const tz = tenant?.zonaHoraria ?? "America/Bogota";
  const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());

  const enabled = await getEnabledFeatures(prisma, tenantId);

  // Conteos reales SCOPED al tenant (defensa en profundidad: RLS + inyección de tenantId).
  const { barberos, clientes } = await withTenant(prisma, tenantId, async (tx) => ({
    barberos: await tx.barber.count({ where: { activo: true } }),
    clientes: await tx.customer.count(),
  }));

  // Actividad de hoy (reusa el tablero de estadísticas). El barbero ve solo lo suyo.
  const hoyDash = await getDashboard(prisma, tenantId, {
    desdeKey: hoy,
    hastaKey: hoy,
    timeZone: tz,
    barberId: esBarbero ? (session.barberId ?? undefined) : undefined,
    compare: false,
  });

  return (
    <div className="flex flex-col gap-6">
      <h1 className="staff-title" style={{ margin: 0 }}>
        Resumen
      </h1>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Servicios hoy" value={String(hoyDash.indicadores.servicios.valor)} hint="atendidos" />
        {canMoney && <Stat label="Ingresos hoy" value={cop.format(hoyDash.indicadores.ingresos.valor)} />}
        {!esBarbero && <Stat label="Barberos activos" value={String(barberos)} />}
        {!esBarbero && <Stat label="Clientes" value={String(clientes)} />}
      </div>

      <div className="staff-card">
        <div className="staff-card__head">
          <h2 className="staff-card__title">Módulos del plan</h2>
          <span className="staff-muted">{enabled.size} activos</span>
        </div>
        <div className="staff-card__body">
          <ul className="flex flex-wrap gap-2">
            {[...enabled].map((feature) => (
              <li key={feature} className="staff-chip">
                {FEATURE_LABEL[feature]}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
