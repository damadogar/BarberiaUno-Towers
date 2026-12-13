import { describe, expect, it } from "vitest";

import {
  formatHourLabel,
  isAffirmative,
  isCancel,
  parseChoice,
  parseDayInput,
  splitName,
} from "./booking-input";

describe("parseChoice", () => {
  it("acepta 1..count (0-based) y rechaza fuera de rango o texto", () => {
    expect(parseChoice("1", 3)).toBe(0);
    expect(parseChoice("3", 3)).toBe(2);
    expect(parseChoice("3. Corte", 3)).toBe(2);
    expect(parseChoice("4", 3)).toBeNull();
    expect(parseChoice("0", 3)).toBeNull();
    expect(parseChoice("hola", 3)).toBeNull();
  });
});

describe("parseDayInput", () => {
  const today = "2026-12-13";
  it("interpreta hoy/mañana", () => {
    expect(parseDayInput("hoy", today)).toBe("2026-12-13");
    expect(parseDayInput("mañana", today)).toBe("2026-12-14");
    expect(parseDayInput("pasado mañana", today)).toBe("2026-12-15");
  });
  it("acepta YYYY-MM-DD válido y rechaza inválido", () => {
    expect(parseDayInput("2026-12-25", today)).toBe("2026-12-25");
    expect(parseDayInput("2026-13-01", today)).toBeNull();
    expect(parseDayInput("2026-02-30", today)).toBeNull();
  });
  it("acepta DD/MM y salta al próximo año si ya pasó", () => {
    expect(parseDayInput("20/12", today)).toBe("2026-12-20");
    expect(parseDayInput("5/1", today)).toBe("2027-01-05"); // ya pasó en 2026
  });
  it("rechaza lo que no entiende", () => {
    expect(parseDayInput("el jueves", today)).toBeNull();
  });
});

describe("isAffirmative / isCancel", () => {
  it("reconoce confirmaciones y cancelaciones", () => {
    expect(isAffirmative("sí")).toBe(true);
    expect(isAffirmative("confirmar")).toBe(true);
    expect(isCancel("cancelar")).toBe(true);
    expect(isCancel("menu")).toBe(true);
    expect(isAffirmative("quizás")).toBe(false);
  });
});

describe("splitName", () => {
  it("parte nombre y apellido", () => {
    expect(splitName("Juan Pérez")).toEqual({ nombre: "Juan", apellido: "Pérez" });
    expect(splitName("Ana María López")).toEqual({ nombre: "Ana", apellido: "María López" });
    expect(splitName("Pelé")).toEqual({ nombre: "Pelé", apellido: "" });
  });
});

describe("formatHourLabel", () => {
  it("rotula en 12 h", () => {
    expect(formatHourLabel(9 * 60)).toBe("9:00 a. m.");
    expect(formatHourLabel(14 * 60 + 30)).toBe("2:30 p. m.");
    expect(formatHourLabel(0)).toBe("12:00 a. m.");
    expect(formatHourLabel(12 * 60)).toBe("12:00 p. m.");
  });
});
