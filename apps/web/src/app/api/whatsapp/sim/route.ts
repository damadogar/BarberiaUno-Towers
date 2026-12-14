import { FEATURES } from "@barberia/core";
import { getEnabledFeatures, handleInboundMessage, type StyleImage } from "@barberia/db";
import { SimulatedLlmProvider } from "@barberia/integrations";

import { prisma } from "@/lib/prisma";
import { tenantOrigin } from "@/lib/tenant-origin";
import { agentRunnerForTenant, notifyHandoff, visionRunnerForTenant } from "@/lib/whatsapp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Simulador de WhatsApp para **desarrollo** (E3.1): inyecta un mensaje entrante como si viniera de
 * un cliente y devuelve las respuestas del bot, para probar la máquina de conversación sin Meta.
 * Desactivado en producción (404). No envía nada real: las respuestas vuelven en el JSON.
 *
 *   curl -X POST http://localhost:3000/api/whatsapp/sim \
 *     -H 'content-type: application/json' \
 *     --data '{"tenant":"barberia-demo","celular":"+573001112233","text":"hola"}'
 */
export async function POST(req: Request): Promise<Response> {
  if ((process.env.NODE_ENV ?? "development") === "production") {
    return new Response("not found", { status: 404 });
  }

  let body: {
    tenant?: string;
    celular?: string;
    text?: string;
    imageBase64?: string;
    imageMediaType?: string;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return Response.json({ error: "JSON inválido." }, { status: 400 });
  }

  const slug = (body.tenant ?? "barberia-demo").trim();
  const celular = (body.celular ?? "+573001112233").trim();
  const text = body.text ?? "";
  const image: StyleImage | null = body.imageBase64
    ? { base64: body.imageBase64, mediaType: body.imageMediaType ?? "image/jpeg" }
    : null;
  if (!/^\+[1-9]\d{7,14}$/.test(celular)) {
    return Response.json({ error: "celular debe estar en formato E.164 (+57…)." }, { status: 400 });
  }

  const tenant = await prisma.tenant.findUnique({
    where: { slug },
    select: { id: true, nombre: true, slug: true, dominio: true, activo: true },
  });
  if (!tenant || !tenant.activo) {
    return Response.json({ error: `Barbería no encontrada o inactiva: ${slug}` }, { status: 404 });
  }

  const bookingUrl = await tenantOrigin({ slug: tenant.slug, dominio: tenant.dominio });
  const runAgent = await agentRunnerForTenant(tenant.id);
  const enabled = await getEnabledFeatures(prisma, tenant.id);
  const styleAdvisorEnabled = enabled.has(FEATURES.STYLE_ADVISOR);
  // Visión por tenant (clave Claude real); en desarrollo, si no hay clave, cae al simulador para
  // poder recorrer el asesor de estilo de punta a punta sin credenciales.
  const sim = new SimulatedLlmProvider();
  const runVision =
    (await visionRunnerForTenant(tenant.id)) ??
    (async (images) => (await sim.completeWithImages({ prompt: "clasifica", images })).text);

  const result = await handleInboundMessage({
    base: prisma,
    tenantId: tenant.id,
    celular,
    text,
    brandName: tenant.nombre,
    bookingUrl,
    runAgent,
    image,
    styleAdvisorEnabled,
    runVision,
  });

  if (result.handedOff) {
    await notifyHandoff({ tenantId: tenant.id, brandName: tenant.nombre, celular });
  }

  return Response.json({
    tenant: tenant.slug,
    celular,
    entrada: text,
    estado: result.estado,
    handoff: result.handedOff,
    respuestas: result.replies,
  });
}
