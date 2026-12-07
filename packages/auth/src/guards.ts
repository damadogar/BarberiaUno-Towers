import { isStaffRole, type StaffRole } from "@barberia/core";

/** ¿El rol está entre los permitidos? Valida también que sea un StaffRole conocido. */
export function hasRole(role: string | null | undefined, ...allowed: StaffRole[]): boolean {
  if (!role || !isStaffRole(role)) {
    return false;
  }
  return allowed.includes(role);
}

/** Lanza si el rol no está permitido. Guarda base para acciones del panel (RBAC). */
export function assertRole(role: string | null | undefined, ...allowed: StaffRole[]): void {
  if (!hasRole(role, ...allowed)) {
    throw new Error("Acceso denegado: rol insuficiente.");
  }
}
