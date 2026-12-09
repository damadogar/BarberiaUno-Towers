"use server";

import {
  type BarberScheduleBlock,
  type BarberServiceAssignment,
  BarberError,
  createBarber,
  setBarberActive,
  setBarberSchedule,
  setBarberServices,
  updateBarber,
} from "@barberia/db";
import { revalidatePath } from "next/cache";

import { prisma } from "@/lib/prisma";
import { getPanelSession } from "@/lib/session";

export type ActionResult = { ok: true } | { ok: false; error: string };

/** Contexto autorizado para gestionar barberos: exige rol administrador y tenant. */
async function requireAdminContext(): Promise<
  { ok: true; tenantId: string } | { ok: false; error: string }
> {
  const session = await getPanelSession();
  if (!session || !session.tenantId) {
    return { ok: false, error: "Sesión no válida." };
  }
  if (session.role !== "ADMIN" && session.role !== "SUPERADMIN") {
    return { ok: false, error: "No tienes permiso para gestionar barberos." };
  }
  return { ok: true, tenantId: session.tenantId };
}

/** Traduce los errores de dominio a un mensaje legible; relanza lo inesperado. */
function toError(e: unknown): { ok: false; error: string } {
  if (e instanceof BarberError) return { ok: false, error: e.message };
  throw e;
}

function refresh(barberId?: string) {
  revalidatePath("/panel/barberos");
  if (barberId) revalidatePath(`/panel/barberos/${barberId}`);
}

export async function createBarberAction(input: {
  nombre: string;
  comisionPct: number;
  turnosVariables: boolean;
  foto?: string | null;
}): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const ctx = await requireAdminContext();
  if (!ctx.ok) return ctx;
  try {
    const { id } = await createBarber(prisma, ctx.tenantId, input);
    refresh();
    return { ok: true, id };
  } catch (e) {
    return toError(e);
  }
}

export async function updateBarberAction(
  barberId: string,
  input: { nombre?: string; comisionPct?: number; turnosVariables?: boolean; foto?: string | null },
): Promise<ActionResult> {
  const ctx = await requireAdminContext();
  if (!ctx.ok) return ctx;
  try {
    await updateBarber(prisma, ctx.tenantId, barberId, input);
    refresh(barberId);
    return { ok: true };
  } catch (e) {
    return toError(e);
  }
}

export async function setActiveAction(barberId: string, activo: boolean): Promise<ActionResult> {
  const ctx = await requireAdminContext();
  if (!ctx.ok) return ctx;
  try {
    await setBarberActive(prisma, ctx.tenantId, barberId, activo);
    refresh(barberId);
    return { ok: true };
  } catch (e) {
    return toError(e);
  }
}

export async function setServicesAction(
  barberId: string,
  items: BarberServiceAssignment[],
): Promise<ActionResult> {
  const ctx = await requireAdminContext();
  if (!ctx.ok) return ctx;
  try {
    await setBarberServices(prisma, ctx.tenantId, barberId, items);
    refresh(barberId);
    return { ok: true };
  } catch (e) {
    return toError(e);
  }
}

export async function setScheduleAction(
  barberId: string,
  blocks: BarberScheduleBlock[],
): Promise<ActionResult> {
  const ctx = await requireAdminContext();
  if (!ctx.ok) return ctx;
  try {
    await setBarberSchedule(prisma, ctx.tenantId, barberId, blocks);
    refresh(barberId);
    return { ok: true };
  } catch (e) {
    return toError(e);
  }
}
