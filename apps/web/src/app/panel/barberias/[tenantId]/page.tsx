import { getTenantDetail } from "@barberia/db";
import Link from "next/link";

import { prisma } from "@/lib/prisma";
import { getPanelSession } from "@/lib/session";

import { TenantConfig } from "./_components/TenantConfig";

export const dynamic = "force-dynamic";

export default async function BarberiaDetailPage({
  params,
}: {
  params: Promise<{ tenantId: string }>;
}) {
  const session = await getPanelSession();
  if (!session) return null;
  if (session.role !== "SUPERADMIN") {
    return <p className="staff-empty">Esta sección es solo para el administrador de la red.</p>;
  }

  const { tenantId } = await params;
  const detail = await getTenantDetail(prisma, tenantId);
  if (!detail) {
    return (
      <div className="flex flex-col gap-4">
        <p className="staff-empty">No se encontró la barbería.</p>
        <Link className="staff-link" href="/panel/barberias">
          ← Volver a barberías
        </Link>
      </div>
    );
  }

  return <TenantConfig detail={detail} />;
}
