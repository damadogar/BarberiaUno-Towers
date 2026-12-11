import { holdSlot } from "@barberia/db";

import { prisma } from "@/lib/prisma";
import { enforceReservasLimit } from "@/lib/rate-limit";
import { gateReservas } from "@/lib/reservas-guard";

interface Body {
  tenant?: string;
  barberId?: string;
  serviceId?: string;
  startUtc?: string;
}

// POST /api/reservas/apartar — aparta una hora 10 min. Devuelve token o 409 si ya no está libre.
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as Body;
  const gate = await gateReservas(body.tenant);
  if (!gate.tenant) {
    return gate.response;
  }
  const limited = enforceReservasLimit(req, gate.tenant.id, "apartar");
  if (limited) {
    return limited;
  }
  if (!body.barberId || !body.serviceId || !body.startUtc) {
    return Response.json(
      { error: "Faltan datos: barberId, serviceId, startUtc." },
      { status: 400 },
    );
  }
  const hold = await holdSlot(prisma, gate.tenant.id, {
    barberId: body.barberId,
    serviceId: body.serviceId,
    startUtc: new Date(body.startUtc),
  });
  if (!hold) {
    return Response.json({ error: "La hora ya no está disponible." }, { status: 409 });
  }
  return Response.json({ token: hold.token, venceEn: hold.venceEn.toISOString() });
}
