import Link from "next/link";

import { findValidInvite } from "@barberia/db";

import { prisma } from "@/lib/prisma";

import { AceptarInvitacionForm } from "../_components/AceptarInvitacionForm";

import "../../staff.css";

export const dynamic = "force-dynamic";

export default async function InvitacionPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const invite = await findValidInvite(prisma, token);

  return (
    <main className="staff" style={{ display: "grid", placeItems: "center", minHeight: "100svh", padding: 24 }}>
      <div className="staff-card" style={{ width: "min(440px, 100%)", padding: 28 }}>
        {invite ? (
          <>
            <h1 className="staff-title" style={{ margin: "0 0 6px" }}>
              Únete a {invite.tenantNombre}
            </h1>
            <p style={{ color: "var(--ink-2)", fontSize: 14, margin: "0 0 20px" }}>
              Fuiste invitado como administrador. Crea tu contraseña para activar tu acceso.
            </p>
            <AceptarInvitacionForm token={token} email={invite.email} defaultName={invite.name} />
          </>
        ) : (
          <>
            <h1 className="staff-title" style={{ margin: "0 0 6px" }}>
              Invitación no disponible
            </h1>
            <p style={{ color: "var(--ink-2)", fontSize: 14, margin: "0 0 20px" }}>
              Este enlace no es válido o ya venció. Pídele a quien te invitó que te envíe uno nuevo.
            </p>
            <Link className="staff-btn staff-btn--ghost" href="/login">
              Ir al inicio de sesión
            </Link>
          </>
        )}
      </div>
    </main>
  );
}
