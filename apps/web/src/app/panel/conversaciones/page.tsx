import { listConversations } from "@barberia/db";

import { prisma } from "@/lib/prisma";
import { getPanelSession } from "@/lib/session";

import { ConversacionesPanel, type ConversacionVM } from "./_components/ConversacionesPanel";

export const dynamic = "force-dynamic";

export default async function ConversacionesPage() {
  const session = await getPanelSession();
  if (!session) return null;
  if (!session.tenantId) {
    return <p className="staff-empty">Selecciona una barbería para ver sus conversaciones.</p>;
  }
  if (session.role !== "ADMIN" && session.role !== "ASESOR") {
    return <p className="staff-empty">No tienes acceso a la bandeja de conversaciones.</p>;
  }

  const rows = await listConversations(prisma, session.tenantId, { limit: 200 });
  const conversaciones: ConversacionVM[] = rows.map((c) => ({
    id: c.id,
    celular: c.celular,
    estado: c.estado,
    pausadoHasta: c.pausadoHasta?.toISOString() ?? null,
    ultimoMensajeCliente: c.ultimoMensajeCliente?.toISOString() ?? null,
    enReserva: c.enReserva,
  }));

  return <ConversacionesPanel conversaciones={conversaciones} />;
}
