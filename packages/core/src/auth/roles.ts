/**
 * Roles del personal (§3 de docs/PROYECTO.md).
 * El cliente final NO tiene rol ni usuario: se identifica por su celular.
 *
 * Los valores DEBEN coincidir con el enum `StaffRole` del esquema Prisma (packages/db),
 * que es la representación canónica almacenada en la columna `User.role`.
 */
export const STAFF_ROLES = ["SUPERADMIN", "ADMIN", "ASESOR", "BARBERO"] as const;

export type StaffRole = (typeof STAFF_ROLES)[number];

export function isStaffRole(value: string): value is StaffRole {
  return (STAFF_ROLES as readonly string[]).includes(value);
}
