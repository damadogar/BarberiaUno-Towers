"use server";

import { clearMustChangePassword } from "@barberia/db";
import { headers } from "next/headers";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getPanelSession } from "@/lib/session";

export type ActionResult = { ok: true } | { ok: false; error: string };

/**
 * Cambia la contraseña del usuario en sesión (usado por el muro de "contraseña temporal" y por el
 * cambio voluntario). Verifica la actual con Better Auth; si acierta, limpia `mustChangePassword`.
 * Claude nunca fija contraseñas: las teclea el usuario, el servidor solo las procesa.
 */
export async function changePasswordAction(
  currentPassword: string,
  newPassword: string,
): Promise<ActionResult> {
  const session = await getPanelSession();
  if (!session) return { ok: false, error: "Tu sesión expiró. Vuelve a iniciar sesión." };

  if (typeof newPassword !== "string" || newPassword.length < 8) {
    return { ok: false, error: "La nueva contraseña debe tener al menos 8 caracteres." };
  }
  if (newPassword === currentPassword) {
    return { ok: false, error: "La nueva contraseña debe ser distinta de la actual." };
  }

  try {
    await auth.api.changePassword({
      body: { currentPassword, newPassword, revokeOtherSessions: false },
      headers: await headers(),
    });
  } catch {
    // Better Auth lanza si la contraseña actual no coincide (o no cumple la política).
    return { ok: false, error: "La contraseña actual no es correcta." };
  }

  await clearMustChangePassword(prisma, session.userId);
  return { ok: true };
}
