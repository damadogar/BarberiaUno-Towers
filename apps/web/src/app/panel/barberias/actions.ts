"use server";

import type {
  PlanId,
  SubscriptionStatusId,
  TenantBranding,
  TenantSiteContent,
  Vertical,
} from "@barberia/core";
import {
  createStaffInvite,
  createTenant,
  deleteTenantSecret,
  PlatformError,
  revokeInvite,
  type SecretKey,
  SecretError,
  setTenantActivo,
  setTenantFeatureOverride,
  setTenantSecret,
  StaffInviteError,
  TenantConfigError,
  updateTenantBasics,
  updateTenantBranding,
  updateTenantSiteContent,
  updateTenantSubscription,
} from "@barberia/db";
import { revalidatePath } from "next/cache";

import { integrations, mailIsSimulated } from "@/lib/integrations";
import { prisma } from "@/lib/prisma";
import { getPanelSession } from "@/lib/session";
import { tenantOrigin } from "@/lib/tenant-origin";

export type ActionResult = { ok: true } | { ok: false; error: string };
export type CreateResult = { ok: true; id: string } | { ok: false; error: string };

const LIST_PATH = "/panel/barberias";

async function requireSuperadmin() {
  const session = await getPanelSession();
  if (!session || session.role !== "SUPERADMIN") return null;
  return session;
}

function fail(e: unknown): { ok: false; error: string } {
  if (
    e instanceof PlatformError ||
    e instanceof TenantConfigError ||
    e instanceof StaffInviteError ||
    e instanceof SecretError
  ) {
    return { ok: false, error: e.message };
  }
  throw e;
}

/** Guarda una credencial de integración de la barbería (cifrada). SUPERADMIN. */
export async function setTenantSecretAction(
  tenantId: string,
  clave: SecretKey,
  valor: string,
): Promise<ActionResult> {
  if (!(await requireSuperadmin())) return { ok: false, error: "No autorizado." };
  try {
    await setTenantSecret(prisma, tenantId, clave, valor);
    revalidatePath(`${LIST_PATH}/${tenantId}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Elimina una credencial de integración de la barbería. SUPERADMIN. */
export async function deleteTenantSecretAction(
  tenantId: string,
  clave: SecretKey,
): Promise<ActionResult> {
  if (!(await requireSuperadmin())) return { ok: false, error: "No autorizado." };
  try {
    await deleteTenantSecret(prisma, tenantId, clave);
    revalidatePath(`${LIST_PATH}/${tenantId}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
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
  input: {
    nombre: string;
    zonaHoraria: string;
    dominio: string | null;
    whatsappPhoneId?: string | null;
  },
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

export type InviteResult =
  | { ok: true; url: string; email: string; simulated: boolean }
  | { ok: false; error: string };

/**
 * Invita por correo al ADMIN inicial de una barbería (solo SUPERADMIN). Crea el token, envía el
 * correo con el enlace y devuelve también el enlace para que el SUPERADMIN pueda copiarlo (útil
 * cuando el correo está simulado en desarrollo).
 */
export async function inviteTenantAdminAction(
  tenantId: string,
  input: { email: string; name: string },
): Promise<InviteResult> {
  if (!(await requireSuperadmin())) return { ok: false, error: "No autorizado." };
  try {
    const tenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { nombre: true, slug: true, dominio: true },
    });
    if (!tenant) return { ok: false, error: "No se encontró la barbería." };

    const invite = await createStaffInvite(prisma, {
      tenantId,
      email: input.email,
      name: input.name,
      role: "ADMIN",
    });

    const origin = await tenantOrigin({ slug: tenant.slug, dominio: tenant.dominio });
    const url = `${origin}/invitacion/${invite.rawToken}`;

    await integrations.mail.send({
      to: invite.email,
      subject: `Tu acceso de administrador en ${tenant.nombre}`,
      html:
        `<p>Hola ${escapeHtml(input.name)},</p>` +
        `<p>Fuiste invitado como administrador de <b>${escapeHtml(tenant.nombre)}</b>.</p>` +
        `<p><a href="${url}">Crea tu contraseña y activa tu acceso</a>.</p>` +
        `<p>El enlace vence en 72 horas. Si no esperabas esta invitación, ignora este correo.</p>`,
      text:
        `Hola ${input.name}, fuiste invitado como administrador de ${tenant.nombre}. ` +
        `Activa tu acceso aquí (vence en 72 h): ${url}`,
    });

    revalidatePath(`${LIST_PATH}/${tenantId}`);
    return { ok: true, url, email: invite.email, simulated: mailIsSimulated() };
  } catch (e) {
    return fail(e);
  }
}

/** Revoca una invitación pendiente de una barbería (solo SUPERADMIN). */
export async function revokeTenantInviteAction(
  tenantId: string,
  inviteId: string,
): Promise<ActionResult> {
  if (!(await requireSuperadmin())) return { ok: false, error: "No autorizado." };
  try {
    await revokeInvite(prisma, tenantId, inviteId);
    revalidatePath(`${LIST_PATH}/${tenantId}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
