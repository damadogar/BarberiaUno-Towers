import { requestPhoneVerification } from "@barberia/db";

import { prisma } from "@/lib/prisma";
import { enforceReservasLimit } from "@/lib/rate-limit";
import { gateReservas } from "@/lib/reservas-guard";
import { exposeDevCode, getVerificationSender } from "@/lib/verification-sender";

interface Body {
  tenant?: string;
  celular?: string;
}

// POST /api/reservas/verificacion — genera y envía un código al celular (dev: va al log del servidor).
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as Body;
  const gate = await gateReservas(body.tenant);
  if (!gate.tenant) {
    return gate.response;
  }
  const tenant = gate.tenant;
  const limited = enforceReservasLimit(req, tenant.id, "verificacion");
  if (limited) {
    return limited;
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
