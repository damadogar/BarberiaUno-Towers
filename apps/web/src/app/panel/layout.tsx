import type { Feature } from "@barberia/core";
import { evaluatePanelAccess, FEATURES } from "@barberia/core";
import { countWaitingConversations, getEnabledFeatures, logDeniedAccess } from "@barberia/db";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { PanelNav } from "@/components/panel-nav";
import { SignOutButton } from "@/components/sign-out-button";
import { CambiarClaveScreen } from "./_components/CambiarClaveScreen";
import { currentHost, isPlatformHost } from "@/lib/host";
import { logEvent } from "@/lib/obs";
import { prisma } from "@/lib/prisma";
import { visibleNav } from "@/lib/nav";
import { getPanelSession } from "@/lib/session";
import { resolveRequestTenant } from "@/lib/tenant";

import "../staff.css";

const ROLE_LABEL: Record<string, string> = {
  SUPERADMIN: "Superadmin",
  ADMIN: "Administrador",
  ASESOR: "Asesor",
  BARBERO: "Barbero",
};

export default async function PanelLayout({ children }: { children: ReactNode }) {
  const session = await getPanelSession();
  if (!session) {
    redirect("/login");
  }

  // MT-4: la sesión debe corresponder al host. SUPERADMIN solo en host de plataforma; el resto
  // del personal solo en el host de SU barbería. Si no coincide → cerrar sesión y avisar.
  const host = await currentHost();
  const onPlatformHost = isPlatformHost(host);
  let hostTenantId: string | null = null;
  if (!onPlatformHost) {
    const hostTenant = await resolveRequestTenant(process.env.DEV_TENANT_SLUG ?? null);
    hostTenantId = hostTenant?.id ?? null;
  }
  const access = evaluatePanelAccess({
    role: session.role,
    sessionTenantId: session.tenantId,
    onPlatformHost,
    hostTenantId,
  });
  if (access !== "ok") {
    // MT-7.5/7.7: dejar rastro de la denegación cross-host (actor autenticado, sin PII).
    logEvent("panel.acceso_denegado", {
      motivo: "host-incorrecto",
      role: session.role,
      host,
      sessionTenantId: session.tenantId,
      hostTenantId,
    });
    await logDeniedAccess(prisma, {
      tenantId: session.tenantId,
      userId: session.userId,
      accion: "acceso_panel",
      entidad: "panel",
      detalle: { motivo: "host-incorrecto", host, hostTenantId, role: session.role },
    });
    redirect("/salir?aviso=host");
  }

  // MT-SA.2: si entró con contraseña temporal, el panel se bloquea hasta que defina una propia.
  if (session.mustChangePassword) {
    return <CambiarClaveScreen email={session.email} forced />;
  }

  // Nombre del tenant y módulos habilitados (vacío para el SUPERADMIN de plataforma).
  let tenantName = "Plataforma";
  let enabled = new Set<Feature>();
  if (session.tenantId) {
    const [tenant, features] = await Promise.all([
      prisma.tenant.findUnique({ where: { id: session.tenantId }, select: { nombre: true } }),
      getEnabledFeatures(prisma, session.tenantId),
    ]);
    tenantName = tenant?.nombre ?? "Barbería";
    enabled = features;
  }

  let nav = visibleNav(session.role, enabled);

  // Aviso in-app: contador de conversaciones esperando asesor sobre el ítem "Conversaciones".
  if (
    session.tenantId &&
    (session.role === "ADMIN" || session.role === "ASESOR") &&
    enabled.has(FEATURES.WHATSAPP_AGENT)
  ) {
    const waiting = await countWaitingConversations(prisma, session.tenantId).catch(() => 0);
    if (waiting > 0) {
      nav = nav.map((i) =>
        i.href === "/panel/conversaciones" ? { ...i, badge: waiting } : i,
      );
    }
  }

  return (
    <div className="staff staff-panel">
      <aside className="staff-side">
        <div className="staff-side__brand">
          <div className="staff-side__brand-name">{tenantName}</div>
          <div className="staff-side__brand-sub">Panel</div>
        </div>
        <PanelNav items={nav} />
        <div className="staff-side__foot">BarberIA</div>
      </aside>

      <div className="staff-main">
        <header className="staff-topbar">
          <div className="staff-topbar__who">
            <b>{session.name}</b> ·{" "}
            <span className="staff-topbar__role">{ROLE_LABEL[session.role] ?? session.role}</span>
          </div>
          <SignOutButton />
        </header>
        <main className="staff-content">{children}</main>
      </div>
    </div>
  );
}
