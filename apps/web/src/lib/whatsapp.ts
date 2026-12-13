import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

import {
  type AgentContext,
  type AgentDecision,
  buildAgentSystemPrompt,
  parseAgentReply,
} from "@barberia/core";
import { getTenantIntegrationSecrets, listStaffEmailsForHandoff } from "@barberia/db";
import {
  AnthropicLlmProvider,
  MetaWhatsappProvider,
  type MessagingProvider,
  SimulatedMessagingProvider,
} from "@barberia/integrations";

import { integrations } from "./integrations";
import { logEvent } from "./obs";
import { prisma } from "./prisma";

/** Modelo para el agente de WhatsApp (barato y rápido; sirve para clasificar y redactar breve). */
const CLAUDE_MODEL = process.env.CLAUDE_MODEL ?? "claude-haiku-5-5";

/** Firma del callback de IA que consume `handleInboundMessage`. */
export type AgentRunner = (ctx: AgentContext, text: string) => Promise<AgentDecision | null>;

/**
 * Proveedor de mensajería **por barbería**: usa el token cifrado del tenant + su Phone Number ID
 * (columna de enrutado). Si falta el token, cae al simulador (desarrollo), de modo que el flujo
 * del bot se puede construir y probar sin credenciales reales.
 */
export async function messagingForTenant(
  tenantId: string,
  phoneNumberId: string | null,
): Promise<MessagingProvider> {
  const secrets = await getTenantIntegrationSecrets(prisma, tenantId);
  if (secrets.whatsappToken && phoneNumberId) {
    return new MetaWhatsappProvider({ token: secrets.whatsappToken, phoneNumberId });
  }
  return new SimulatedMessagingProvider({ log: true });
}

/**
 * Agente con IA **por barbería** (E3.4): usa la clave Claude cifrada del tenant. Si no está
 * configurada, devuelve undefined → `handleInboundMessage` cae al menú determinista (E3.1/E3.2).
 * El modelo solo clasifica y redacta respuestas de información; la reserva sigue el paso a paso.
 */
export async function agentRunnerForTenant(tenantId: string): Promise<AgentRunner | undefined> {
  const secrets = await getTenantIntegrationSecrets(prisma, tenantId);
  if (!secrets.claudeApiKey) return undefined;
  const llm = new AnthropicLlmProvider({ apiKey: secrets.claudeApiKey, model: CLAUDE_MODEL });
  return async (ctx, text) => {
    const clean = text.trim();
    if (!clean) return null;
    const result = await llm.complete({
      system: buildAgentSystemPrompt(ctx),
      prompt: clean,
      maxTokens: 400,
    });
    return parseAgentReply(result.text);
  };
}

/**
 * Verifica la firma `X-Hub-Signature-256` de un webhook de Meta sobre el cuerpo crudo, con el
 * App Secret del tenant. Devuelve true si no hay secreto configurado (desarrollo/simulador): en ese
 * caso el llamador decide si procesa (se registra que no se verificó).
 */
export function verifyMetaSignature(
  rawBody: string,
  signatureHeader: string | null,
  appSecret: string | null,
): { verified: boolean; skipped: boolean } {
  if (!appSecret) return { verified: true, skipped: true };
  if (!signatureHeader || !signatureHeader.startsWith("sha256=")) {
    return { verified: false, skipped: false };
  }
  const expected = createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex");
  const got = signatureHeader.slice("sha256=".length);
  const a = Buffer.from(expected, "hex");
  const b = Buffer.from(got, "hex");
  if (a.length !== b.length) return { verified: false, skipped: false };
  return { verified: timingSafeEqual(a, b), skipped: false };
}

/**
 * Avisa al equipo (ADMIN/ASESOR) por correo cuando un cliente pide un asesor (handoff). El bot queda
 * en pausa y la conversación aparece "esperando atención" en la bandeja del panel. En desarrollo el
 * correo se simula (ver `integrations`). No rompe el flujo si un envío falla.
 */
export async function notifyHandoff(opts: {
  tenantId: string;
  brandName: string;
  celular: string;
}): Promise<number> {
  const staff = await listStaffEmailsForHandoff(prisma, opts.tenantId);
  let sent = 0;
  for (const s of staff) {
    try {
      await integrations.mail.send({
        to: s.email,
        subject: `Un cliente pidió atención por WhatsApp — ${opts.brandName}`,
        html:
          `<p>Hola ${s.name}:</p>` +
          `<p>El cliente <b>${opts.celular}</b> solicitó hablar con un asesor por WhatsApp. ` +
          `El bot quedó en pausa.</p>` +
          `<p>Abre la <b>bandeja de conversaciones</b> del panel para atenderlo; al terminar, usa ` +
          `“Retomar bot”.</p>`,
        text:
          `El cliente ${opts.celular} pidió un asesor por WhatsApp. El bot quedó en pausa. ` +
          `Atiéndelo desde la bandeja de conversaciones del panel.`,
      });
      sent++;
    } catch {
      // Un correo que falla no debe tumbar la atención; se registra agregado abajo.
    }
  }
  logEvent("whatsapp.handoff_aviso", { tenantId: opts.tenantId, destinatarios: staff.length, enviados: sent });
  return sent;
}
