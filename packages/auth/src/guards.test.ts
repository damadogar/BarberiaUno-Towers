import { describe, expect, it } from "vitest";

import { assertRole, hasRole } from "./guards.js";

describe("hasRole", () => {
  it("acepta cuando el rol está entre los permitidos", () => {
    expect(hasRole("ADMIN", "ADMIN", "SUPERADMIN")).toBe(true);
    expect(hasRole("SUPERADMIN", "SUPERADMIN")).toBe(true);
  });

  it("rechaza cuando el rol no está permitido", () => {
    expect(hasRole("BARBERO", "ADMIN")).toBe(false);
  });

  it("rechaza nulos, vacíos y valores que no son StaffRole (incl. minúsculas)", () => {
    expect(hasRole(null, "ADMIN")).toBe(false);
    expect(hasRole(undefined, "ADMIN")).toBe(false);
    expect(hasRole("admin", "ADMIN")).toBe(false);
    expect(hasRole("CLIENTE", "ADMIN")).toBe(false);
  });
});

describe("assertRole", () => {
  it("no lanza cuando el rol está permitido", () => {
    expect(() => assertRole("ASESOR", "ASESOR", "ADMIN")).not.toThrow();
  });

  it("lanza cuando el rol no está permitido", () => {
    expect(() => assertRole("BARBERO", "ADMIN")).toThrow(/rol insuficiente/);
  });
});
