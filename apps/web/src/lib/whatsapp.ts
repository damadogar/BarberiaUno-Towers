import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

import { getTenantIntegrationSecrets } from "@barberia/db";
import {
  MetaWhatsappProvider,
  type MessagingProvider,
  SimulatedMessagingProvider,
} from "@barberia/integrations";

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
