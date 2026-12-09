// Capa de datos del panel de agenda (E2.1): listar la agenda (día/semana/lista) con filtros,
// cambiar el estado de una cita, crear cita manual / walk-in, bloquear horas y cerrar el servicio.
// Reusa el motor de disponibilidad de ./agenda (no duplica la lógica de solapes).
import { createAppointment } from "./agenda";
import { findOrCreateCustomer, type NewCustomerInput } from "./customers";
import { parseLoyaltyConfig, syncLoyaltyAtClosure } from "./loyalty";
import {
  type AppointmentOrigin,
  type AppointmentStatus,
  type FreeReason,
  type PaymentMethod,
  type PrismaClient,
} from "../generated/client/index.js";
import { withTenant } from "./tenant";

// ---------------------------------------------------------------------------
// Barberos (para los filtros de la agenda)
// ---------------------------------------------------------------------------

export interface AgendaBarber {
  id: string;
  nombre: string;
  foto: string | null;
}

/** Barberos activos del tenant, ordenados por nombre, para el filtro de la agenda. */
export function listAgendaBarbers(base: PrismaClient, tenantId: string): Promise<AgendaBarber[]> {
  return withTenant(base, tenantId, (tx) =>
    tx.barber.findMany({
      where: { activo: true },
      select: { id: true, nombre: true, foto: true },
      orderBy: { nombre: "asc" },
    }),
  );
}

// ---------------------------------------------------------------------------
// Listado de la agenda (día / semana / lista) con filtros
// ---------------------------------------------------------------------------

export interface AgendaQuery {
  /** Rango [desde, hasta) en UTC. */
  fromUtc: Date;
  toUtc: Date;
  barberId?: string;
  estados?: AppointmentStatus[];
  serviceId?: string;
  origen?: AppointmentOrigin;
}

export interface AgendaRow {
  id: string;
  inicio: Date;
  fin: Date;
  estado: AppointmentStatus;
  origen: AppointmentOrigin;
  barberId: string;
  barberNombre: string;
  clienteNombre: string;
  clienteCelular: string;
  servicioNombre: string;
  servicioDuracionMin: number;
  /** Precio de lista del servicio, en pesos (número para serializar al cliente). */
  servicioPrecio: number;
  /** Si ya tiene cierre de servicio. */
  cerrada: boolean;
}

/** Citas del rango con los filtros dados, ordenadas por hora de inicio. */
export function getAgendaAppointments(
  base: PrismaClient,
  tenantId: string,
  query: AgendaQuery,
): Promise<AgendaRow[]> {
  return withTenant(base, tenantId, async (tx) => {
    const rows = await tx.appointment.findMany({
      where: {
        inicio: { gte: query.fromUtc, lt: query.toUtc },
        ...(query.barberId ? { barberId: query.barberId } : {}),
        ...(query.serviceId ? { serviceId: query.serviceId } : {}),
        ...(query.origen ? { origen: query.origen } : {}),
        ...(query.estados && query.estados.length ? { estado: { in: query.estados } } : {}),
      },
      select: {
        id: true,
        inicio: true,
        fin: true,
        estado: true,
        origen: true,
        barberId: true,
        barber: { select: { nombre: true } },
        customer: { select: { nombre: true, apellido: true, celular: true } },
        service: { select: { nombre: true, duracionMin: true, precio: true } },
        closure: { select: { id: true } },
      },
      orderBy: { inicio: "asc" },
    });

    return rows.map((r) => ({
      id: r.id,
      inicio: r.inicio,
      fin: r.fin,
      estado: r.estado,
      origen: r.origen,
      barberId: r.barberId,
      barberNombre: r.barber.nombre,
      clienteNombre: `${r.customer.nombre} ${r.customer.apellido}`.trim(),
      clienteCelular: r.customer.celular,
      servicioNombre: r.service.nombre,
      servicioDuracionMin: r.service.duracionMin,
      servicioPrecio: Number(r.service.precio),
      cerrada: r.closure !== null,
    }));
  });
}

