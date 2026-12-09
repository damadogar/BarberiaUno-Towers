import type { Feature } from "@barberia/core";
import { getEnabledFeatures } from "@barberia/db";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { PanelNav } from "@/components/panel-nav";
import { SignOutButton } from "@/components/sign-out-button";
import { prisma } from "@/lib/prisma";
import { visibleNav } from "@/lib/nav";
import { getPanelSession } from "@/lib/session";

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

  const nav = visibleNav(session.role, enabled);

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
