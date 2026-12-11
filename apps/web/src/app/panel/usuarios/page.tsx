import { listBarbers, listStaffUsers } from "@barberia/db";

import { prisma } from "@/lib/prisma";
import { getPanelSession } from "@/lib/session";

import { UsuariosPanel } from "./_components/UsuariosPanel";

export const dynamic = "force-dynamic";

export default async function UsuariosPage() {
  const session = await getPanelSession();
  if (!session) return null;
  if (session.role !== "ADMIN" || !session.tenantId) {
    return <p className="staff-empty">Esta sección es solo para el administrador de la barbería.</p>;
  }

  const [usuarios, barberos] = await Promise.all([
    listStaffUsers(prisma, session.tenantId),
    listBarbers(prisma, session.tenantId),
  ]);

  // Barberos aún sin cuenta de acceso (para ofrecerlos al vincular un usuario BARBERO).
  const vinculados = new Set(usuarios.map((u) => u.barberId).filter((x): x is string => x !== null));
  const barberosLibres = barberos
    .filter((b) => b.activo && !vinculados.has(b.id))
    .map((b) => ({ id: b.id, nombre: b.nombre }));

  return <UsuariosPanel usuarios={usuarios} barberosLibres={barberosLibres} />;
}
