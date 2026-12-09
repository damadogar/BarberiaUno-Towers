import { holdSlot } from "@barberia/db";

import { prisma } from "@/lib/prisma";
import { resolveRequestTenant } from "@/lib/tenant";

interface Body {
  tenant?: string;
  barberId?: string;
  serviceId?: string;
  startUtc?: string;
}

// POST /api/reservas/apartar — aparta una hora 10 min. Devuelve token o 409 si ya no está libre.
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as Body;
  const tenant = await resolveRequestTenant(body.tenant);
  if (!tenant) {
    return Response.json({ error: "Barbería no encontrada." }, { status: 404 });
  }
  if (!body.barberId || !body.serviceId || !body.startUtc) {
    return Response.json(
      { error: "Faltan datos: barberId, serviceId, startUtc." },
      { status: 400 },
    );
  }
  const hold = await holdSlot(prisma, tenant.id, {
    barberId: body.barberId,
    serviceId: body.serviceId,
    startUtc: new Date(body.startUtc),
  });
  if (!hold) {
    return Response.json({ error: "La hora ya no está disponible." }, { status: 409 });
  }
  return Response.json({ token: hold.token, venceEn: hold.venceEn.toISOString() });
}
