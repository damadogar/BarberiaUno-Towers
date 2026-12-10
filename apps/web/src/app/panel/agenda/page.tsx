import { FEATURES, utcFromLocal } from "@barberia/core";
import {
  type AppointmentOrigin,
  type AppointmentStatus,
  getAgendaAppointments,
  getAgendaExceptions,
  getBookingCatalog,
  getEnabledFeatures,
  listAgendaBarbers,
} from "@barberia/db";

import { prisma } from "@/lib/prisma";
import { getPanelSession } from "@/lib/session";

import AgendaClient, {
  type AgendaRowSer,
  type ExceptionSer,
} from "./_components/AgendaClient";
import { addDaysKey, mondayOfKey, todayKey } from "./_components/agenda-utils";

export const dynamic = "force-dynamic";

type Vista = "dia" | "semana" | "lista";

const ESTADOS: AppointmentStatus[] = [
  "PENDIENTE",
  "CONFIRMADA",
  "ATENDIDA",
  "NO_LLEGO",
  "CANCELADA",
];
const ORIGENES: AppointmentOrigin[] = ["WHATSAPP", "WEB", "ASESOR", "SIN_CITA"];

export default async function AgendaPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getPanelSession();
  if (!session) return null; // el layout redirige

  if (!session.tenantId) {
    return (
      <p className="text-sm text-[var(--ink-2)]">
        La agenda pertenece a cada barbería. Ingresa con un usuario de una barbería.
      </p>
    );
  }
  const tenantId = session.tenantId;

  const enabled = await getEnabledFeatures(prisma, tenantId);
  if (!enabled.has(FEATURES.AGENDA)) {
    return <p className="text-sm text-[var(--ink-2)]">El módulo de Agenda no está activo en tu plan.</p>;
  }

  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { zonaHoraria: true },
  });
  const tz = tenant?.zonaHoraria ?? "America/Bogota";

  const sp = await searchParams;
  const str = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

  const vista: Vista = (["dia", "semana", "lista"] as const).includes(str(sp.vista) as Vista)
    ? (str(sp.vista) as Vista)
    : "dia";
  const dateKey = /^\d{4}-\d{2}-\d{2}$/.test(str(sp.fecha) ?? "") ? str(sp.fecha)! : todayKey(tz);

  const isBarbero = session.role === "BARBERO";

  // Barberos y servicios para filtros/formularios.
  const [allBarbers, catalog] = await Promise.all([
    listAgendaBarbers(prisma, tenantId),
    getBookingCatalog(prisma, tenantId),
  ]);
  const barbers = isBarbero
    ? allBarbers.filter((b) => b.id === session.barberId)
    : allBarbers;
  const services = catalog.services.map((s) => ({
    id: s.id,
    nombre: s.nombre,
    duracionMin: s.duracionMin,
    precio: Number(s.precio),
  }));

  // Filtro de barbero: el BARBERO queda fijado a sí mismo.
  const selectedBarberId = isBarbero
    ? (session.barberId ?? null)
    : (str(sp.barbero) ?? null);
  const estadoFilter = ESTADOS.includes(str(sp.estado) as AppointmentStatus)
    ? (str(sp.estado) as AppointmentStatus)
    : null;
  const serviceFilter = str(sp.servicio) ?? null;
  const origenFilter = ORIGENES.includes(str(sp.origen) as AppointmentOrigin)
    ? (str(sp.origen) as AppointmentOrigin)
    : null;

  // Rango UTC según la vista.
  let fromKey = dateKey;
  let toKeyExclusive = addDaysKey(dateKey, 1);
  if (vista === "semana") {
    fromKey = mondayOfKey(dateKey);
    toKeyExclusive = addDaysKey(fromKey, 7);
  } else if (vista === "lista") {
    fromKey = dateKey;
    toKeyExclusive = addDaysKey(dateKey, 30);
  }
  const fromUtc = utcFromLocal(fromKey, 0, tz);
  const toUtc = utcFromLocal(toKeyExclusive, 0, tz);

  const rows = await getAgendaAppointments(prisma, tenantId, {
    fromUtc,
    toUtc,
    barberId: selectedBarberId ?? undefined,
    estados: estadoFilter ? [estadoFilter] : undefined,
    serviceId: serviceFilter ?? undefined,
    origen: origenFilter ?? undefined,
  });

  const appointments: AgendaRowSer[] = rows.map((r) => ({
    id: r.id,
    inicioIso: r.inicio.toISOString(),
    finIso: r.fin.toISOString(),
    estado: r.estado,
    origen: r.origen,
    barberId: r.barberId,
    barberNombre: r.barberNombre,
    clienteNombre: r.clienteNombre,
    clienteCelular: r.clienteCelular,
    servicioNombre: r.servicioNombre,
    servicioDuracionMin: r.servicioDuracionMin,
    servicioPrecio: r.servicioPrecio,
    cerrada: r.cerrada,
  }));

  // Excepciones (bloqueos / libres) solo en la vista de día.
  let exceptions: ExceptionSer[] = [];
  if (vista === "dia") {
    const excs = await getAgendaExceptions(prisma, tenantId, {
      dateKey,
      barberId: selectedBarberId ?? undefined,
    });
    const nombreDe = new Map(allBarbers.map((b) => [b.id, b.nombre]));
    exceptions = excs.map((e) => ({
      id: e.id,
      barberId: e.barberId,
      barberNombre: nombreDe.get(e.barberId) ?? "Barbero",
      tipo: e.tipo,
      horaInicio: e.horaInicio,
      horaFin: e.horaFin,
    }));
  }

  return (
    <AgendaClient
      tz={tz}
      vista={vista}
      dateKey={dateKey}
      isBarbero={isBarbero}
      barbers={barbers}
      services={services}
      selectedBarberId={selectedBarberId}
      filters={{ estado: estadoFilter, serviceId: serviceFilter, origen: origenFilter }}
      appointments={appointments}
      exceptions={exceptions}
    />
  );
}