// ---------------------------------------------------------------------------
// Bloqueos y excepciones del día (para pintarlos en la agenda)
// ---------------------------------------------------------------------------

export interface AgendaException {
  id: string;
  barberId: string;
  tipo: "LIBRE" | "HORARIO_ESPECIAL" | "BLOQUEO";
  horaInicio: number | null;
  horaFin: number | null;
}

/** Excepciones de horario (libres, bloqueos) de una fecha local, para mostrarlas en la agenda. */
export function getAgendaExceptions(
  base: PrismaClient,
  tenantId: string,
  params: { dateKey: string; barberId?: string },
): Promise<AgendaException[]> {
  return withTenant(base, tenantId, (tx) =>
    tx.scheduleException.findMany({
      where: {
        fecha: new Date(`${params.dateKey}T00:00:00.000Z`),
        ...(params.barberId ? { barberId: params.barberId } : {}),
      },
      select: { id: true, barberId: true, tipo: true, horaInicio: true, horaFin: true },
      orderBy: { horaInicio: "asc" },
    }),
  );
}

// ---------------------------------------------------------------------------
// Cambiar el estado de una cita
// ---------------------------------------------------------------------------

/** Transiciones de estado permitidas (desde → destinos válidos). */
const STATUS_TRANSITIONS: Record<AppointmentStatus, AppointmentStatus[]> = {
  PENDIENTE: ["CONFIRMADA", "ATENDIDA", "NO_LLEGO", "CANCELADA"],
  CONFIRMADA: ["ATENDIDA", "NO_LLEGO", "CANCELADA"],
  ATENDIDA: [],
  NO_LLEGO: [],
  CANCELADA: [],
};

export class AgendaError extends Error {}

/**
 * Cambia el estado de una cita validando la transición. Al marcar NO_LLEGO incrementa las
 * inasistencias del cliente. Lanza {@link AgendaError} si la cita no existe o la transición
 * no está permitida.
 */
export function setAppointmentStatus(
  base: PrismaClient,
  tenantId: string,
  input: { appointmentId: string; estado: AppointmentStatus; barberId?: string },
) {
  return withTenant(base, tenantId, async (tx) => {
    const appt = await tx.appointment.findFirst({
      where: {
        id: input.appointmentId,
        ...(input.barberId ? { barberId: input.barberId } : {}),
      },
      select: { id: true, estado: true, customerId: true },
    });
    if (!appt) {
      throw new AgendaError("La cita no existe o no tienes acceso a ella.");
    }
    if (appt.estado === input.estado) {
      return appt;
    }
    if (!STATUS_TRANSITIONS[appt.estado].includes(input.estado)) {
      throw new AgendaError(
        `No se puede pasar de ${appt.estado} a ${input.estado}.`,
      );
    }
    const updated = await tx.appointment.update({
      where: { id: appt.id },
      data: { estado: input.estado },
      select: { id: true, estado: true, customerId: true },
    });
    if (input.estado === "NO_LLEGO") {
      await tx.customer.update({
        where: { id: appt.customerId },
        data: { inasistencias: { increment: 1 } },
      });
    }
    return updated;
  });
}

// ---------------------------------------------------------------------------
// Crear cita manual / walk-in desde el panel
// ---------------------------------------------------------------------------

export interface StaffAppointmentInput {
  barberId: string;
  serviceId: string;
  startUtc: Date;
  /** ASESOR para cita manual; SIN_CITA para walk-in. */
  origen: Extract<AppointmentOrigin, "ASESOR" | "SIN_CITA">;
  /** Cliente ya identificado, o datos para crearlo. Uno de los dos es obligatorio. */
  customerId?: string;
  nuevoCliente?: NewCustomerInput;
}

