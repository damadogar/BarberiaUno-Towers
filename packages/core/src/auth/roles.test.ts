import { describe, expect, it } from "vitest";
import { isStaffRole, STAFF_ROLES } from "./roles";

describe("roles del personal (§3)", () => {
  it("define exactamente los cuatro roles", () => {
    expect(STAFF_ROLES).toEqual(["superadmin", "admin", "asesor", "barbero"]);
  });

  it("reconoce un rol válido y rechaza uno que no lo es", () => {
    expect(isStaffRole("admin")).toBe(true);
    expect(isStaffRole("cliente")).toBe(false);
  });
});
