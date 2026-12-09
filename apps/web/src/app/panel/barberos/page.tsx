import { listBarbers } from "@barberia/db";

import { prisma } from "@/lib/prisma";
import { getPanelSession } from "@/lib/session";

import { BarberosList } from "./_components/BarberosList";

export const dynamic = "force-dynamic";

export default async function BarberosPage() {
  const session = await getPanelSession();
  if (!session) return null; // el layout ya redirige

  if (session.role !== "ADMIN" && session.role !== "SUPERADMIN") {
    return <p className="staff-empty">No tienes permiso para gestionar barberos.</p>;
  }
  if (!session.tenantId) {
    return <p className="staff-empty">Selecciona una barbería para gestionar sus barberos.</p>;
  }

  const barberos = await listBarbers(prisma, session.tenantId);

  return <BarberosList barberos={barberos} />;
}
