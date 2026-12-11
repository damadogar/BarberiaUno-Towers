import "server-only";

import { isStaffRole, type StaffRole } from "@barberia/core";
import { headers } from "next/headers";

import { auth } from "./auth";

export interface PanelSession {
  userId: string;
  email: string;
  name: string;
  role: StaffRole;
  /** Tenant del usuario; null solo para el SUPERADMIN de plataforma. */
  tenantId: string | null;
  /** Barbero vinculado; presente solo cuando el usuario ES un barbero. */
  barberId: string | null;
  /** Contraseña temporal pendiente de cambiar (MT-SA.2): obliga a cambiarla antes de usar el panel. */
  mustChangePassword: boolean;
}

/**
 * Lee la sesión del personal desde la cookie y normaliza los campos adicionales
 * (role / tenantId / barberId). Devuelve null si no hay sesión o el rol es inválido.
 */
export async function getPanelSession(): Promise<PanelSession | null> {
  const result = await auth.api.getSession({ headers: await headers() });
  if (!result) {
    return null;
  }

  const user = result.user as {
    id: string;
    email: string;
    name: string;
    role?: unknown;
    tenantId?: unknown;
    barberId?: unknown;
    mustChangePassword?: unknown;
  };

  const role = typeof user.role === "string" && isStaffRole(user.role) ? user.role : null;
  if (!role) {
    return null;
  }

  return {
    userId: user.id,
    email: user.email,
    name: user.name,
    role,
    tenantId: typeof user.tenantId === "string" ? user.tenantId : null,
    barberId: typeof user.barberId === "string" ? user.barberId : null,
    mustChangePassword: user.mustChangePassword === true,
  };
}
