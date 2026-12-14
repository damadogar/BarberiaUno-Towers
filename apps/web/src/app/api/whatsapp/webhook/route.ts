import { FEATURES } from "@barberia/core";
import {
  findTenantForWhatsapp,
  getEnabledFeatures,
  getTenantIntegrationSecrets,
  handleInboundMessage,
  type StyleImage,
} from "@barberia/db";

import { logEvent } from "@/lib/obs";
import { prisma } from "@/lib/prisma";
import { tenantOrigin } from "@/lib/tenant-origin";
import {
  agentRunnerForTenant,
  downloadWhatsappMedia,
  messagingForTenant,
  notifyHandoff,
  verifyMetaSignature,
  visionRunnerForTenant,
} from "@/lib/whatsapp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Webhook de WhatsApp Cloud API (E3.1). Multi-tenant: una sola URL; la barbería se resuelve por el
 * `phone_number_id` del payload (columna `Tenant.whatsappPhoneId`). El verify token del GET es de
 * plataforma (`WHATSAPP_VERIFY_TOKEN`), ya que el dueño administra las apps de Meta; la firma del
 * POST se valida con el App Secret de cada tenant (si está configurado).
 */

// --- Verificación de suscripción (Meta hace GET con hub.*). ---------------------------------
export async function GET(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");
  const expected = process.env.WHATSAPP_VERIFY_TOKEN;

  if (mode === "subscribe" && expected && token === expected && challenge) {
    return new Response(challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return new Response("forbidden", { status: 403 });
}

// --- Mensajes entrantes. ----------------------------------------------------------------------
interface WaMessage {
  from?: string;
  id?: string;
  type?: string;
  text?: { body?: string };
  image?: { id?: string; mime_type?: string };
}
interface WaValue {
  metadata?: { phone_number_id?: string };
  messages?: WaMessage[];
}
interface WaPayload {
  entry?: { changes?: { value?: WaValue }[] }[];
}

export async function POST(req: Request): Promise<Response> {
  const raw = await req.text();
  const signature = req.headers.get("x-hub-signature-256");

  let payload: WaPayload;
  try {
    payload = JSON.parse(raw) as WaPayload;
  } catch {
    return new Response("bad request", { status: 400 });
  }

  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value;
      const phoneId = value?.metadata?.phone_number_id;
      const messages = value?.messages ?? [];
      if (!phoneId || messages.length === 0) continue;

      try {
        const tenant = await findTenantForWhatsapp(prisma, phoneId);
        if (!tenant) {
          logEvent("whatsapp.sin_tenant", { phoneId });
          continue;
        }
        if (!tenant.activo) {
          logEvent("whatsapp.tenant_inactivo", { tenantId: tenant.id });
          continue;
        }

        const secrets = await getTenantIntegrationSecrets(prisma, tenant.id);
        const sig = verifyMetaSignature(raw, signature, secrets.whatsappAppSecret);
        if (!sig.verified) {
          logEvent("whatsapp.firma_invalida", { tenantId: tenant.id });
          continue;
        }
        if (sig.skipped) {
          logEvent("whatsapp.firma_no_verificada", { tenantId: tenant.id });
        }

        const bookingUrl = await tenantOrigin({ slug: tenant.slug, dominio: tenant.dominio });
        const provider = await messagingForTenant(tenant.id, phoneId);
        const runAgent = await agentRunnerForTenant(tenant.id);
        const enabled = await getEnabledFeatures(prisma, tenant.id);
        const styleAdvisorEnabled = enabled.has(FEATURES.STYLE_ADVISOR);
        const runVision = await visionRunnerForTenant(tenant.id);

        for (const msg of messages) {
          // Texto e imagen (la imagen alimenta el asesor de estilo, E6.4); otros tipos se ignoran.
          if (msg.type && msg.type !== "text" && msg.type !== "image") continue;
          const from = msg.from ? `+${msg.from.replace(/^\+/, "")}` : null;
          if (!from) continue;
          const text = msg.text?.body ?? "";
          let image: StyleImage | null = null;
          if (msg.type === "image" && msg.image?.id) {
            image = await downloadWhatsappMedia(secrets.whatsappToken, msg.image.id);
          }

          const result = await handleInboundMessage({
            base: prisma,
            tenantId: tenant.id,
            celular: from,
            text,
            waMessageId: msg.id ?? null,
            brandName: tenant.nombre,
            bookingUrl,
            runAgent,
            image,
            styleAdvisorEnabled,
            runVision,
          });

          for (const body of result.replies) {
            await provider.sendText({ to: from, body });
          }
          if (result.handedOff) {
            await notifyHandoff({ tenantId: tenant.id, brandName: tenant.nombre, celular: from });
          }
          logEvent("whatsapp.entrante", {
            tenantId: tenant.id,
            respuestas: result.replies.length,
            handoff: result.handedOff,
            duplicado: result.duplicate,
          });
        }
      } catch (e) {
        // Nunca romper el 200 a Meta por un fallo de un mensaje; se registra y se sigue.
        logEvent("whatsapp.error", { phoneId, error: e instanceof Error ? e.message : String(e) });
      }
    }
  }

  return new Response("ok", { status: 200 });
}
