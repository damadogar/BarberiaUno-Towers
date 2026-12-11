import { randomUUID } from "node:crypto";

import {
  generateSlots,
  isSlotAvailable,
  localFromUtc,
  subtractAll,
  utcFromLocal,
  weekdayOf,
  type AvailabilityInput,
  type Interval,
} from "@barberia/core";

import type { AppointmentOrigin } from "../generated/client/index.js";
import type { PrismaClient } from "../generated/client/index.js";
import { withTenant, type TenantTransactionClient } from "./tenant";

/** Minutos que dura un apartado de hora (SlotHold) antes de liberarse. */
export const HOLD_MINUTES = 10;

export interface BookingCatalog {
  services: {
    id: string;
    nombre: string;
    duracionMin: number;
    precio: string;
    imagenUrl: string | null;
    descripcionCorta: string | null;
  }[];
  barbers: {
    id: string;
    nombre: string;
    foto: string | null;
    rolPublico: string | null;
    serviceIds: string[];
  }[];
}

/** Catálogo público para reservar: servicios activos y barberos activos con los servicios que hacen. */
export function getBookingCatalog(base: PrismaClient, tenantId: string): Promise<BookingCatalog> {
  return withTenant(base, tenantId, async (tx) => {
    const services = await tx.service.findMany({
      where: { activo: true },
      select: {
        id: true,
        nombre: true,
        duracionMin: true,
        precio: true,
        imagenUrl: true,
        descripcionCorta: true,
      },
      orderBy: { nombre: "asc" },
    });
    const barbers = await tx.barber.findMany({
      where: { activo: true },
      select: {
        id: true,
        nombre: true,
        foto: true,
        rolPublico: true,
        services: { select: { serviceId: true } },
      },
      orderBy: { nombre: "asc" },
    });
    return {
      services: services.map((s) => ({
        id: s.id,
        nombre: s.nombre,
        duracionMin: s.duracionMin,
        precio: s.precio.toString(),
        imagenUrl: s.imagenUrl,
        descripcionCorta: s.descripcionCorta,
      })),
      barbers: barbers.map((b) => ({
        id: b.id,
        nombre: b.nombre,
        foto: b.foto,
        rolPublico: b.rolPublico,
        serviceIds: b.services.map((x) => x.serviceId),
      })),
    };
  });
}

export interface SlotQuery {
  barberId: string;
  serviceId: string;
  /** Día local de la barbería, "YYYY-MM-DD". */
  dateKey: string;
}

interface AvailabilityContext {
  timeZone: string;
  availability: AvailabilityInput;
}

/**
 * Reúne, dentro de una transacción de tenant, todo lo necesario para resolver disponibilidad de un
 * barbero + servicio en un día local: configuración (paso/colchón), jornada (horario semanal
 * recortado por excepciones y bloqueos) y ocupados (citas no canceladas + apartados vigentes),
 * ya convertidos a minutos locales. Devuelve `null` si falta el tenant/barbero/servicio o están inactivos.
 */
async function loadAvailabilityContext(
  tx: TenantTransactionClient,
  tenantId: string,
  query: SlotQuery,
): Promise<AvailabilityContext | null> {
  // Secuencial a propósito: dentro de una transacción (una sola conexión) no caben consultas
  // concurrentes (pg lo marca como deprecado y puede fallar en pg@9).
  const tenant = await tx.tenant.findUnique({
    where: { id: tenantId },
    select: { zonaHoraria: true, pasoAgendaMin: true, colchonMin: true },
  });
  const barber = await tx.barber.findUnique({
    where: { id: query.barberId },
    select: { colchonMin: true, activo: true },
  });
  const service = await tx.service.findUnique({
    where: { id: query.serviceId },
    select: { duracionMin: true, activo: true },
  });
  if (!tenant || !barber || !service || !barber.activo || !service.activo) {
    return null;
  }

  const { zonaHoraria: timeZone } = tenant;
  const schedules = await tx.barberSchedule.findMany({
    where: { barberId: query.barberId, diaSemana: weekdayOf(query.dateKey) },
    select: { horaInicio: true, horaFin: true },
  });
  const exceptions = await tx.scheduleException.findMany({
    where: { barberId: query.barberId, fecha: new Date(`${query.dateKey}T00:00:00.000Z`) },
    select: { tipo: true, horaInicio: true, horaFin: true },
  });

  // Jornada del día: LIBRE la vacía; HORARIO_ESPECIAL reemplaza al semanal; BLOQUEO resta franjas.
  let working: Interval[] = [];
  if (!exceptions.some((e) => e.tipo === "LIBRE")) {
    const especiales = exceptions.filter(
      (e) => e.tipo === "HORARIO_ESPECIAL" && e.horaInicio !== null && e.horaFin !== null,
    );
    const baseBlocks: Interval[] =
      especiales.length > 0
        ? especiales.map((e) => ({ start: e.horaInicio as number, end: e.horaFin as number }))
        : schedules.map((s) => ({ start: s.horaInicio, end: s.horaFin }));
    const bloqueos: Interval[] = exceptions
      .filter((e) => e.tipo === "BLOQUEO" && e.horaInicio !== null && e.horaFin !== null)
      .map((e) => ({ start: e.horaInicio as number, end: e.horaFin as number }));
    working = subtractAll(baseBlocks, bloqueos);
  }

  const dayStartUtc = utcFromLocal(query.dateKey, 0, timeZone);
  const dayEndUtc = utcFromLocal(query.dateKey, 24 * 60, timeZone);
  const now = new Date();
  const appts = await tx.appointment.findMany({
    where: {
      barberId: query.barberId,
      estado: { not: "CANCELADA" },
      inicio: { lt: dayEndUtc },
      fin: { gt: dayStartUtc },
    },
    select: { inicio: true, fin: true },
  });
  const holds = await tx.slotHold.findMany({
    where: {
      barberId: query.barberId,
      venceEn: { gt: now },
      inicio: { lt: dayEndUtc },
      fin: { gt: dayStartUtc },
    },
    select: { inicio: true, fin: true },
  });

  const toMin = (d: Date): number => Math.round((d.getTime() - dayStartUtc.getTime()) / 60_000);
  const busy: Interval[] = [...appts, ...holds]
    .map((r) => ({ start: Math.max(0, toMin(r.inicio)), end: Math.min(24 * 60, toMin(r.fin)) }))
    .filter((i) => i.start < i.end);

  const nowLocal = localFromUtc(now, timeZone);
  return {
    timeZone,
    availability: {
      working,
      busy,
      durationMin: service.duracionMin,
      stepMin: tenant.pasoAgendaMin,
      bufferMin: barber.colchonMin ?? tenant.colchonMin,
      nowMin: nowLocal.dateKey === query.dateKey ? nowLocal.minutes : null,
    },
  };
}

