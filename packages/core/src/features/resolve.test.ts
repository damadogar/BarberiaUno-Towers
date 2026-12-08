import { describe, expect, it } from "vitest";

import { FEATURES } from "./catalog";
import { PLAN_FEATURES } from "./plans";
import { isFeatureEnabled, resolveFeatures } from "./resolve";

describe("PLAN_FEATURES (matriz §2)", () => {
  it("Básico incluye 5 módulos base y ningún Pro/Premium", () => {
    expect(PLAN_FEATURES.BASICO).toHaveLength(5);
    expect(PLAN_FEATURES.BASICO).toContain(FEATURES.AGENDA);
    expect(PLAN_FEATURES.BASICO).not.toContain(FEATURES.LOYALTY);
    expect(PLAN_FEATURES.BASICO).not.toContain(FEATURES.STYLE_ADVISOR);
  });

  it("Pro añade calificación, fidelización, reportes y estadísticas, pero NO reportes programados", () => {
    expect(PLAN_FEATURES.PRO).toContain(FEATURES.LOYALTY);
    expect(PLAN_FEATURES.PRO).toContain(FEATURES.STATISTICS);
    expect(PLAN_FEATURES.PRO).not.toContain(FEATURES.SCHEDULED_REPORTS); // "Adicional" => opt-in
    expect(PLAN_FEATURES.PRO).not.toContain(FEATURES.STYLE_ADVISOR);
  });

  it("Premium incluye todo (12 módulos)", () => {
    expect(PLAN_FEATURES.PREMIUM).toHaveLength(12);
    expect(PLAN_FEATURES.PREMIUM).toContain(FEATURES.STYLE_ADVISOR);
    expect(PLAN_FEATURES.PREMIUM).toContain(FEATURES.SCHEDULED_REPORTS);
  });
});

describe("resolveFeatures", () => {
  it("devuelve los módulos del plan cuando la suscripción está activa", () => {
    const set = resolveFeatures({ plan: "PRO", status: "ACTIVA" });
    expect(set.has(FEATURES.LOYALTY)).toBe(true);
    expect(set.has(FEATURES.STYLE_ADVISOR)).toBe(false);
  });

  it("mantiene los módulos en mora (solo se degrada al suspender)", () => {
    expect(isFeatureEnabled(FEATURES.AGENDA, { plan: "BASICO", status: "EN_MORA" })).toBe(true);
  });

  it("desactiva TODOS los módulos cuando la suscripción está suspendida", () => {
    const set = resolveFeatures({ plan: "PREMIUM", status: "SUSPENDIDA" });
    expect(set.size).toBe(0);
  });

  it("un override por tenant activa un módulo adicional (p. ej. reportes programados en Pro)", () => {
    const ctx = {
      plan: "PRO",
      status: "ACTIVA",
      overrides: { [FEATURES.SCHEDULED_REPORTS]: true },
    } as const;
    expect(isFeatureEnabled(FEATURES.SCHEDULED_REPORTS, ctx)).toBe(true);
  });

  it("un override puede desactivar un módulo que el plan trae por defecto", () => {
    const ctx = {
      plan: "PRO",
      status: "ACTIVA",
      overrides: { [FEATURES.LOYALTY]: false },
    } as const;
    expect(isFeatureEnabled(FEATURES.LOYALTY, ctx)).toBe(false);
  });

  it("ignora overrides de claves que no son módulos conocidos", () => {
    const set = resolveFeatures({
      plan: "BASICO",
      status: "ACTIVA",
      overrides: { inventado: true },
    });
    expect(set.has("inventado" as never)).toBe(false);
    expect(set.size).toBe(5);
  });
});
