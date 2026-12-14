"use server";

import {
  type NewStyleInput,
  type UpdateStyleInput,
  createStyle,
  setStyleActive,
  StyleError,
  updateStyle,
} from "@barberia/db";
import { revalidatePath } from "next/cache";

import { prisma } from "@/lib/prisma";
import { getPanelSession } from "@/lib/session";

export type ActionResult = { ok: true } | { ok: false; error: string };

/** Contexto autorizado para gestionar el catálogo de estilos: exige rol ADMIN y tenant. */
async function requireAdminContext(): Promise<
  { ok: true; tenantId: string } | { ok: false; error: string }
> {
  const session = await getPanelSession();
  if (!session || !session.tenantId) return { ok: false, error: "Sesión no válida." };
  if (session.role !== "ADMIN") {
    return { ok: false, error: "No tienes permiso para gestionar el catálogo de estilos." };
  }
  return { ok: true, tenantId: session.tenantId };
}

function toError(e: unknown): { ok: false; error: string } {
  if (e instanceof StyleError) return { ok: false, error: e.message };
  throw e;
}

function refresh() {
  revalidatePath("/panel/estilo");
}

export async function createStyleAction(
  input: NewStyleInput,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const ctx = await requireAdminContext();
  if (!ctx.ok) return ctx;
  try {
    const { id } = await createStyle(prisma, ctx.tenantId, input);
    refresh();
    return { ok: true, id };
  } catch (e) {
    return toError(e);
  }
}

export async function updateStyleAction(
  styleId: string,
  input: UpdateStyleInput,
): Promise<ActionResult> {
  const ctx = await requireAdminContext();
  if (!ctx.ok) return ctx;
  try {
    await updateStyle(prisma, ctx.tenantId, styleId, input);
    refresh();
    return { ok: true };
  } catch (e) {
    return toError(e);
  }
}

export async function setStyleActiveAction(styleId: string, activo: boolean): Promise<ActionResult> {
  const ctx = await requireAdminContext();
  if (!ctx.ok) return ctx;
  try {
    await setStyleActive(prisma, ctx.tenantId, styleId, activo);
    refresh();
    return { ok: true };
  } catch (e) {
    return toError(e);
  }
}
