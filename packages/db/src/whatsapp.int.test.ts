import path from "node:path";
import { fileURLToPath } from "node:url";

import dotenv from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { AgentDecision } from "@barberia/core";

import {
  buildAgentContext,
  countWaitingConversations,
  createPrismaClient,
  handleInboundMessage,
  listConversations,
  listStaffEmailsForHandoff,
  resumeBotConversation,
} from "./index";
import type { PrismaClient } from "../generated/client/index.js";

const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, "../../../.env"), quiet: true });

const suffix = Date.now().toString();
let base: PrismaClient;
let tenantId: string;
const celular = "+573009998877";
const ctx = { brandName: "WA Demo", bookingUrl: "https://wa-demo.example.com" };

beforeAll(async () => {
  base = createPrismaClient();
  const t = await base.tenant.create({ data: { nombre: "WA Demo", slug: `wa-demo-${suffix}` } });
  tenantId = t.id;
});

afterAll(async () => {
  if (base) {
    await base.tenant.delete({ where: { id: tenantId } });
    await base.$disconnect();
  }
});

async function logCount() {
  return base.messageLog.count({ where: { tenantId } });
}

describe("handleInboundMessage", () => {
  it("crea la conversación y responde el menú ante 'hola'", async () => {
    const r = await handleInboundMessage({ base, tenantId, celular, text: "hola", ...ctx });
    expect(r.estado).toBe("BOT");
    expect(r.replies).toHaveLength(1);
    expect(r.replies[0]).toContain("Reservar");

    const convo = await base.conversation.findFirst({ where: { tenantId, celular } });
    expect(convo).not.toBeNull();
    // 1 entrante + 1 saliente.
    expect(await logCount()).toBe(2);
  });

  it("deriva a asesor y pausa el bot", async () => {
    const r = await handleInboundMessage({
      base,
      tenantId,
      celular,
      text: "quiero hablar con un asesor",
      ...ctx,
    });
    expect(r.estado).toBe("ASESOR");
    expect(r.handedOff).toBe(true);
    const convo = await base.conversation.findFirst({ where: { tenantId, celular } });
    expect(convo?.estado).toBe("ASESOR");
    expect(convo?.pausadoHasta).toBeInstanceOf(Date);
  });

  it("reanuda el bot con resumeBotConversation", async () => {
    await resumeBotConversation(base, tenantId, celular);
    const convo = await base.conversation.findFirst({ where: { tenantId, celular } });
    expect(convo?.estado).toBe("BOT");
    expect(convo?.pausadoHasta).toBeNull();
  });

  it("es idempotente ante reentrega del mismo waMessageId", async () => {
    const waMessageId = `wamid.${suffix}.A`;
    const otro = "+573001234567";
    const before = await base.messageLog.count({ where: { tenantId } });

    const r1 = await handleInboundMessage({
      base,
      tenantId,
      celular: otro,
      text: "hola",
      waMessageId,
      ...ctx,
    });
    expect(r1.duplicate).toBe(false);
    const mid = await base.messageLog.count({ where: { tenantId } });
    expect(mid).toBe(before + 2); // entrante + saliente

    const r2 = await handleInboundMessage({
      base,
      tenantId,
      celular: otro,
      text: "hola",
      waMessageId,
      ...ctx,
    });
    expect(r2.duplicate).toBe(true);
    expect(r2.replies).toHaveLength(0);
    // No se registró nada nuevo.
    expect(await base.messageLog.count({ where: { tenantId } })).toBe(mid);
  });
});

