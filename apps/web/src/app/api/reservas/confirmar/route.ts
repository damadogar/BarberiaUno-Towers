import { createAppointment, findOrCreateCustomer, verifyPhoneCode } from "@barberia/db";

import { logEvent } from "@/lib/obs";
import { prisma } from "@/lib/prisma";
import { gateReservas } from "@/lib/reservas-guard";

interface ClienteNuevo {
  nombre?: string;
  apellido?: string;
  cumpleanosDia?: number;
  cumpleanosMes?: number;
  correo?: string;
  aceptaDatos?: boolean;
  aceptaMarketing?: boolean;
}

interface Body {
  tenant?: string;
  barberId?: string;
  serviceId?: string;
  startUtc?: string;
  holdToken?: string;
  celular?: string;
  codigo?: string;
  cliente?: ClienteNuevo;
}

// POST /api/reservas/confirmar — verifica el código, identifica/crea al cliente y crea la cita.
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as Body;
  const gate = await gateReservas(body.tenant);
  if (!gate.tenant) {
    return gate.response;
  }
  const tenant = gate.tenant;
  if (!body.barberId || !body.serviceId || !body.startUtc || !body.celular || !body.codigo) {
    return Response.json(
      { error: "Faltan datos: barberId, serviceId, startUtc, celular, codigo." },
      { status: 400 },
    );
  }

  const codigoOk = await verifyPhoneCode(prisma, tenant.id, body.celular, body.codigo);
  if (!codigoOk) {
    return Response.json({ error: "Código inválido o vencido." }, { status: 400 });
  }

  try {
    const customer = await findOrCreateCustomer(prisma, tenant.id, {
      celular: body.celular,
      nombre: body.cliente?.nombre ?? "",
      apellido: body.cliente?.apellido ?? "",
      cumpleanosDia: body.cliente?.cumpleanosDia ?? null,
      cumpleanosMes: body.cliente?.cumpleanosMes ?? null,
      correo: body.cliente?.correo ?? null,
      aceptaDatos: body.cliente?.aceptaDatos ?? false,
      aceptaMarketing: body.cliente?.aceptaMarketing ?? false,
    });

    const appointment = await createAppointment(prisma, tenant.id, {
      barberId: body.barberId,
      serviceId: body.serviceId,
      customerId: customer.id,
      startUtc: new Date(body.startUtc),
      origen: "WEB",
      holdToken: body.holdToken,
    });

    logEvent("reservas.confirmada", { tenantId: tenant.id, origen: "WEB" });
    return Response.json({
      id: appointment.id,
      inicio: appointment.inicio.toISOString(),
      fin: appointment.fin.toISOString(),
      barberId: appointment.barberId,
      serviceId: appointment.serviceId,
    });
  } catch (e) {
    const mensaje = e instanceof Error ? e.message : "No se pudo confirmar la cita.";
    // Hora tomada entre el apartado y la confirmación, o faltan datos del cliente nuevo.
    return Response.json({ error: mensaje }, { status: 409 });
  }
}
