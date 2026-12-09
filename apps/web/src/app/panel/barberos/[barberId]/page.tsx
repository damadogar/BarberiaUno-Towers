import { BarberError, getBarberDetail } from "@barberia/db";
import Link from "next/link";

import { prisma } from "@/lib/prisma";
import { getPanelSession } from "@/lib/session";

import { BarberFicha } from "./_components/BarberFicha";

export const dynamic = "force-dynamic";

export default async function BarberoFichaPage({
  params,
}: {
  params: Promise<{ barberId: string }>;
}) {
  const session = await getPanelSession();
  if (!session) return null;

  if (session.role !== "ADMIN" && session.role !== "SUPERADMIN") {
    return <p className="staff-empty">No tienes permiso para gestionar barberos.</p>;
  }
  if (!session.tenantId) {
    return <p className="staff-empty">Selecciona una barbería.</p>;
  }

  const { barberId } = await params;

  let detail;
  try {
    detail = await getBarberDetail(prisma, session.tenantId, barberId);
  } catch (e) {
    if (e instanceof BarberError) {
      return (
        <div className="flex flex-col gap-3">
          <Link href="/panel/barberos" className="staff-link">
            ← Barberos
          </Link>
          <p className="staff-empty">{e.message}</p>
        </div>
      );
    }
    throw e;
  }

  return <BarberFicha detail={detail} />;
}