/**
 * Crea una cita desde el panel (manual o walk-in). Identifica o crea al cliente, reusa el motor
 * de disponibilidad (re-valida solapes) y deja la cita CONFIRMADA (la agendó el personal).
 *
 * No se envuelve en `withTenant`: `findOrCreateCustomer`, `createAppointment` y
 * `setAppointmentStatus` ya abren su propia transacción de tenant (anidar rompería el `SET LOCAL
 * ROLE`). La identificación del cliente y la cita quedan en transacciones separadas, lo cual es
 * seguro: si la cita falla, a lo sumo queda el cliente creado (sin cita).
 */
export async function createStaffAppointment(
  base: PrismaClient,
  tenantId: string,
  input: StaffAppointmentInput,
) {
  let customerId = input.customerId;
  if (!customerId) {
    if (!input.nuevoCliente) {
      throw new AgendaError("Falta el cliente.");
    }
    const customer = await findOrCreateCustomer(base, tenantId, input.nuevoCliente);
    customerId = customer.id;
  }
  const appt = await createAppointment(base, tenantId, {
    barberId: input.barberId,
    serviceId: input.serviceId,
    customerId,
    startUtc: input.startUtc,
    origen: input.origen,
  });
  return setAppointmentStatus(base, tenantId, {
    appointmentId: appt.id,
    estado: "CONFIRMADA",
  });
}

// ---------------------------------------------------------------------------
// Bloqueos de horas y días libres
// ---------------------------------------------------------------------------

/** Bloquea una franja del día de un barbero (almuerzo, descanso). Minutos locales [inicio, fin). */
export function createScheduleBlock(
  base: PrismaClient,
  tenantId: string,
  params: { barberId: string; dateKey: string; horaInicio: number; horaFin: number },
) {
  if (params.horaFin <= params.horaInicio) {
    throw new AgendaError("La hora de fin debe ser posterior a la de inicio.");
  }
  return withTenant(base, tenantId, (tx) =>
    tx.scheduleException.create({
      data: {
        tenantId,
        barberId: params.barberId,
        fecha: new Date(`${params.dateKey}T00:00:00.000Z`),
        tipo: "BLOQUEO",
        horaInicio: params.horaInicio,
        horaFin: params.horaFin,
      },
      select: { id: true },
    }),
  );
}

/** Marca un día completo como libre (vacaciones, festivo) para un barbero. */
export function createDayOff(
  base: PrismaClient,
  tenantId: string,
  params: { barberId: string; dateKey: string },
) {
  return withTenant(base, tenantId, (tx) =>
    tx.scheduleException.create({
      data: {
        tenantId,
        barberId: params.barberId,
        fecha: new Date(`${params.dateKey}T00:00:00.000Z`),
        tipo: "LIBRE",
      },
      select: { id: true },
    }),
  );
}

/** Elimina una excepción de horario (desbloquear / reactivar un día). */
export function deleteScheduleException(
  base: PrismaClient,
  tenantId: string,
  params: { id: string },
) {
  return withTenant(base, tenantId, async (tx) => {
    const { count } = await tx.scheduleException.deleteMany({ where: { id: params.id } });
    if (count === 0) {
      throw new AgendaError("La excepción no existe o no tienes acceso a ella.");
    }
    return { id: params.id };
  });
}

// ---------------------------------------------------------------------------
// Cierre de servicio
// ---------------------------------------------------------------------------

export interface CloseServiceInput {
  appointmentId: string;
  asistio: boolean;
  /** Valor realmente cobrado (pesos). 0 si fue gratis. */
  valorCobrado: number;
  medioPago?: PaymentMethod;
  propina?: number;
  /** Si el servicio fue gratis, su motivo (cumpleaños / fidelización). */
  motivoGratis?: FreeReason;
  barberId?: string;
}

export interface CloseServiceResult {
  id: string;
  comisionPct: number;
  gananciaBarbero: number;
  gananciaBarberia: number;
}

