import { describe, expect, it } from "vitest";

import { generateSlots, isSlotAvailable } from "./availability";

// Horas en minutos desde medianoche local. 9:00 = 540, etc.
const H = (h: number, m = 0) => h * 60 + m;

describe("generateSlots", () => {
  it("día normal sin ocupados: inicios alineados al paso, el servicio cabe hasta el cierre", () => {
    const slots = generateSlots({
      working: [{ start: H(9), end: H(12) }],
      busy: [],
      durationMin: 30,
      stepMin: 30,
      bufferMin: 0,
    });
    expect(slots).toEqual([H(9), H(9, 30), H(10), H(10, 30), H(11), H(11, 30)]);
  });

  it("el colchón no quita el último turno (puede desbordar el cierre)", () => {
    const slots = generateSlots({
      working: [{ start: H(9), end: H(12) }],
      busy: [],
      durationMin: 30,
      stepMin: 30,
      bufferMin: 10,
    });
    expect(slots.at(-1)).toBe(H(11, 30)); // 11:30 + 30 = 12:00 cabe; el colchón hasta 12:10 no estorba
    expect(slots).toHaveLength(6);
  });

  it("una cita existente bloquea su franja más el colchón antes y después", () => {
    const slots = generateSlots({
      working: [{ start: H(9), end: H(12) }],
      busy: [{ start: H(10), end: H(10, 30) }],
      durationMin: 30,
      stepMin: 30,
      bufferMin: 10,
    });
    // 9:30 (termina 10:00, pero su colchón 10:00-10:10 choca con la cita) queda bloqueado.
    // 10:00 y 10:30 chocan; el siguiente válido es 11:00 (cita+colchón hasta 10:40).
    expect(slots).toEqual([H(9), H(11), H(11, 30)]);
  });

  it("sin colchón, las citas pueden quedar pegadas (back-to-back)", () => {
    const slots = generateSlots({
      working: [{ start: H(9), end: H(11) }],
      busy: [{ start: H(10), end: H(10, 30) }],
      durationMin: 30,
      stepMin: 30,
      bufferMin: 0,
    });
    expect(slots).toEqual([H(9), H(9, 30), H(10, 30)]);
  });

  it("jornada partida por almuerzo: ofrece en ambos bloques", () => {
    const slots = generateSlots({
      working: [
        { start: H(9), end: H(12) },
        { start: H(14), end: H(16) },
      ],
      busy: [],
      durationMin: 60,
      stepMin: 60,
      bufferMin: 0,
    });
    expect(slots).toEqual([H(9), H(10), H(11), H(14), H(15)]);
  });

  it("si es hoy, descarta los inicios anteriores a 'ahora'", () => {
    const slots = generateSlots({
      working: [{ start: H(9), end: H(12) }],
      busy: [],
      durationMin: 30,
      stepMin: 30,
      bufferMin: 0,
      nowMin: H(10, 15),
    });
    expect(slots).toEqual([H(10, 30), H(11), H(11, 30)]);
  });

  it("día libre (sin bloques de trabajo) no ofrece nada", () => {
    expect(generateSlots({ working: [], busy: [], durationMin: 30 })).toEqual([]);
  });

  it("un bloqueo (pasado como ocupado) recorta la disponibilidad", () => {
    const slots = generateSlots({
      working: [{ start: H(9), end: H(13) }],
      busy: [{ start: H(12), end: H(13) }], // bloqueo de 12 a 13
      durationMin: 60,
      stepMin: 60,
      bufferMin: 0,
    });
    expect(slots).toEqual([H(9), H(10), H(11)]);
  });

  it("rechaza duración o paso no positivos", () => {
    expect(() => generateSlots({ working: [], busy: [], durationMin: 0 })).toThrow();
    expect(() => generateSlots({ working: [], busy: [], durationMin: 30, stepMin: 0 })).toThrow();
  });
});

describe("isSlotAvailable", () => {
  const base = {
    working: [{ start: H(9), end: H(12) }],
    busy: [{ start: H(10), end: H(10, 30) }],
    durationMin: 30,
    bufferMin: 10,
  };

  it("acepta un inicio válido aunque no esté alineado al paso (re-validación de apartado)", () => {
    expect(isSlotAvailable(base, H(9, 5))).toBe(true); // 9:05-9:35, colchón hasta 9:45, no choca
  });

  it("rechaza si el servicio no cabe en la jornada", () => {
    expect(isSlotAvailable(base, H(11, 45))).toBe(false); // 11:45 + 30 = 12:15 > 12:00
  });

  it("rechaza si choca con una cita (incluido su colchón)", () => {
    expect(isSlotAvailable(base, H(9, 45))).toBe(false); // termina 10:15, dentro de la cita
  });

  it("rechaza inicios en el pasado cuando se pasa 'ahora'", () => {
    expect(isSlotAvailable({ ...base, nowMin: H(11) }, H(9))).toBe(false);
  });
});
