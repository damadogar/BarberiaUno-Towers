import { describe, expect, it } from "vitest";

import { localFromUtc, utcFromLocal, weekdayOf } from "./timezone";

const BOGOTA = "America/Bogota"; // UTC-5 fijo, sin horario de verano

describe("timezone (America/Bogota)", () => {
  it("convierte hora local a UTC (9:00 local = 14:00 UTC)", () => {
    expect(utcFromLocal("2026-12-10", 9 * 60, BOGOTA).toISOString()).toBe(
      "2026-12-10T14:00:00.000Z",
    );
  });

  it("convierte UTC a hora local (14:00 UTC = 9:00 local del mismo día)", () => {
    const local = localFromUtc(new Date("2026-12-10T14:00:00Z"), BOGOTA);
    expect(local).toEqual({ dateKey: "2026-12-10", minutes: 9 * 60 });
  });

  it("ida y vuelta es estable", () => {
    const utc = utcFromLocal("2026-06-15", 10 * 60 + 30, BOGOTA);
    expect(localFromUtc(utc, BOGOTA)).toEqual({ dateKey: "2026-06-15", minutes: 10 * 60 + 30 });
  });

  it("maneja el cruce de medianoche (23:00 UTC = 18:00 local)", () => {
    expect(localFromUtc(new Date("2026-12-10T23:00:00Z"), BOGOTA)).toEqual({
      dateKey: "2026-12-10",
      minutes: 18 * 60,
    });
  });

  it("weekdayOf: 2026-12-10 es jueves (4)", () => {
    expect(weekdayOf("2026-12-10")).toBe(4);
  });
});
