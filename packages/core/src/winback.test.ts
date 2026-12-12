import { describe, expect, it } from "vitest";

import { evaluateWinback } from "./winback";

const DIA = 86_400_000;
function diasAtras(now: Date, d: number): Date {
  return new Date(now.getTime() - d * DIA);
}

describe("evaluateWinback", () => {
  const now = new Date("2026-06-01T12:00:00Z");

  it("sin visitas no aplica", () => {
    const r = evaluateWinback([], now, { fallbackDiasInactivo: 60 });
    expect(r.due).toBe(false);
    expect(r.lastVisit).toBeNull();
  });

  it("con historial escaso (<3) usa el fallback configurable", () => {
    // 1 visita hace 70 días, fallback 60 → aplica
    expect(evaluateWinback([diasAtras(now, 70)], now, { fallbackDiasInactivo: 60 }).due).toBe(true);
    // 2 visitas, última hace 40 días, fallback 60 → no aplica
    expect(
      evaluateWinback([diasAtras(now, 80), diasAtras(now, 40)], now, { fallbackDiasInactivo: 60 })
        .due,
    ).toBe(false);
  });

  it("con ≥3 visitas usa la frecuencia habitual × factor", () => {
    // visitas cada ~20 días; última hace 40 días. habitual=20, factor 1.5 → umbral 30 → aplica
    const visitasRegular = [diasAtras(now, 80), diasAtras(now, 60), diasAtras(now, 40)];
    const r = evaluateWinback(visitasRegular, now, { fallbackDiasInactivo: 90, factor: 1.5 });
    expect(r.umbralDias).toBeCloseTo(30, 5);
    expect(r.due).toBe(true);

    // misma frecuencia pero última visita hace 25 días → dentro del umbral (30) → no aplica
    const visitasReciente = [diasAtras(now, 65), diasAtras(now, 45), diasAtras(now, 25)];
    expect(evaluateWinback(visitasReciente, now, { fallbackDiasInactivo: 90 }).due).toBe(false);
  });

  it("aplica el piso para clientes muy frecuentes", () => {
    // visitas cada ~5 días; última hace 15 días. habitual*1.5=7.5 pero piso 21 → umbral 21 → no aplica
    const frecuente = [diasAtras(now, 25), diasAtras(now, 20), diasAtras(now, 15)];
    const r = evaluateWinback(frecuente, now, { fallbackDiasInactivo: 60, minFloorDias: 21 });
    expect(r.umbralDias).toBe(21);
    expect(r.due).toBe(false);
  });
});