/** Horas de inicio disponibles (instantes UTC) para un barbero + servicio en un día local. */
export function getAvailableSlots(
  base: PrismaClient,
  tenantId: string,
  query: SlotQuery,
): Promise<Date[]> {
  return withTenant(base, tenantId, async (tx) => {
    const ctx = await loadAvailabilityContext(tx, tenantId, query);
    if (!ctx) {
      return [];
    }
    return generateSlots(ctx.availability).map((m) => utcFromLocal(query.dateKey, m, ctx.timeZone));
  });
}

export interface HoldInput {
  barberId: string;
  serviceId: string;
  /** Instante UTC del inicio elegido. */
  startUtc: Date;
}

export interface HoldResult {
  token: string;
  venceEn: Date;
}

/** Aparta una hora por {@link HOLD_MINUTES} minutos. Devuelve `null` si ya no está disponible. */
export function holdSlot(
  base: PrismaClient,
  tenantId: string,
  input: HoldInput,
): Promise<HoldResult | null> {
  return withTenant(base, tenantId, async (tx) => {
    const tenant = await tx.tenant.findUnique({
      where: { id: tenantId },
      select: { zonaHoraria: true },
    });
    if (!tenant) {
      return null;
    }
    const { dateKey, minutes } = localFromUtc(input.startUtc, tenant.zonaHoraria);
    const ctx = await loadAvailabilityContext(tx, tenantId, { ...input, dateKey });
    if (!ctx || !isSlotAvailable(ctx.availability, minutes)) {
      return null;
    }
    const fin = new Date(input.startUtc.getTime() + ctx.availability.durationMin * 60_000);
    const token = randomUUID();
    const venceEn = new Date(Date.now() + HOLD_MINUTES * 60_000);
    await tx.slotHold.create({
      data: { tenantId, barberId: input.barberId, inicio: input.startUtc, fin, venceEn, token },
    });
    return { token, venceEn };
  });
}

export interface CreateAppointmentInput {
  barberId: string;
  serviceId: string;
  customerId: string;
  /** Instante UTC del inicio. */
  startUtc: Date;
  origen: AppointmentOrigin;
  /** Token del apartado a liberar al confirmar, si lo hubo. */
  holdToken?: string;
}

/**
 * Crea una cita re-validando disponibilidad dentro de la transacción. El solape queda además
 * impedido por el constraint de exclusión del motor (defensa en profundidad): si una cita
 * concurrente se coló, el INSERT falla y la transacción se revierte.
 */
export function createAppointment(
  base: PrismaClient,
  tenantId: string,
  input: CreateAppointmentInput,
) {
  return withTenant(base, tenantId, async (tx) => {
    const tenant = await tx.tenant.findUnique({
      where: { id: tenantId },
      select: { zonaHoraria: true },
    });
    if (!tenant) {
      throw new Error("Tenant no encontrado.");
    }
    // Libera primero el propio apartado para que no cuente como ocupado al re-validar
    // (todo en la misma transacción: si la creación falla, el apartado también se restaura).
    if (input.holdToken) {
      await tx.slotHold.deleteMany({ where: { token: input.holdToken } });
    }
    const { dateKey, minutes } = localFromUtc(input.startUtc, tenant.zonaHoraria);
    const ctx = await loadAvailabilityContext(tx, tenantId, { ...input, dateKey });
    if (!ctx) {
      throw new Error("Barbero o servicio no disponible.");
    }
    if (!isSlotAvailable(ctx.availability, minutes)) {
      throw new Error("La hora seleccionada ya no está disponible.");
    }
    const fin = new Date(input.startUtc.getTime() + ctx.availability.durationMin * 60_000);
    return tx.appointment.create({
      data: {
        tenantId,
        barberId: input.barberId,
        serviceId: input.serviceId,
        customerId: input.customerId,
        inicio: input.startUtc,
        fin,
        estado: "PENDIENTE",
        origen: input.origen,
      },
    });
  });
}

/** Libera los apartados vencidos de un tenant. Devuelve cuántos se borraron. */
export function releaseExpiredHolds(base: PrismaClient, tenantId: string): Promise<number> {
  return withTenant(base, tenantId, async (tx) => {
    const { count } = await tx.slotHold.deleteMany({ where: { venceEn: { lt: new Date() } } });
    return count;
  });
}
