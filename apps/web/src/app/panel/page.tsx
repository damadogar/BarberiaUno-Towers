import { FEATURES, type Feature } from "@barberia/core";
import { getEnabledFeatures, withTenant } from "@barberia/db";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui";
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

export default async function PanelHome() {
  const session = await getPanelSession();
  if (!session) {
    return null; // El layout ya redirige; esto solo satisface al type-checker.
  }

  // Vista de plataforma para el SUPERADMIN sin tenant.
  if (!session.tenantId) {
    const totalTenants = await prisma.tenant.count();
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-2xl font-semibold">Plataforma</h1>
        <Card>
          <CardHeader>
            <CardTitle>Barberías registradas</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-bold">{totalTenants}</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const tenantId = session.tenantId;
  const enabled = await getEnabledFeatures(prisma, tenantId);

  // Conteos reales con datos SCOPED al tenant (defensa en profundidad: RLS + inyección de tenantId).
  const { barberos, clientes } = await withTenant(prisma, tenantId, async (tx) => ({
    barberos: await tx.barber.count(),
    clientes: await tx.customer.count(),
  }));

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Resumen</h1>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Barberos</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-bold">{barberos}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Clientes</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-bold">{clientes}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Módulos activos</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-bold">{enabled.size}</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Módulos del plan</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="flex flex-wrap gap-2">
            {[...enabled].map((feature) => (
              <li
                key={feature}
                className="rounded-full bg-neutral-100 px-3 py-1 text-sm text-neutral-700"
              >
                {FEATURE_LABEL[feature]}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
