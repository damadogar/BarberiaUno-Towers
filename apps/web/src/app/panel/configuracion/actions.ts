"use server";

import type { TenantBranding, TenantSiteContent } from "@barberia/core";
import { TenantConfigError, updateTenantBranding, updateTenantSiteContent } from "@barberia/db";
import { revalidatePath } from "next/cache";

import { prisma } from "@/lib/prisma";
import { getPanelSession } from "@/lib/session";

export type ActionResult = { ok: true } | { ok: false; error: string };

const PATH = "/panel/configuracion";

/** Solo el ADMIN de una barbería edita la config de SU propio tenant (toma el tenantId de la sesión). */
async function requireAdminTenant() {
  const session = await getPanelSession();
  if (!session || !session.tenantId || session.role !== "ADMIN") return null;
  return session;
}

function fail(e: unknown): ActionResult {
  if (e instanceof TenantConfigError) return { ok: false, error: e.message };
  throw e;
}

export async function updateMyBrandingAction(
  branding: Partial<TenantBranding>,
): Promise<ActionResult> {
  const session = await requireAdminTenant();
  if (!session?.tenantId) return { ok: false, error: "Sesión no válida." };
  try {
    await updateTenantBranding(prisma, session.tenantId, branding);
    revalidatePath(PATH);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function updateMySiteAction(site: Partial<TenantSiteContent>): Promise<ActionResult> {
  const session = await requireAdminTenant();
  if (!session?.tenantId) return { ok: false, error: "Sesión no válida." };
  try {
    await updateTenantSiteContent(prisma, session.tenantId, site);
    revalidatePath(PATH);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
