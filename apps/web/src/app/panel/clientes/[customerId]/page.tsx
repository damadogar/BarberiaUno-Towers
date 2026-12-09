import { CustomerError, getCustomerDetail, getCustomerLoyalty } from "@barberia/db";
import Link from "next/link";

import { prisma } from "@/lib/prisma";
import { getPanelSession } from "@/lib/session";

import { ClienteFicha } from "./_components/ClienteFicha";

export const dynamic = "force-dynamic";

export default async function ClienteFichaPage({
  params,
}: {
  params: Promise<{ customerId: string }>;
}) {
  const session = await getPanelSession();
  if (!session) return null;
  if (!session.tenantId) return <p className="staff-empty">Selecciona una barbería.</p>;

  const { customerId } = await params;
  const tenant = await prisma.tenant.findUnique({
    where: { id: session.tenantId },
    select: { zonaHoraria: true },
  });
  const tz = tenant?.zonaHoraria ?? "America/Bogota";
  const canEdit =
    session.role === "ADMIN" || session.role === "SUPERADMIN" || session.role === "ASESOR";

  let detail;
  try {
    detail = await getCustomerDetail(prisma, session.tenantId, customerId);
  } catch (e) {
    if (e instanceof CustomerError) {
      return (
        <div className="flex flex-col gap-3">
          <Link href="/panel/clientes" className="staff-link">
            ← Clientes
          </Link>
          <p className="staff-empty">{e.message}</p>
        </div>
      );
    }
    throw e;
  }

  const loyalty = await getCustomerLoyalty(prisma, session.tenantId, customerId);

  return <ClienteFicha detail={detail} loyalty={loyalty} tz={tz} canEdit={canEdit} />;
}
