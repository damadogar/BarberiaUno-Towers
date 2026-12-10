import { FEATURES } from "@barberia/core";
import { getEnabledFeatures, listReportSchedules } from "@barberia/db";

import { prisma } from "@/lib/prisma";
import { getPanelSession } from "@/lib/session";

import { ReportSchedulesPanel } from "./_components/ReportSchedulesPanel";

export const dynamic = "force-dynamic";

export default async function ReportesProgramadosPage() {
  const session = await getPanelSession();
  if (!session) return null;
  if (session.role !== "ADMIN" && session.role !== "SUPERADMIN") {
    return <p className="staff-empty">No tienes permiso para los reportes programados.</p>;
  }
  if (!session.tenantId) {
    return <p className="staff-empty">Selecciona una barbería.</p>;
  }

  const enabled = await getEnabledFeatures(prisma, session.tenantId);
  if (!enabled.has(FEATURES.SCHEDULED_REPORTS)) {
    return (
      <p className="staff-empty">
        Los reportes programados son un módulo adicional que no está activo en este plan.
      </p>
    );
  }

  const schedules = await listReportSchedules(prisma, session.tenantId, session.userId);

  return <ReportSchedulesPanel schedules={schedules} email={session.email} />;
}
