/**
 * Roles del personal (§3 de docs/PROYECTO.md).
 * El cliente final NO tiene rol ni usuario: se identifica por su celular.
 */
export const STAFF_ROLES = ["superadmin", "admin", "asesor", "barbero"] as const;

export type StaffRole = (typeof STAFF_ROLES)[number];

export function isStaffRole(value: string): value is StaffRole {
  return (STAFF_ROLES as readonly string[]).includes(value);
}
