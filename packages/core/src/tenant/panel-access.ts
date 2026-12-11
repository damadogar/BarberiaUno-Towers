import type { StaffRole } from "../auth/roles";

export interface PanelAccessInput {
  /** Rol del personal en la sesión. */
  role: StaffRole;
  /** Tenant del usuario en la sesión (null solo para el SUPERADMIN de plataforma). */
  sessionTenantId: string | null;
  /** ¿El host actual es un host de plataforma (SUPERADMIN)? */
  onPlatformHost: boolean;
  /** Tenant al que resuelve el host actual (null si es plataforma o no resuelve). */
  hostTenantId: string | null;
}

/**
 * Decide si una sesión del personal puede operar el panel en el host actual (MT-4).
 *
 * Regla congelada (decisión de negocio):
 * - El SUPERADMIN solo opera en un **host de plataforma** (sin tenant).
 * - El resto del personal solo opera en el **host de su propia barbería**
 *   (`hostTenantId === sessionTenantId`), nunca en plataforma ni en el host de otra barbería.
 *
 * Es una función pura (sin IO) para poder probarla sin servidor ni BD.
 */
export function evaluatePanelAccess(input: PanelAccessInput): "ok" | "wrong-host" {
  if (input.role === "SUPERADMIN") {
    return input.onPlatformHost ? "ok" : "wrong-host";
  }
  // Personal de una barbería: debe estar en el host de SU tenant.
  if (input.onPlatformHost) {
    return "wrong-host";
  }
  if (!input.hostTenantId || input.hostTenantId !== input.sessionTenantId) {
    return "wrong-host";
  }
  return "ok";
}