describe("bandeja de conversaciones (E3.3)", () => {
  it("lista las conversaciones con las que esperan asesor primero", async () => {
    // `celular` quedó en BOT (se reanudó); `otro` en BOT. Dejamos uno esperando asesor.
    await handleInboundMessage({ base, tenantId, celular, text: "asesor", ...ctx });

    const rows = await listConversations(base, tenantId, { limit: 50 });
    expect(rows.length).toBeGreaterThanOrEqual(2);
    // El primero debe ser el que espera asesor.
    expect(rows[0]?.estado).toBe("ASESOR");
    expect(rows[0]?.celular).toBe(celular);

    const soloEsperando = await listConversations(base, tenantId, { estado: "ASESOR" });
    expect(soloEsperando.every((c) => c.estado === "ASESOR")).toBe(true);
  });

  it("construye el contexto del agente (sin catálogo = servicios vacíos)", async () => {
    const ctx = await buildAgentContext(base, tenantId, new Date(), "America/Bogota", "WA Demo");
    expect(ctx.brandName).toBe("WA Demo");
    expect(ctx.servicios).toEqual([]);
    expect(ctx.abiertoAhora).toBe(false);
  });

  it("devuelve solo los correos de ADMIN/ASESOR del tenant para el aviso", async () => {
    await base.user.createMany({
      data: [
        { tenantId, name: "Ana Admin", email: `admin-${suffix}@wa.test`, role: "ADMIN" },
        { tenantId, name: "Aldo Asesor", email: `asesor-${suffix}@wa.test`, role: "ASESOR" },
        { tenantId, name: "Beto Barbero", email: `barbero-${suffix}@wa.test`, role: "BARBERO" },
      ],
    });
    const correos = await listStaffEmailsForHandoff(base, tenantId);
    const emails = correos.map((c) => c.email);
    expect(emails).toContain(`admin-${suffix}@wa.test`);
    expect(emails).toContain(`asesor-${suffix}@wa.test`);
    expect(emails).not.toContain(`barbero-${suffix}@wa.test`);
  });
});

describe("agente con IA (E3.4)", () => {
  const agente = (d: AgentDecision) => async () => d;

  it("'responder' envía el mensaje del modelo y deja el bot activo", async () => {
    const cel = "+573007770001";
    const r = await handleInboundMessage({
      base,
      tenantId,
      celular: cel,
      text: "¿cuánto vale el corte?",
      ...ctx,
      runAgent: agente({ action: "responder", mensaje: "El corte vale $25.000." }),
    });
    expect(r.estado).toBe("BOT");
    expect(r.replies).toEqual(["El corte vale $25.000."]);
  });

  it("'asesor' deriva a una persona y pausa el bot", async () => {
    const cel = "+573007770002";
    const r = await handleInboundMessage({
      base,
      tenantId,
      celular: cel,
      text: "quiero hablar con alguien",
      ...ctx,
      runAgent: agente({ action: "asesor", mensaje: "Te conecto con el equipo." }),
    });
    expect(r.estado).toBe("ASESOR");
    expect(r.handedOff).toBe(true);
    expect(r.replies).toEqual(["Te conecto con el equipo."]);
  });

  it("no llama al agente mientras un asesor atiende (pausa vigente)", async () => {
    const cel = "+573007770003";
    // Primer mensaje: deriva a asesor (pausa el bot).
    await handleInboundMessage({
      base,
      tenantId,
      celular: cel,
      text: "asesor",
      ...ctx,
      runAgent: agente({ action: "asesor", mensaje: "Ya te atienden." }),
    });
    // Segundo mensaje durante la pausa: el agente NO debe ejecutarse y el bot calla.
    let llamado = false;
    const r = await handleInboundMessage({
      base,
      tenantId,
      celular: cel,
      text: "sigo aquí",
      ...ctx,
      runAgent: async () => {
        llamado = true;
        return { action: "responder", mensaje: "no debería responder" };
      },
    });
    expect(llamado).toBe(false);
    expect(r.estado).toBe("ASESOR");
    expect(r.replies).toEqual([]);
  });

  it("cae al menú determinista cuando el agente devuelve null", async () => {
    const cel = "+573007770004";
    const r = await handleInboundMessage({
      base,
      tenantId,
      celular: cel,
      text: "hola",
      ...ctx,
      runAgent: async () => null,
    });
    expect(r.estado).toBe("BOT");
    expect(r.replies[0]).toContain("Reservar");
  });
});

describe("cabos de la Etapa 3", () => {
  it("permite salir a un asesor en medio de la reserva", async () => {
    const cel = "+573009990001";
    // Simula una reserva en curso (con un apartado inexistente: liberar no falla).
    await base.conversation.create({
      data: { tenantId, celular: cel, estado: "BOT", flujoReserva: { paso: "HORA", holdToken: "nope" } },
    });
    const r = await handleInboundMessage({
      base,
      tenantId,
      celular: cel,
      text: "mejor necesito ayuda de una persona",
      ...ctx,
    });
    expect(r.estado).toBe("ASESOR");
    expect(r.handedOff).toBe(true);
    const convo = await base.conversation.findFirst({ where: { tenantId, celular: cel } });
    expect(convo?.flujoReserva).toBeNull();
  });

  it("cuenta las conversaciones que esperan asesor", async () => {
    const n = await countWaitingConversations(base, tenantId);
    expect(n).toBeGreaterThanOrEqual(1);
  });
});
