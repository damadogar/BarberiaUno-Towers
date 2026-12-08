import type { Feature } from "@barberia/core";
import { getEnabledFeatures } from "@barberia/db";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { SignOutButton } from "@/components/sign-out-button";
import { prisma } from "@/lib/prisma";
import { visibleNav } from "@/lib/nav";
import { getPanelSession } from "@/lib/session";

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
    <div className="flex min-h-screen">
      <aside className="flex w-60 flex-col border-r border-neutral-200 bg-white">
        <div className="border-b border-neutral-200 p-4">
          <p className="text-sm font-semibold text-neutral-900">{tenantName}</p>
          <p className="text-xs text-neutral-500">BarberIA</p>
        </div>
        <nav className="flex flex-1 flex-col gap-0.5 p-2">
          {nav.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="rounded-md px-3 py-2 text-sm text-neutral-700 hover:bg-neutral-100"
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </aside>
      <div className="flex flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-neutral-200 bg-white px-6 py-3">
          <div className="text-sm text-neutral-600">
            {session.name} ·{" "}
            <span className="text-neutral-400">{ROLE_LABEL[session.role] ?? session.role}</span>
          </div>
          <SignOutButton />
        </header>
        <main className="flex-1 p-6">{children}</main>
      </div>
    </div>
  );
}
