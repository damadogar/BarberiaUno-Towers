import { FEATURES } from "@barberia/core";
import { getEnabledFeatures, getLoyaltyConfig, getUpcomingBirthdays } from "@barberia/db";

import { prisma } from "@/lib/prisma";
import { getPanelSession } from "@/lib/session";

import { FidelizacionPanel } from "./_components/FidelizacionPanel";

export const dynamic = "force-dynamic";

export default async function FidelizacionPage() {
  const session = await getPanelSession();
  if (!session) return null;
  if (session.role !== "ADMIN" && session.role !== "SUPERADMIN") {
    return <p className="staff-empty">No tienes permiso para la fidelización.</p>;
  }
  if (!session.tenantId) {
    return <p className="staff-empty">Selecciona una barbería.</p>;
  }

  const enabled = await getEnabledFeatures(prisma, session.tenantId);
  if (!enabled.has(FEATURES.LOYALTY)) {
    return <p className="staff-empty">El módulo de fidelización no está activo en este plan.</p>;
  }

  const tenant = await prisma.tenant.findUnique({
    where: { id: session.tenantId },
    select: { zonaHoraria: true },
  });
  const tz = tenant?.zonaHoraria ?? "America/Bogota";

  const [config, cumpleanos] = await Promise.all([
    getLoyaltyConfig(prisma, session.tenantId),
    getUpcomingBirthdays(prisma, session.tenantId, { dias: 30, tz }),
  ]);

  return <FidelizacionPanel config={config} cumpleanos={cumpleanos} />;
}
