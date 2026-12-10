import { FEATURES } from "@barberia/core";
import { getBusinessReports, getEnabledFeatures, listBarbers } from "@barberia/db";

import { prisma } from "@/lib/prisma";
import { getPanelSession } from "@/lib/session";

import { ReportesPanel } from "./_components/ReportesPanel";

export const dynamic = "force-dynamic";

function monthDefaults(tz: string): { desde: string; hasta: string } {
  const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date()); // YYYY-MM-DD
  return { desde: `${hoy.slice(0, 7)}-01`, hasta: hoy };
}

export default async function ReportesPage({
  searchParams,
}: {
  searchParams: Promise<{ desde?: string; hasta?: string; barbero?: string }>;
}) {
  const session = await getPanelSession();
  if (!session || !session.tenantId) return null;

  const enabled = await getEnabledFeatures(prisma, session.tenantId);
  if (!enabled.has(FEATURES.REPORTS_COMMISSIONS_RANKING)) {
    return <p className="staff-empty">El módulo de reportes no está activo en este plan.</p>;
  }

  const tenant = await prisma.tenant.findUnique({
    where: { id: session.tenantId },
    select: { zonaHoraria: true },
  });
  const tz = tenant?.zonaHoraria ?? "America/Bogota";

  const sp = await searchParams;
  const def = monthDefaults(tz);
  const desdeKey = sp.desde && /^\d{4}-\d{2}-\d{2}$/.test(sp.desde) ? sp.desde : def.desde;
  const hastaKey = sp.hasta && /^\d{4}-\d{2}-\d{2}$/.test(sp.hasta) ? sp.hasta : def.hasta;

  const esAdmin = session.role === "ADMIN" || session.role === "SUPERADMIN";
  const esBarbero = session.role === "BARBERO";
  const canMoney = esAdmin;

  // El barbero queda fijado a su propia agenda/reportes; admin y asesor pueden filtrar por barbero.
  const scopeBarberId = esBarbero ? (session.barberId ?? undefined) : sp.barbero || undefined;

  const [reports, barbers] = await Promise.all([
    getBusinessReports(prisma, session.tenantId, { desdeKey, hastaKey, timeZone: tz, barberId: scopeBarberId }),
    esBarbero ? Promise.resolve([]) : listBarbers(prisma, session.tenantId),
  ]);

  return (
    <ReportesPanel
      reports={reports}
      barbers={barbers.map((b) => ({ id: b.id, nombre: b.nombre }))}
      selectedBarber={esBarbero ? undefined : sp.barbero || ""}
      canMoney={canMoney}
      canFilterBarber={!esBarbero}
    />
  );
}
