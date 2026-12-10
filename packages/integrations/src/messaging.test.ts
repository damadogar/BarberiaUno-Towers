import { describe, expect, it } from "vitest";

import { SimulatedMailProvider } from "./mail";
import { MessagingError, SimulatedMessagingProvider, assertE164 } from "./messaging";

describe("SimulatedMessagingProvider", () => {
  it("envía un mensaje válido y lo registra en el outbox", async () => {
    const wa = new SimulatedMessagingProvider();
    const sent = await wa.sendText({ to: "+573001112233", body: "Tu cita es mañana a las 10:00." });

    expect(sent.id).toMatch(/^sim_/);
    expect(sent.provider).toBe("simulated");
    expect(sent.to).toBe("+573001112233");
    expect(wa.outbox).toHaveLength(1);
    expect(wa.outbox[0]?.body).toContain("mañana");
  });

  it("rechaza números que no están en formato E.164", async () => {
    const wa = new SimulatedMessagingProvider();
    await expect(wa.sendText({ to: "3001112233", body: "hola" })).rejects.toBeInstanceOf(MessagingError);
    expect(wa.outbox).toHaveLength(0);
  });

  it("rechaza cuerpos vacíos", async () => {
    const wa = new SimulatedMessagingProvider();
    await expect(wa.sendText({ to: "+573001112233", body: "   " })).rejects.toBeInstanceOf(MessagingError);
  });

  it("assertE164 acepta válidos y rechaza inválidos", () => {
    expect(() => assertE164("+573001112233")).not.toThrow();
    expect(() => assertE164("+0123")).toThrow();
    expect(() => assertE164("573001112233")).toThrow();
  });
});

describe("SimulatedMailProvider", () => {
  it("envía un correo válido y lo registra", async () => {
    const mail = new SimulatedMailProvider();
    const sent = await mail.send({ to: "dueno@barberia.co", subject: "Reporte semanal", html: "<p>hola</p>" });
    expect(sent.provider).toBe("simulated");
    expect(mail.outbox).toHaveLength(1);
  });

  it("rechaza correos inválidos", async () => {
    const mail = new SimulatedMailProvider();
    await expect(mail.send({ to: "no-es-correo", subject: "x", html: "x" })).rejects.toThrow();
  });
});
