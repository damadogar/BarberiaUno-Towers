import { requestPhoneVerification } from "@barberia/db";

import { prisma } from "@/lib/prisma";
import { resolveRequestTenant } from "@/lib/tenant";
import { exposeDevCode, getVerificationSender } from "@/lib/verification-sender";

interface Body {
  tenant?: string;
  celular?: string;
}

// POST /api/reservas/verificacion — genera y envía un código al celular (dev: va al log del servidor).
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as Body;
  const tenant = await resolveRequestTenant(body.tenant);
  if (!tenant) {
    return Response.json({ error: "Barbería no encontrada." }, { status: 404 });
  }
  if (!body.celular) {
    return Response.json({ error: "Falta el celular." }, { status: 400 });
  }
  const { code, expiraEn } = await requestPhoneVerification(prisma, tenant.id, body.celular);
  await getVerificationSender().sendCode({ tenantId: tenant.id, celular: body.celular, code });
  return Response.json({
    enviado: true,
    expiraEn: expiraEn.toISOString(),
    // En desarrollo se devuelve el código para poder probar sin WhatsApp.
    ...(exposeDevCode ? { devCode: code } : {}),
  });
}
