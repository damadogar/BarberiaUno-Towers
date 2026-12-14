import { describe, expect, it } from "vitest";

import { routeInbound, wantsHuman, type BotContext, type InboundTurn } from "./router";

const ctx: BotContext = {
  brandName: "BarberDemo",
  bookingUrl: "https://demo.example.com",
  businessOpen: true,
};

function turn(partial: Partial<InboundTurn> & { text: string }): InboundTurn {
  return {
    estado: "BOT",
    pausadoHasta: null,
    now: new Date("2026-12-13T15:00:00Z"),
    ...partial,
  };
}

describe("router de conversación de WhatsApp", () => {
  it("saluda con el menú ante un mensaje desconocido o 'hola'", () => {
    const r = routeInbound(turn({ text: "hola" }), ctx);
    expect(r.estado).toBe("BOT");
    expect(r.replies).toHaveLength(1);
    expect(r.replies[0]).toContain("BarberDemo");
    expect(r.replies[0]).toContain("Reservar");
  });

  it("marca intención RESERVAR a '1' o 'quiero una cita' (el flujo lo arranca el manejador)", () => {
    for (const text of ["1", "quiero una cita", "Agendar"]) {
      const r = routeInbound(turn({ text }), ctx);
      expect(r.intent).toBe("RESERVAR");
      expect(r.handedOff).toBe(false);
    }
  });

  it("deriva a un asesor y pausa el bot 12 h", () => {
    const now = new Date("2026-12-13T15:00:00Z");
    const r = routeInbound(turn({ text: "quiero hablar con un asesor", now }), ctx);
    expect(r.estado).toBe("ASESOR");
    expect(r.handedOff).toBe(true);
    expect(r.pausadoHasta?.getTime()).toBe(now.getTime() + 12 * 3600 * 1000);
    expect(r.replies).toHaveLength(1);
  });

  it("no responde mientras la conversación la atiende un asesor (pausa vigente)", () => {
    const now = new Date("2026-12-13T15:00:00Z");
    const r = routeInbound(
      turn({
        text: "sigo aquí",
        estado: "ASESOR",
        pausadoHasta: new Date(now.getTime() + 3600 * 1000),
        now,
      }),
      ctx,
    );
    expect(r.estado).toBe("ASESOR");
    expect(r.replies).toHaveLength(0);
  });

  it("reanuda el bot automáticamente cuando la pausa venció", () => {
    const now = new Date("2026-12-13T15:00:00Z");
    const r = routeInbound(
      turn({
        text: "hola",
        estado: "ASESOR",
        pausadoHasta: new Date(now.getTime() - 60 * 1000),
        now,
      }),
      ctx,
    );
    expect(r.estado).toBe("BOT");
    expect(r.replies[0]).toContain("Reservar");
  });

  it("fuera de horario el menú avisa que está cerrado", () => {
    const r = routeInbound(turn({ text: "hola" }), { ...ctx, businessOpen: false });
    expect(r.replies[0]).toContain("cerrados");
    const r2 = routeInbound(turn({ text: "reservar" }), { ...ctx, businessOpen: false });
    expect(r2.intent).toBe("RESERVAR");
  });

  it("prioriza reservar sobre 'ayuda' cuando el texto pide cita", () => {
    const r = routeInbound(turn({ text: "ayuda para reservar una cita" }), ctx);
    expect(r.estado).toBe("BOT");
    expect(r.handedOff).toBe(false);
    expect(r.intent).toBe("RESERVAR");
  });
});

describe("wantsHuman", () => {
  it("detecta petición de ayuda humana", () => {
    expect(wantsHuman("quiero hablar con un asesor")).toBe(true);
    expect(wantsHuman("necesito ayuda de una persona")).toBe(true);
    expect(wantsHuman("un humano por favor")).toBe(true);
  });

  it("no dispara con reservar ni con mensajes normales", () => {
    expect(wantsHuman("ayuda para reservar")).toBe(false);
    expect(wantsHuman("quiero un corte")).toBe(false);
    expect(wantsHuman("1")).toBe(false);
  });
});
