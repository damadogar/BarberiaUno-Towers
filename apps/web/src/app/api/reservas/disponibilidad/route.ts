import { getAvailableSlots } from "@barberia/db";

import { prisma } from "@/lib/prisma";
import { resolveRequestTenant } from "@/lib/tenant";

// GET /api/reservas/disponibilidad?barberId=&serviceId=&date=YYYY-MM-DD — horas de inicio libres (ISO UTC).
export async function GET(req: Request) {
  const url = new URL(req.url);
  const tenant = await resolveRequestTenant(url.searchParams.get("tenant"));
  if (!tenant) {
    return Response.json({ error: "Barbería no encontrada." }, { status: 404 });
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
  const slots = await getAvailableSlots(prisma, tenant.id, { barberId, serviceId, dateKey: date });
  return Response.json({ slots: slots.map((d) => d.toISOString()) });
}
