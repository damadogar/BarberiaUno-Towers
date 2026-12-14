import { FEATURES } from "@barberia/core";
import { getEnabledFeatures, listStyles } from "@barberia/db";

import { prisma } from "@/lib/prisma";
import { getPanelSession } from "@/lib/session";

import { EstiloCatalogo } from "./_components/EstiloCatalogo";

export const dynamic = "force-dynamic";

export default async function EstiloPage() {
  const session = await getPanelSession();
  if (!session) return null; // el layout ya redirige

  if (session.role !== "ADMIN") {
    return <p className="staff-empty">No tienes permiso para gestionar el catálogo de estilos.</p>;
  }
  if (!session.tenantId) {
    return <p className="staff-empty">Selecciona una barbería para gestionar sus estilos.</p>;
  }

  const enabled = await getEnabledFeatures(prisma, session.tenantId);
  if (!enabled.has(FEATURES.STYLE_ADVISOR)) {
    return (
      <div className="staff-card">
        <h1 className="staff-title" style={{ marginTop: 0 }}>
          Asesor de estilo
        </h1>
        <p className="staff-empty">
          El asesor de estilo es un módulo Premium. Actívalo en tu plan para recomendar cortes según
          el rostro del cliente.
        </p>
      </div>
    );
  }

  const estilos = await listStyles(prisma, session.tenantId);
  return <EstiloCatalogo estilos={estilos} />;
}