/**
 * Cierra el servicio de una cita: calcula la comisión (override por barbero-servicio o la del
 * barbero), crea/actualiza el {@link ServiceClosure} y deja la cita ATENDIDA (o NO_LLEGO si no
 * asistió, incrementando inasistencias). Comisión sobre el valor cobrado, redondeada a pesos.
 *
 * Nota: la aplicación automática de corte gratis por fidelización/cumpleaños se engancha con el
 * módulo de fidelización (§6.4), que llega en una etapa posterior; aquí ya se puede registrar un
 * cierre con valor 0 y su motivo.
 */
export function closeService(
  base: PrismaClient,
  tenantId: string,
  input: CloseServiceInput,
): Promise<CloseServiceResult> {
  return withTenant(base, tenantId, async (tx) => {
    const appt = await tx.appointment.findFirst({
      where: {
        id: input.appointmentId,
        ...(input.barberId ? { barberId: input.barberId } : {}),
      },
      select: {
        id: true,
        customerId: true,
        barberId: true,
        serviceId: true,
        service: { select: { precio: true } },
        barber: { select: { comisionPct: true } },
      },
    });
    if (!appt) {
      throw new AgendaError("La cita no existe o no tienes acceso a ella.");
    }

    // Comisión: override por barbero-servicio si existe; si no, la del barbero.
    const override = await tx.barberService.findFirst({
      where: { barberId: appt.barberId, serviceId: appt.serviceId },
      select: { comisionPct: true },
    });
    const comisionPct = Number(override?.comisionPct ?? appt.barber.comisionPct);
    const precioLista = Number(appt.service.precio);
    const valorCobrado = input.asistio ? Math.max(0, Math.round(input.valorCobrado)) : 0;
    const propina = Math.max(0, Math.round(input.propina ?? 0));
    const gananciaBarbero = Math.round((valorCobrado * comisionPct) / 100);
    const gananciaBarberia = valorCobrado - gananciaBarbero;

    const closure = await tx.serviceClosure.upsert({
      where: { appointmentId: appt.id },
      create: {
        tenantId,
        appointmentId: appt.id,
        asistio: input.asistio,
        valorCobrado,
        precioLista,
        medioPago: input.asistio ? (input.medioPago ?? null) : null,
        propina,
        comisionPct,
        gananciaBarbero,
        gananciaBarberia,
        motivoGratis: input.motivoGratis ?? null,
      },
      update: {
        asistio: input.asistio,
        valorCobrado,
        precioLista,
        medioPago: input.asistio ? (input.medioPago ?? null) : null,
        propina,
        comisionPct,
        gananciaBarbero,
        gananciaBarberia,
        motivoGratis: input.motivoGratis ?? null,
      },
      select: { id: true },
    });

    // Estado de la cita según asistencia.
    const nuevoEstado: AppointmentStatus = input.asistio ? "ATENDIDA" : "NO_LLEGO";
    await tx.appointment.update({ where: { id: appt.id }, data: { estado: nuevoEstado } });
    if (!input.asistio) {
      await tx.customer.update({
        where: { id: appt.customerId },
        data: { inasistencias: { increment: 1 } },
      });
    }

    // Fidelización (§6.4): otorga el corte gratis ganado por visitas y registra el uso del
    // beneficio cuando el cierre fue gratis por fidelización.
    const tenant = await tx.tenant.findUnique({
      where: { id: tenantId },
      select: { configuracion: true },
    });
    await syncLoyaltyAtClosure(
      tx,
      tenantId,
      {
        customerId: appt.customerId,
        appointmentId: appt.id,
        asistio: input.asistio,
        usaFidelizacion: input.asistio && input.motivoGratis === "FIDELIZACION",
      },
      parseLoyaltyConfig(tenant?.configuracion),
    );

    return { id: closure.id, comisionPct, gananciaBarbero, gananciaBarberia };
  });
}
