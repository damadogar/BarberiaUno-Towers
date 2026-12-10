import { getBookingCatalog } from "@barberia/db";

import { prisma } from "@/lib/prisma";
import { gateReservas } from "@/lib/reservas-guard";

// GET /api/reservas/catalogo — servicios y barberos activos de la barbería (público).
export async function GET(req: Request) {
  const url = new URL(req.url);
  const gate = await gateReservas(url.searchParams.get("tenant"));
  if (!gate.tenant) {
    return gate.response;
  }
  return Response.json(await getBookingCatalog(prisma, gate.tenant.id));
}
