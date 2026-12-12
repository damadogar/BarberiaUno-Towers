import { listCustomers } from "@barberia/db";

import { prisma } from "@/lib/prisma";
import { getPanelSession } from "@/lib/session";

import { ClientesList } from "./_components/ClientesList";

export const dynamic = "force-dynamic";

export default async function ClientesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const session = await getPanelSession();
  if (!session) return null;
  if (!session.tenantId) {
    return <p className="staff-empty">Selecciona una barbería para ver sus clientes.</p>;
  }

  const { q } = await searchParams;
  const query = q?.trim() ?? "";
  const clientes = await listCustomers(prisma, session.tenantId, { query, limit: 100 });

  const canEdit =
    session.role === "ADMIN" || session.role === "SUPERADMIN" || session.role === "ASESOR";
  const canImport = session.role === "ADMIN" || session.role === "SUPERADMIN";

  return (
    <ClientesList clientes={clientes} query={query} canEdit={canEdit} canImport={canImport} />
  );
}
