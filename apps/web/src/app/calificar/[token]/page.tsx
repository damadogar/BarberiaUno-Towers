import { getRatingContext, verifyRatingToken } from "@barberia/db";

import { prisma } from "@/lib/prisma";

import { CalificarForm } from "../_components/CalificarForm";

import "../../staff.css";

export const dynamic = "force-dynamic";

export default async function CalificarPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const secret = process.env.BETTER_AUTH_SECRET ?? "";
  const appointmentId = secret ? verifyRatingToken(token, secret) : null;
  const ctx = appointmentId ? await getRatingContext(prisma, appointmentId) : null;

  return (
    <main
      className="staff"
      style={{ display: "grid", placeItems: "center", minHeight: "100svh", padding: 24 }}
    >
      <div className="staff-card" style={{ width: "min(440px, 100%)", padding: 28 }}>
        {!ctx ? (
          <>
            <h1 className="staff-title" style={{ margin: "0 0 6px" }}>
              Enlace no disponible
            </h1>
            <p style={{ color: "var(--ink-2)", fontSize: 14, margin: 0 }}>
              Este enlace de calificación no es válido o ya venció.
            </p>
          </>
        ) : ctx.yaCalificada ? (
          <>
            <h1 className="staff-title" style={{ margin: "0 0 6px" }}>
              Ya nos calificaste
            </h1>
            <p style={{ color: "var(--ink-2)", fontSize: 14, margin: 0 }}>
              Gracias por tu opinión sobre tu visita a {ctx.barberiaNombre}.
            </p>
          </>
        ) : (
          <CalificarForm
            token={token}
            barberoNombre={ctx.barberoNombre}
            servicioNombre={ctx.servicioNombre}
            googleReviewUrl={ctx.googleReviewUrl}
          />
        )}
      </div>
    </main>
  );
}
