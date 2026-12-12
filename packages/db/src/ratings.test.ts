import { describe, expect, it } from "vitest";

import { buildRatingRequestMessage, signRatingToken, verifyRatingToken } from "./ratings";

const secret = "secreto-de-prueba-para-ratings";

describe("token de calificación", () => {
  it("firma y verifica el appointmentId de ida y vuelta", () => {
    const token = signRatingToken("appt_123", secret);
    expect(verifyRatingToken(token, secret)).toBe("appt_123");
  });

  it("rechaza token con firma inválida (otro secreto)", () => {
    const token = signRatingToken("appt_123", secret);
    expect(verifyRatingToken(token, "otro-secreto")).toBeNull();
  });

  it("rechaza token manipulado", () => {
    const token = signRatingToken("appt_123", secret);
    const [, sig] = token.split(".");
    expect(verifyRatingToken(`payloadfalso.${sig}`, secret)).toBeNull();
    expect(verifyRatingToken("sinpunto", secret)).toBeNull();
  });

  it("rechaza token vencido", () => {
    const t0 = 1_000_000_000_000;
    const token = signRatingToken("appt_123", secret, { ttlDays: 1, now: t0 });
    // dentro de la vigencia
    expect(verifyRatingToken(token, secret, t0 + 3_600_000)).toBe("appt_123");
    // pasado el vencimiento (1 día + 1 ms)
    expect(verifyRatingToken(token, secret, t0 + 86_400_000 + 1)).toBeNull();
  });
});

describe("buildRatingRequestMessage", () => {
  it("arma el mensaje con nombre, barbería y enlace", () => {
    const msg = buildRatingRequestMessage({
      clienteNombre: "Ana",
      barberiaNombre: "BarberDemo",
      url: "https://demo.test/calificar/abc",
    });
    expect(msg).toContain("Ana");
    expect(msg).toContain("BarberDemo");
    expect(msg).toContain("https://demo.test/calificar/abc");
  });

  it("usa un saludo por defecto si no hay nombre", () => {
    const msg = buildRatingRequestMessage({
      clienteNombre: "",
      barberiaNombre: "BarberDemo",
      url: "https://x/y",
    });
    expect(msg.startsWith("Hola")).toBe(true);
  });
});
