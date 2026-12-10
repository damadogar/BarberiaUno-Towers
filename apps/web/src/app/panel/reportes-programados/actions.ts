"use server";

import {
  createReportSchedule,
  deleteReportSchedule,
  type ReportFrecuencia,
  ReportScheduleError,
  type ReportTipo,
  setReportScheduleActive,
} from "@barberia/db";
import { revalidatePath } from "next/cache";

import { prisma } from "@/lib/prisma";
import { getPanelSession } from "@/lib/session";

export type ActionResult = { ok: true } | { ok: false; error: string };

const PATH = "/panel/reportes-programados";

async function requireAdmin() {
  const session = await getPanelSession();
  if (!session || !session.tenantId) return null;
  if (session.role !== "ADMIN" && session.role !== "SUPERADMIN") return null;
  return session;
}

export async function createReportScheduleAction(input: {
  reporte: ReportTipo;
  frecuencia: ReportFrecuencia;
}): Promise<ActionResult> {
  const session = await requireAdmin();
  if (!session || !session.tenantId) return { ok: false, error: "Sesión no válida." };
  try {
    await createReportSchedule(prisma, session.tenantId, {
      userId: session.userId,
      reporte: input.reporte,
      frecuencia: input.frecuencia,
      canal: "CORREO",
    });
    revalidatePath(PATH);
    return { ok: true };
  } catch (e) {
    if (e instanceof ReportScheduleError) return { ok: false, error: e.message };
    throw e;
  }
}

export async function toggleReportScheduleAction(input: {
  id: string;
  activo: boolean;
}): Promise<ActionResult> {
  const session = await requireAdmin();
  if (!session || !session.tenantId) return { ok: false, error: "Sesión no válida." };
  try {
    await setReportScheduleActive(prisma, session.tenantId, {
      id: input.id,
      userId: session.userId,
      activo: input.activo,
    });
    revalidatePath(PATH);
    return { ok: true };
  } catch (e) {
    if (e instanceof ReportScheduleError) return { ok: false, error: e.message };
    throw e;
  }
}

export async function deleteReportScheduleAction(input: { id: string }): Promise<ActionResult> {
  const session = await requireAdmin();
  if (!session || !session.tenantId) return { ok: false, error: "Sesión no válida." };
  try {
    await deleteReportSchedule(prisma, session.tenantId, { id: input.id, userId: session.userId });
    revalidatePath(PATH);
    return { ok: true };
  } catch (e) {
    if (e instanceof ReportScheduleError) return { ok: false, error: e.message };
    throw e;
  }
}
