import { describe, expect, it } from "vitest";
import { isStaffRole, STAFF_ROLES } from "./roles";

describe("roles del personal (§3)", () => {
  it("define exactamente los cuatro roles (en mayúsculas, como el enum de la BD)", () => {
    expect(STAFF_ROLES).toEqual(["SUPERADMIN", "ADMIN", "ASESOR", "BARBERO"]);
  });

  it("reconoce un rol válido y rechaza uno que no lo es", () => {
    expect(isStaffRole("ADMIN")).toBe(true);
    expect(isStaffRole("admin")).toBe(false);
    expect(isStaffRole("CLIENTE")).toBe(false);
  });
});
