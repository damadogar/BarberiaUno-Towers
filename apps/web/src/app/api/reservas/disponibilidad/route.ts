import { getAvailableSlots } from "@barberia/db";

import { prisma } from "@/lib/prisma";
import { gateReservas } from "@/lib/reservas-guard";

// GET /api/reservas/disponibilidad?barberId=&serviceId=&date=YYYY-MM-DD — horas de inicio libres (ISO UTC).
export async function GET(req: Request) {
  const url = new URL(req.url);
  const gate = await gateReservas(url.searchParams.get("tenant"));
  if (!gate.tenant) {
    return gate.response;
  }
  const barberId = url.searchParams.get("barberId");
  const serviceId = url.searchParams.get("serviceId");
  const date = url.searchParams.get("date");
  if (!barberId || !serviceId || !date) {
    return Response.json(
      { error: "Faltan parámetros: barberId, serviceId, date." },
      { status: 400 },
    );
  }
  const slots = await getAvailableSlots(prisma, gate.tenant.id, {
    barberId,
    serviceId,
    dateKey: date,
  });
  return Response.json({ slots: slots.map((d) => d.toISOString()) });
}
