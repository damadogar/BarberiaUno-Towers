import { FEATURES } from "@barberia/core";
import { getBusinessReports, getEnabledFeatures, listBarbers } from "@barberia/db";
import type { NextRequest } from "next/server";

import { prisma } from "@/lib/prisma";
import { buildReportsPdf, buildReportsXlsx } from "@/lib/reports-export";
import { getPanelSession } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function monthDefaults(tz: string): { desde: string; hasta: string } {
  const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
  return { desde: `${hoy.slice(0, 7)}-01`, hasta: hoy };
}

export async function GET(req: NextRequest): Promise<Response> {
  const session = await getPanelSession();
  if (!session || !session.tenantId) {
    return new Response("No autorizado.", { status: 401 });
  }

  const enabled = await getEnabledFeatures(prisma, session.tenantId);
  if (!enabled.has(FEATURES.REPORTS_COMMISSIONS_RANKING)) {
    return new Response("El módulo de reportes no está activo.", { status: 403 });
  }

  const tenant = await prisma.tenant.findUnique({
    where: { id: session.tenantId },
    select: { nombre: true, zonaHoraria: true },
  });
  const tz = tenant?.zonaHoraria ?? "America/Bogota";

  const { searchParams } = req.nextUrl;
  const formato = searchParams.get("formato") === "pdf" ? "pdf" : "xlsx";
  const def = monthDefaults(tz);
  const spDesde = searchParams.get("desde");
  const spHasta = searchParams.get("hasta");
  const desdeKey = spDesde && DATE.test(spDesde) ? spDesde : def.desde;
  const hastaKey = spHasta && DATE.test(spHasta) ? spHasta : def.hasta;

  const esBarbero = session.role === "BARBERO";
  const canMoney = session.role === "ADMIN" || session.role === "SUPERADMIN";
  const scopeBarberId = esBarbero
    ? (session.barberId ?? undefined)
    : searchParams.get("barbero") || undefined;

  let barberoNombre: string | null = null;
  if (scopeBarberId) {
    const barbers = await listBarbers(prisma, session.tenantId);
    barberoNombre = barbers.find((b) => b.id === scopeBarberId)?.nombre ?? null;
  }

  let reports;
  try {
    reports = await getBusinessReports(prisma, session.tenantId, {
      desdeKey,
      hastaKey,
      timeZone: tz,
      barberId: scopeBarberId,
    });
  } catch {
    return new Response("Rango de fechas inválido.", { status: 400 });
  }

  const meta = { barberiaNombre: tenant?.nombre ?? "Barbería", canMoney, barberoNombre };
  const base = `reporte_${desdeKey}_${hastaKey}`;

  if (formato === "pdf") {
    const bytes = await buildReportsPdf(reports, meta);
    return new Response(Buffer.from(bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${base}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  }

  const bytes = await buildReportsXlsx(reports, meta);
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${base}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
