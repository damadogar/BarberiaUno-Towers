import { describe, expect, it } from "vitest";

import { isDevTenantFallbackAllowed, isTenantServable } from "./servable";

describe("isTenantServable", () => {
  it("sirve solo si el tenant está activo", () => {
    expect(isTenantServable({ activo: true })).toBe(true);
    expect(isTenantServable({ activo: false })).toBe(false);
  });
});

describe("isDevTenantFallbackAllowed (anti-regresión ?tenant=)", () => {
  it("permite el respaldo por slug fuera de producción", () => {
    expect(isDevTenantFallbackAllowed("development")).toBe(true);
    expect(isDevTenantFallbackAllowed("test")).toBe(true);
    expect(isDevTenantFallbackAllowed(undefined)).toBe(true);
  });

  it("lo prohíbe en producción (el slug del cliente nunca cambia el tenant)", () => {
    expect(isDevTenantFallbackAllowed("production")).toBe(false);
  });
});
