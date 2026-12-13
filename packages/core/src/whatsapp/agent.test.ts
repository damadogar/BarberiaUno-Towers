import { describe, expect, it } from "vitest";

import { type AgentContext, buildAgentSystemPrompt, parseAgentReply } from "./agent";

const ctx: AgentContext = {
  brandName: "BarberDemo",
  servicios: [
    { nombre: "Corte", precio: "$25.000", duracionMin: 30 },
    { nombre: "Barba", precio: "$18.000", duracionMin: 20 },
  ],
  horario: "lun–sáb 9:00 a. m.–6:00 p. m.",
  abiertoAhora: true,
  direccion: "Calle 1 # 2-3",
};

describe("buildAgentSystemPrompt", () => {
  it("incluye marca, servicios con precio, horario y ubicación", () => {
    const p = buildAgentSystemPrompt(ctx);
    expect(p).toContain("BarberDemo");
    expect(p).toContain("Corte — $25.000 (30 min)");
    expect(p).toContain("lun–sáb 9:00 a. m.–6:00 p. m.");
    expect(p).toContain("Calle 1 # 2-3");
    expect(p).toContain("abierto");
  });

  it("marca como no disponible lo que falta", () => {
    const p = buildAgentSystemPrompt({ ...ctx, servicios: [], horario: "", direccion: "" });
    expect(p).toContain("Servicios:\n(no disponible)");
    expect(p).toContain("Horario: (no disponible)");
    expect(p).toContain("Ubicación: (no disponible)");
  });
});

describe("parseAgentReply", () => {
  it("parsea una respuesta JSON limpia", () => {
    const d = parseAgentReply('{"action":"responder","mensaje":"El corte vale $25.000."}');
    expect(d).toEqual({ action: "responder", mensaje: "El corte vale $25.000." });
  });

  it("tolera texto y cercos alrededor del JSON", () => {
    const d = parseAgentReply('Claro:\n```json\n{"action":"reservar","mensaje":"¡Te ayudo!"}\n```');
    expect(d).toEqual({ action: "reservar", mensaje: "¡Te ayudo!" });
  });

  it("acepta reservar/asesor aunque el mensaje venga vacío", () => {
    expect(parseAgentReply('{"action":"asesor","mensaje":""}')).toEqual({
      action: "asesor",
      mensaje: "",
    });
  });

  it("normaliza la acción (mayúsculas/espacios)", () => {
    expect(parseAgentReply('{"action":" Reservar ","mensaje":"ok"}')?.action).toBe("reservar");
  });

  it("devuelve null ante acción inválida, JSON roto o responder sin mensaje", () => {
    expect(parseAgentReply('{"action":"otra","mensaje":"x"}')).toBeNull();
    expect(parseAgentReply("no soy json")).toBeNull();
    expect(parseAgentReply('{"action":"responder","mensaje":""}')).toBeNull();
    expect(parseAgentReply("")).toBeNull();
  });
});
