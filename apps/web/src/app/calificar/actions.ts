"use server";

import { submitRating, verifyRatingToken } from "@barberia/db";

import { logEvent } from "@/lib/obs";
import { prisma } from "@/lib/prisma";

export interface CalificarResult {
  ok: boolean;
  error?: string;
  yaCalificada?: boolean;
}

/** Guarda la calificación desde la página pública (valida el token firmado). */
export async function submitRatingAction(
  token: string,
  scores: { barbero: number; servicio: number; herramientas: number; higiene: number },
  comentario: string,
): Promise<CalificarResult> {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) {
    return { ok: false, error: "No se pudo procesar. Intenta más tarde." };
  }
  const appointmentId = verifyRatingToken(token, secret);
  if (!appointmentId) {
    return { ok: false, error: "El enlace no es válido o ya venció." };
  }
  try {
    const res = await submitRating(prisma, appointmentId, {
      barbero: scores.barbero,
      servicio: scores.servicio,
      herramientas: scores.herramientas,
      higiene: scores.higiene,
      comentario,
    });
    if (!res.ok) {
      return { ok: false, yaCalificada: res.yaCalificada, error: "Esta cita ya fue calificada." };
    }
    logEvent("calificacion.recibida", { appointmentId });
    return { ok: true };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "No se pudo guardar la calificación.";
    return { ok: false, error: msg };
  }
}
