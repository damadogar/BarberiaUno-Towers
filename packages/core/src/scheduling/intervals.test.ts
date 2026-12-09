import { describe, expect, it } from "vitest";

import { merge, overlaps, subtract, subtractAll } from "./intervals";

describe("overlaps", () => {
  it("detecta solape real", () => {
    expect(overlaps({ start: 0, end: 10 }, { start: 5, end: 15 })).toBe(true);
  });
  it("tocarse en el borde no es solape (fin exclusivo)", () => {
    expect(overlaps({ start: 0, end: 10 }, { start: 10, end: 20 })).toBe(false);
  });
});

describe("merge", () => {
  it("une solapados y contiguos, ordena y descarta vacíos", () => {
    expect(
      merge([
        { start: 30, end: 40 },
        { start: 0, end: 10 },
        { start: 10, end: 20 }, // contiguo con el anterior
        { start: 5, end: 5 }, // vacío
      ]),
    ).toEqual([
      { start: 0, end: 20 },
      { start: 30, end: 40 },
    ]);
  });
});

describe("subtract", () => {
  it("abre un hueco en medio", () => {
    expect(subtract({ start: 0, end: 100 }, [{ start: 40, end: 60 }])).toEqual([
      { start: 0, end: 40 },
      { start: 60, end: 100 },
    ]);
  });
  it("recorta en los extremos y un hueco que cubre todo elimina el bloque", () => {
    expect(subtract({ start: 0, end: 100 }, [{ start: 0, end: 30 }])).toEqual([
      { start: 30, end: 100 },
    ]);
    expect(subtract({ start: 0, end: 100 }, [{ start: 0, end: 100 }])).toEqual([]);
  });
});

describe("subtractAll", () => {
  it("resta huecos de una jornada partida", () => {
    expect(
      subtractAll(
        [
          { start: 540, end: 720 },
          { start: 780, end: 1080 },
        ],
        [{ start: 600, end: 630 }],
      ),
    ).toEqual([
      { start: 540, end: 600 },
      { start: 630, end: 720 },
      { start: 780, end: 1080 },
    ]);
  });
});
