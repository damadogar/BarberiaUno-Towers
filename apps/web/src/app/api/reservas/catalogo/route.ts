import { getBookingCatalog } from "@barberia/db";

import { prisma } from "@/lib/prisma";
import { resolveRequestTenant } from "@/lib/tenant";

// GET /api/reservas/catalogo — servicios y barberos activos de la barbería (público).
export async function GET(req: Request) {
  const url = new URL(req.url);
  const tenant = await resolveRequestTenant(url.searchParams.get("tenant"));
  if (!tenant) {
    return Response.json({ error: "Barbería no encontrada." }, { status: 404 });
  }
  return Response.json(await getBookingCatalog(prisma, tenant.id));
}
