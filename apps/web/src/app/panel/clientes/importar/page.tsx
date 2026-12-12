import Link from "next/link";

import { getPanelSession } from "@/lib/session";

import { ImportarClientesForm } from "./_components/ImportarClientesForm";

export const dynamic = "force-dynamic";

export default async function ImportarClientesPage() {
  const session = await getPanelSession();
  if (!session) return null;
  if (session.role !== "ADMIN" && session.role !== "SUPERADMIN") {
    return <p className="staff-empty">No tienes permiso para importar clientes.</p>;
  }
  if (!session.tenantId) {
    return <p className="staff-empty">Selecciona una barbería.</p>;
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="staff-title" style={{ margin: 0 }}>
          Importar clientes
        </h1>
        <Link href="/panel/clientes" className="staff-switch">
          ← Volver a clientes
        </Link>
      </div>
      <ImportarClientesForm />
    </div>
  );
}
