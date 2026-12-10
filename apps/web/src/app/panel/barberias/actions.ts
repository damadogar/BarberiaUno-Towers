"use server";

import type {
  PlanId,
  SubscriptionStatusId,
  TenantBranding,
  TenantSiteContent,
  Vertical,
} from "@barberia/core";
import {
  createTenant,
  PlatformError,
  setTenantActivo,
  setTenantFeatureOverride,
  TenantConfigError,
  updateTenantBasics,
  updateTenantBranding,
  updateTenantSiteContent,
  updateTenantSubscription,
} from "@barberia/db";
import { revalidatePath } from "next/cache";

import { prisma } from "@/lib/prisma";
import { getPanelSession } from "@/lib/session";

export type ActionResult = { ok: true } | { ok: false; error: string };
export type CreateResult = { ok: true; id: string } | { ok: false; error: string };

const LIST_PATH = "/panel/barberias";

async function requireSuperadmin() {
  const session = await getPanelSession();
  if (!session || session.role !== "SUPERADMIN") return null;
  return session;
}

function fail(e: unknown): { ok: false; error: string } {
  if (e instanceof PlatformError || e instanceof TenantConfigError) {
    return { ok: false, error: e.message };
  }
  throw e;
}

export async function createTenantAction(input: {
  nombre: string;
  slug: string;
  plan: PlanId;
  valorMensual: number;
  diaCorte: number;
  vertical: Vertical;
}): Promise<CreateResult> {
  if (!(await requireSuperadmin())) return { ok: false, error: "No autorizado." };
  try {
    const id = await createTenant(prisma, input);
    revalidatePath(LIST_PATH);
    return { ok: true, id };
  } catch (e) {
    return fail(e);
  }
}

export async function updateTenantBasicsAction(
  tenantId: string,
  input: { nombre: string; zonaHoraria: string; dominio: string | null },
): Promise<ActionResult> {
  if (!(await requireSuperadmin())) return { ok: false, error: "No autorizado." };
  try {
    await updateTenantBasics(prisma, tenantId, input);
    revalidatePath(LIST_PATH);
    revalidatePath(`${LIST_PATH}/${tenantId}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function updateTenantSubscriptionAction(
  tenantId: string,
  input: {
    plan: PlanId;
    estado: SubscriptionStatusId;
    valorMensual: number;
    diaCorte: number;
  },
): Promise<ActionResult> {
  if (!(await requireSuperadmin())) return { ok: false, error: "No autorizado." };
  try {
    await updateTenantSubscription(prisma, tenantId, input);
    revalidatePath(LIST_PATH);
    revalidatePath(`${LIST_PATH}/${tenantId}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function setTenantActivoAction(
  tenantId: string,
  activo: boolean,
): Promise<ActionResult> {
  if (!(await requireSuperadmin())) return { ok: false, error: "No autorizado." };
  try {
    await setTenantActivo(prisma, tenantId, activo);
    revalidatePath(LIST_PATH);
    revalidatePath(`${LIST_PATH}/${tenantId}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function updateTenantBrandingAction(
  tenantId: string,
  branding: Partial<TenantBranding>,
): Promise<ActionResult> {
  if (!(await requireSuperadmin())) return { ok: false, error: "No autorizado." };
  try {
    await updateTenantBranding(prisma, tenantId, branding);
    revalidatePath(`${LIST_PATH}/${tenantId}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function updateTenantSiteAction(
  tenantId: string,
  site: Partial<TenantSiteContent>,
): Promise<ActionResult> {
  if (!(await requireSuperadmin())) return { ok: false, error: "No autorizado." };
  try {
    await updateTenantSiteContent(prisma, tenantId, site);
    revalidatePath(`${LIST_PATH}/${tenantId}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function setTenantFeatureOverrideAction(
  tenantId: string,
  feature: string,
  value: boolean | null,
): Promise<ActionResult> {
  if (!(await requireSuperadmin())) return { ok: false, error: "No autorizado." };
  try {
    await setTenantFeatureOverride(prisma, tenantId, feature, value);
    revalidatePath(`${LIST_PATH}/${tenantId}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
