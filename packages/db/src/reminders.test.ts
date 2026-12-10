import { describe, expect, it } from "vitest";

import {
  DEFAULT_REMINDER_TIPOS,
  REMINDER_LEAD_MINUTES,
  buildReminderMessage,
  enabledReminderTipos,
} from "./reminders";

describe("REMINDER_LEAD_MINUTES", () => {
  it("usa 24h, 2h y 20min", () => {
    expect(REMINDER_LEAD_MINUTES.H24).toBe(1440);
    expect(REMINDER_LEAD_MINUTES.H2).toBe(120);
    expect(REMINDER_LEAD_MINUTES.MIN20).toBe(20);
  });
});

describe("enabledReminderTipos", () => {
  it("devuelve el valor por defecto cuando no hay configuración", () => {
    expect(enabledReminderTipos(undefined)).toEqual([...DEFAULT_REMINDER_TIPOS]);
    expect(enabledReminderTipos(null)).toEqual([...DEFAULT_REMINDER_TIPOS]);
    expect(enabledReminderTipos({})).toEqual([...DEFAULT_REMINDER_TIPOS]);
  });

  it("respeta el arreglo configurado y filtra valores inválidos", () => {
    expect(enabledReminderTipos({ recordatorios: ["H2"] })).toEqual(["H2"]);
    expect(enabledReminderTipos({ recordatorios: ["H24", "MIN20", "XX"] })).toEqual([
      "H24",
      "MIN20",
    ]);
  });

  it("un arreglo vacío desactiva los recordatorios", () => {
    expect(enabledReminderTipos({ recordatorios: [] })).toEqual([]);
  });
});

describe("buildReminderMessage", () => {
  it("incluye el primer nombre, la barbería, el servicio y el barbero, con fecha/hora en la zona", () => {
    const msg = buildReminderMessage({
      clienteNombre: "Juan Pablo",
      barberiaNombre: "BarberDemo",
      servicioNombre: "Corte",
      barberoNombre: "Andrés Soto",
      // 2026-12-11 20:30 UTC = 15:30 en Bogotá (UTC-5), viernes.
      inicio: new Date("2026-12-11T20:30:00.000Z"),
      timeZone: "America/Bogota",
    });
    expect(msg).toContain("Juan"); // solo el primer nombre
    expect(msg).not.toContain("Juan Pablo");
    expect(msg).toContain("BarberDemo");
    expect(msg).toContain("Corte");
    expect(msg).toContain("Andrés Soto");
    expect(msg).toContain("viernes");
    expect(msg).toContain("11");
    expect(msg).toContain("diciembre");
    expect(msg).toContain("3:30");
  });
});
