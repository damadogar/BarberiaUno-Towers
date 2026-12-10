import { FEATURES } from "@barberia/core";
import { getDashboard, getEnabledFeatures, listBarbers } from "@barberia/db";

import { prisma } from "@/lib/prisma";
import { getPanelSession } from "@/lib/session";

import { EstadisticasPanel } from "./_components/EstadisticasPanel";

export const dynamic = "force-dynamic";

function monthDefaults(tz: string): { hoy: string; desde: string } {
  const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
  return { hoy, desde: `${hoy.slice(0, 7)}-01` };
}

export default async function EstadisticasPage({
  searchParams,
}: {
  searchParams: Promise<{ desde?: string; hasta?: string; barbero?: string; comparar?: string }>;
}) {
  const session = await getPanelSession();
  if (!session || !session.tenantId) return null;

  const enabled = await getEnabledFeatures(prisma, session.tenantId);
  if (!enabled.has(FEATURES.STATISTICS)) {
    return <p className="staff-empty">El módulo de estadísticas no está activo en este plan.</p>;
  }

  const tenant = await prisma.tenant.findUnique({
    where: { id: session.tenantId },
    select: { zonaHoraria: true },
  });
  const tz = tenant?.zonaHoraria ?? "America/Bogota";

  const sp = await searchParams;
  const def = monthDefaults(tz);
  const re = /^\d{4}-\d{2}-\d{2}$/;
  const desdeKey = sp.desde && re.test(sp.desde) ? sp.desde : def.desde;
  const hastaKey = sp.hasta && re.test(sp.hasta) ? sp.hasta : def.hoy;
  const compare = sp.comparar !== "0"; // comparar por defecto

  const esBarbero = session.role === "BARBERO";
  // Asesor ve todo menos dinero; barbero ve solo lo suyo (sus cifras, dinero incluido).
  const canMoney = !(session.role === "ASESOR");
  const scopeBarberId = esBarbero ? (session.barberId ?? undefined) : sp.barbero || undefined;

  const [dashboard, barbers] = await Promise.all([
    getDashboard(prisma, session.tenantId, { desdeKey, hastaKey, timeZone: tz, barberId: scopeBarberId, compare }),
    esBarbero ? Promise.resolve([]) : listBarbers(prisma, session.tenantId),
  ]);

  return (
    <EstadisticasPanel
      dashboard={dashboard}
      barbers={barbers.map((b) => ({ id: b.id, nombre: b.nombre }))}
      selectedBarber={esBarbero ? undefined : sp.barbero || ""}
      hoy={def.hoy}
      compare={compare}
      canMoney={canMoney}
      canFilterBarber={!esBarbero}
      tz={tz}
    />
  );
}
