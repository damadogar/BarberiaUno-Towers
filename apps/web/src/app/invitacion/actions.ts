"use server";

import { findValidInvite, markInviteAccepted } from "@barberia/db";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export type AcceptResult = { ok: true } | { ok: false; error: string };

/**
 * Acepta una invitación de ADMIN: valida el token, crea el usuario del personal con la contraseña
 * que el invitado eligió (la teclea él; el servidor solo la procesa) y marca la invitación como
 * usada. No inicia sesión automáticamente: al terminar, el ADMIN entra por el login de su barbería.
 */
export async function acceptInviteAction(
  token: string,
  name: string,
  password: string,
): Promise<AcceptResult> {
  const invite = await findValidInvite(prisma, token);
  if (!invite) {
    return { ok: false, error: "La invitación no es válida o ya venció. Pide una nueva." };
  }
  const nombre = name.trim();
  if (nombre.length < 2) return { ok: false, error: "Escribe tu nombre." };
  if (typeof password !== "string" || password.length < 8) {
    return { ok: false, error: "La contraseña debe tener al menos 8 caracteres." };
  }

  try {
    await auth.api.signUpEmail({
      body: {
        email: invite.email,
        password,
        name: nombre,
        role: invite.role,
        tenantId: invite.tenantId,
        barberId: null,
        mustChangePassword: false,
      },
    });
  } catch {
    // La causa típica es que el correo ya se registró (carrera o doble envío).
    return { ok: false, error: "No se pudo crear la cuenta; es posible que el correo ya exista." };
  }

  await markInviteAccepted(prisma, invite.id);
  return { ok: true };
}
