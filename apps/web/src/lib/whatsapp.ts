import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

import { getTenantIntegrationSecrets, listStaffEmailsForHandoff } from "@barberia/db";
import {
  MetaWhatsappProvider,
  type MessagingProvider,
  SimulatedMessagingProvider,
} from "@barberia/integrations";

import { integrations } from "./integrations";
import { logEvent } from "./obs";
import { prisma } from "./prisma";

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
