import path from "node:path";
import { fileURLToPath } from "node:url";

import dotenv from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createPrismaClient, handleInboundMessage, resumeBotConversation } from "./index";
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
