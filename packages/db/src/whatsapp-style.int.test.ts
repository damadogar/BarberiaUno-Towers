import path from "node:path";
import { fileURLToPath } from "node:url";

import dotenv from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createPrismaClient, createStyle, handleInboundMessage } from "./index";
import { withTenant } from "./tenant";
import type { ChatStyleState, StyleImage } from "./whatsapp-style";
import type { PrismaClient } from "../generated/client/index.js";

// Pruebas de INTEGRACIÓN del asesor de estilo POR CHAT (E6.4): oferta tras reservar → consentimiento
// → foto → opciones → elección queda en la cita. Requieren Postgres (`pnpm dev:up`).
const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, "../../../.env"), quiet: true });

const suffix = Date.now().toString();
const celular = "+573049990001";
const VISION_JSON =
  '{"formaRostro":"ovalado","tipoCabello":"ondulado","densidad":"media","barba":"poblada","entradas":"leves","frente":"media"}';
const foto: StyleImage = { base64: "QUJD", mediaType: "image/jpeg" };
const runVision = async () => VISION_JSON;

let base: PrismaClient;
let tenantId: string;
let apptId = "";

const ctx = { brandName: "Estilo Chat", bookingUrl: "https://estilo.example.com" };

beforeAll(async () => {
  base = createPrismaClient();
  const t = await base.tenant.create({ data: { nombre: "Estilo Chat", slug: `estilo-chat-${suffix}` } });
  tenantId = t.id;

  await withTenant(base, tenantId, async (tx) => {
    const barber = await tx.barber.create({ data: { tenantId, nombre: "Barbero", comisionPct: "50" } });
    const service = await tx.service.create({
      data: { tenantId, nombre: "Corte", duracionMin: 30, precio: "25000" },
    });
    const customer = await tx.customer.create({
      data: { tenantId, nombre: "Cliente", apellido: "Chat", celular },
    });
    const inicio = new Date(Date.now() + 86_400_000);
    const appt = await tx.appointment.create({
      data: {
        tenantId,
        customerId: customer.id,
        barberId: barber.id,
        serviceId: service.id,
        inicio,
        fin: new Date(inicio.getTime() + 30 * 60_000),
        origen: "WHATSAPP",
      },
    });
    apptId = appt.id;
    // La conversación arranca ya con el asesor OFRECIDO (como si acabara de confirmar la reserva).
    const estado: ChatStyleState = { paso: "OFRECIDO", appointmentId: apptId };
    await tx.conversation.create({
      data: {
        tenantId,
        celular,
        estado: "BOT",
        flujoEstilo: estado as unknown as object,
      },
    });
  });

  await createStyle(base, tenantId, {
    nombre: "Pompadour",
    formasRostro: ["ovalado"],
    tiposCabello: ["ondulado"],
    incluyeBarba: true,
  });
  await createStyle(base, tenantId, { nombre: "Fade", formasRostro: ["ovalado"], tiposCabello: ["liso"] });
});

afterAll(async () => {
  if (base) {
    await base.tenant.delete({ where: { id: tenantId } });
    await base.$disconnect();
  }
});

function send(text: string, image?: StyleImage) {
  return handleInboundMessage({
    base,
    tenantId,
    celular,
    text,
    ...ctx,
    styleAdvisorEnabled: true,
    runVision,
    image: image ?? null,
  });
}

describe("asesor de estilo por chat", () => {
  it("recorre oferta → consentimiento → foto → opciones → elección", async () => {
    // 1) Acepta la oferta → pide consentimiento de foto.
    const r1 = await send("sí");
    expect(r1.replies.join(" ")).toContain("dato sensible");

    // 2) Autoriza la foto → pide la selfie.
    const r2 = await send("sí");
    expect(r2.replies.join(" ").toLowerCase()).toContain("selfie");

    // 3) Envía la foto → recibe 3 opciones ordenadas por puntaje.
    const r3 = await send("", foto);
    expect(r3.replies.join(" ")).toContain("1. *Pompadour*");

    // La foto no se guardó; sí el análisis + consentimiento.
    const analysis = await base.styleAnalysis.findUnique({ where: { appointmentId: apptId } });
    expect(analysis).not.toBeNull();
    const consent = await base.consent.findFirst({ where: { tenantId, tipo: "USO_FOTO" } });
    expect(consent).not.toBeNull();

    // 4) Elige la opción 1 → queda en la cita y el flujo termina.
    const r4 = await send("1");
    expect(r4.replies.join(" ")).toContain("Anotamos");
    const appt = await base.appointment.findUnique({ where: { id: apptId } });
    expect(appt?.estiloElegidoId).not.toBeNull();
    const convo = await base.conversation.findFirst({ where: { tenantId, celular } });
    expect(convo?.flujoEstilo).toBeNull();
  });

  it("si el cliente no quiere, el flujo termina sin pedir foto", async () => {
    await withTenant(base, tenantId, async (tx) => {
      const estado: ChatStyleState = { paso: "OFRECIDO", appointmentId: apptId };
      await tx.conversation.updateMany({
        where: { tenantId, celular },
        data: { flujoEstilo: estado as unknown as object },
      });
    });
    const r = await send("no");
    expect(r.replies.join(" ").toLowerCase()).toContain("cuando quieras");
    const convo = await base.conversation.findFirst({ where: { tenantId, celular } });
    expect(convo?.flujoEstilo).toBeNull();
  });
});
