import { listTenants } from "@barberia/db";

import { prisma } from "@/lib/prisma";
import { getPanelSession } from "@/lib/session";

import { BarberiasPanel } from "./_components/BarberiasPanel";

export const dynamic = "force-dynamic";

export default async function BarberiasPage() {
  const session = await getPanelSession();
  if (!session) return null;
  if (session.role !== "SUPERADMIN") {
    return <p className="staff-empty">Esta sección es solo para el administrador de la red.</p>;
  }

  const tenants = await listTenants(prisma);
  return <BarberiasPanel tenants={tenants} />;
}
