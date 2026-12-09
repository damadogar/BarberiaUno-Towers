"use server";

import {
  type AppointmentStatus,
  type FreeReason,
  type PaymentMethod,
  closeService,
  createDayOff,
  createScheduleBlock,
  createStaffAppointment,
  deleteScheduleException,
  getAvailableSlots,
  setAppointmentStatus,
} from "@barberia/db";
import { revalidatePath } from "next/cache";

import { prisma } from "@/lib/prisma";
import { getPanelSession } from "@/lib/session";

/** Resultado uniforme de las acciones: éxito u error legible para la UI. */
export type ActionResult = { ok: true } | { ok: false; error: string };

/**
 * Contexto autorizado para operar sobre la agenda. Exige sesión con tenant. Para el BARBERO,
 * `barberScope` fuerza que solo pueda ver/gestionar su propia agenda; para el resto es null.
 */
async function requireAgendaContext(): Promise<
  { ok: true; tenantId: string; barberScope: string | null } | { ok: false; error: string }
> {
  const session = await getPanelSession();
  if (!session || !session.tenantId) {
    return { ok: false, error: "Sesión no válida." };
  }
  const barberScope = session.role === "BARBERO" ? session.barberId : null;
  if (session.role === "BARBERO" && !barberScope) {
    return { ok: false, error: "Tu usuario no está vinculado a un barbero." };
  }
  return { ok: true, tenantId: session.tenantId, barberScope };
}

function refresh() {
  revalidatePath("/panel/agenda");
}

/** Horas disponibles (ISO) de un barbero+servicio en un día, para los formularios de cita. */
export async function fetchSlotsAction(input: {
  barberId: string;
  serviceId: string;
  dateKey: string;
}): Promise<{ ok: true; slots: string[] } | { ok: false; error: string }> {
  const ctx = await requireAgendaContext();
  if (!ctx.ok) return ctx;
  if (ctx.barberScope && ctx.barberScope !== input.barberId) {
    return { ok: false, error: "Solo puedes agendar en tu propia agenda." };
  }
  const slots = await getAvailableSlots(prisma, ctx.tenantId, {
    barberId: input.barberId,
    serviceId: input.serviceId,
    dateKey: input.dateKey,
  });
  return { ok: true, slots: slots.map((d) => d.toISOString()) };
}

/** Cambia el estado de una cita. */
export async function changeStatusAction(input: {
  appointmentId: string;
  estado: AppointmentStatus;
}): Promise<ActionResult> {
  const ctx = await requireAgendaContext();
  if (!ctx.ok) return ctx;
  try {
    await setAppointmentStatus(prisma, ctx.tenantId, {
      appointmentId: input.appointmentId,
      estado: input.estado,
      ...(ctx.barberScope ? { barberId: ctx.barberScope } : {}),
    });
    refresh();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "No se pudo cambiar el estado." };
  }
}

/** Crea una cita manual (ASESOR) o walk-in (SIN_CITA) desde el panel. */
export async function createAppointmentAction(input: {
  barberId: string;
  serviceId: string;
  startUtc: string;
  origen: "ASESOR" | "SIN_CITA";
  cliente: { nombre: string; apellido: string; celular: string; aceptaDatos: boolean };
}): Promise<ActionResult> {
  const ctx = await requireAgendaContext();
  if (!ctx.ok) return ctx;
  if (ctx.barberScope && ctx.barberScope !== input.barberId) {
    return { ok: false, error: "Solo puedes agendar en tu propia agenda." };
  }
  if (!input.cliente.nombre.trim() || !input.cliente.celular.trim()) {
    return { ok: false, error: "Faltan el nombre y el celular del cliente." };
  }
  if (!input.cliente.aceptaDatos) {
    return { ok: false, error: "Debes confirmar la autorización de datos del cliente (Ley 1581)." };
  }
  try {
    await createStaffAppointment(prisma, ctx.tenantId, {
      barberId: input.barberId,
      serviceId: input.serviceId,
      startUtc: new Date(input.startUtc),
      origen: input.origen,
      nuevoCliente: {
        celular: input.cliente.celular.trim(),
        nombre: input.cliente.nombre.trim(),
        apellido: input.cliente.apellido.trim(),
        aceptaDatos: input.cliente.aceptaDatos,
      },
    });
    refresh();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "No se pudo crear la cita." };
  }
}

/** Bloquea una franja del día (almuerzo, descanso). Horas en minutos locales. */
export async function createBlockAction(input: {
  barberId: string;
  dateKey: string;
  horaInicio: number;
  horaFin: number;
}): Promise<ActionResult> {
  const ctx = await requireAgendaContext();
  if (!ctx.ok) return ctx;
  if (ctx.barberScope && ctx.barberScope !== input.barberId) {
    return { ok: false, error: "Solo puedes bloquear tu propia agenda." };
  }
  try {
    await createScheduleBlock(prisma, ctx.tenantId, input);
    refresh();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "No se pudo bloquear." };
  }
}

/** Marca un día completo como libre (vacaciones, festivo). */
export async function createDayOffAction(input: {
  barberId: string;
  dateKey: string;
}): Promise<ActionResult> {
  const ctx = await requireAgendaContext();
  if (!ctx.ok) return ctx;
  if (ctx.barberScope && ctx.barberScope !== input.barberId) {
    return { ok: false, error: "Solo puedes marcar libre tu propia agenda." };
  }
  try {
    await createDayOff(prisma, ctx.tenantId, input);
    refresh();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "No se pudo marcar el día libre." };
  }
}

/** Elimina una excepción de horario (desbloquear / reactivar). */
export async function deleteExceptionAction(input: { id: string }): Promise<ActionResult> {
  const ctx = await requireAgendaContext();
  if (!ctx.ok) return ctx;
  try {
    await deleteScheduleException(prisma, ctx.tenantId, input);
    refresh();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "No se pudo eliminar." };
  }
}

/** Cierra el servicio de una cita: asistencia, valor cobrado, medio de pago y comisión. */
export async function closeServiceAction(input: {
  appointmentId: string;
  asistio: boolean;
  valorCobrado: number;
  medioPago?: PaymentMethod;
  propina?: number;
  motivoGratis?: FreeReason;
}): Promise<ActionResult> {
  const ctx = await requireAgendaContext();
  if (!ctx.ok) return ctx;
  try {
    await closeService(prisma, ctx.tenantId, {
      appointmentId: input.appointmentId,
      asistio: input.asistio,
      valorCobrado: input.valorCobrado,
      medioPago: input.medioPago,
      propina: input.propina,
      motivoGratis: input.motivoGratis,
      ...(ctx.barberScope ? { barberId: ctx.barberScope } : {}),
    });
    refresh();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "No se pudo cerrar el servicio." };
  }
}
