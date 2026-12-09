// Capa de datos de BARBEROS (§6.2): alta/baja, edición, foto, comisión (con override por
// servicio), servicios que hace, horario semanal, y ficha con agregados (citas, ingresos,
// comisión ganada, calificación promedio). Todo scoped por tenant con `withTenant` (ADR-0002).
import { Prisma, type PrismaClient } from "../generated/client/index.js";
import { withTenant } from "./tenant";

export class BarberError extends Error {}

function assertPct(value: number, label = "La comisión"): void {
  if (!Number.isFinite(value) || value < 0 || value > 100) {
    throw new BarberError(`${label} debe estar entre 0 y 100.`);
  }
}

// ---------------------------------------------------------------------------
// Listado
// ---------------------------------------------------------------------------

export interface BarberListRow {
  id: string;
  nombre: string;
  foto: string | null;
  comisionPct: number;
  activo: boolean;
  turnosVariables: boolean;
  serviciosCount: number;
  tieneHorario: boolean;
}

/** Lista todos los barberos del tenant (activos primero), con conteos para la tabla. */
export function listBarbers(base: PrismaClient, tenantId: string): Promise<BarberListRow[]> {
  return withTenant(base, tenantId, async (tx) => {
    const rows = await tx.barber.findMany({
      orderBy: [{ activo: "desc" }, { nombre: "asc" }],
      include: { _count: { select: { services: true, schedules: true } } },
    });
    return rows.map((b) => ({
      id: b.id,
      nombre: b.nombre,
      foto: b.foto,
      comisionPct: Number(b.comisionPct),
      activo: b.activo,
      turnosVariables: b.turnosVariables,
      serviciosCount: b._count.services,
      tieneHorario: b._count.schedules > 0,
    }));
  });
}

// ---------------------------------------------------------------------------
// Alta / edición / baja
// ---------------------------------------------------------------------------

export interface NewBarberInput {
  nombre: string;
  comisionPct: number;
  turnosVariables?: boolean;
  foto?: string | null;
}

/** Da de alta un barbero. Devuelve su id. */
export function createBarber(
  base: PrismaClient,
  tenantId: string,
  input: NewBarberInput,
): Promise<{ id: string }> {
  const nombre = input.nombre.trim();
  if (!nombre) throw new BarberError("El nombre es obligatorio.");
  assertPct(input.comisionPct);
  return withTenant(base, tenantId, (tx) =>
    tx.barber.create({
      data: {
        tenantId,
        nombre,
        comisionPct: input.comisionPct,
        turnosVariables: input.turnosVariables ?? false,
        foto: input.foto?.trim() || null,
      },
      select: { id: true },
    }),
  );
}

export interface UpdateBarberInput {
  nombre?: string;
  comisionPct?: number;
  turnosVariables?: boolean;
  foto?: string | null;
}

/** Edita los datos básicos de un barbero. */
export function updateBarber(
  base: PrismaClient,
  tenantId: string,
  barberId: string,
  input: UpdateBarberInput,
): Promise<{ id: string }> {
  const data: Prisma.BarberUpdateManyMutationInput = {};
  if (input.nombre !== undefined) {
    const nombre = input.nombre.trim();
    if (!nombre) throw new BarberError("El nombre es obligatorio.");
    data.nombre = nombre;
  }
  if (input.comisionPct !== undefined) {
    assertPct(input.comisionPct);
    data.comisionPct = input.comisionPct;
  }
  if (input.turnosVariables !== undefined) data.turnosVariables = input.turnosVariables;
  if (input.foto !== undefined) data.foto = input.foto?.trim() || null;

  return withTenant(base, tenantId, async (tx) => {
    const { count } = await tx.barber.updateMany({ where: { id: barberId }, data });
    if (count === 0) throw new BarberError("El barbero no existe o no tienes acceso a él.");
    return { id: barberId };
  });
}

/** Activa o da de baja (desactiva) un barbero. La baja es lógica: conserva su historial. */
export function setBarberActive(
  base: PrismaClient,
  tenantId: string,
  barberId: string,
  activo: boolean,
): Promise<{ id: string }> {
  return withTenant(base, tenantId, async (tx) => {
    const { count } = await tx.barber.updateMany({ where: { id: barberId }, data: { activo } });
    if (count === 0) throw new BarberError("El barbero no existe o no tienes acceso a él.");
    return { id: barberId };
  });
}

// ---------------------------------------------------------------------------
// Ficha (detalle con servicios, horario y agregados)
// ---------------------------------------------------------------------------

export interface BarberServiceRow {
  serviceId: string;
  nombre: string;
  duracionMin: number;
  precio: number;
  ofrecido: boolean;
  /** Override de comisión para este servicio (null = usa la del barbero). */
  comisionPct: number | null;
}

export interface BarberScheduleBlock {
  diaSemana: number; // 0=domingo … 6=sábado
  horaInicio: number; // minutos desde medianoche
  horaFin: number;
}

export interface BarberStats {
  citasTotales: number;
  citasAtendidas: number;
  ingresosGenerados: number; // suma de lo cobrado en servicios atendidos
  comisionGanada: number; // suma de la ganancia del barbero
  calificacionPromedio: number | null; // promedio de la nota al barbero (1-5)
  calificaciones: number; // cuántas calificaciones
}

export interface BarberDetail {
  id: string;
  nombre: string;
  foto: string | null;
  comisionPct: number;
  activo: boolean;
  turnosVariables: boolean;
  servicios: BarberServiceRow[];
  horario: BarberScheduleBlock[];
  stats: BarberStats;
}

/** Ficha completa de un barbero: datos, catálogo de servicios (marcando los que hace), horario y agregados. */
export function getBarberDetail(
  base: PrismaClient,
  tenantId: string,
  barberId: string,
): Promise<BarberDetail> {
  return withTenant(base, tenantId, async (tx) => {
    const barber = await tx.barber.findFirst({ where: { id: barberId } });
    if (!barber) throw new BarberError("El barbero no existe o no tienes acceso a él.");

    const [catalogo, ofrecidos, horario, citasTotales, citasAtendidas, cierres, ratings] =
      await Promise.all([
        tx.service.findMany({
          where: { activo: true },
          orderBy: { nombre: "asc" },
          select: { id: true, nombre: true, duracionMin: true, precio: true },
        }),
        tx.barberService.findMany({ where: { barberId }, select: { serviceId: true, comisionPct: true } }),
        tx.barberSchedule.findMany({
          where: { barberId },
          orderBy: [{ diaSemana: "asc" }, { horaInicio: "asc" }],
          select: { diaSemana: true, horaInicio: true, horaFin: true },
        }),
        tx.appointment.count({ where: { barberId } }),
        tx.appointment.count({ where: { barberId, estado: "ATENDIDA" } }),
        tx.serviceClosure.aggregate({
          where: { asistio: true, appointment: { barberId } },
          _sum: { valorCobrado: true, gananciaBarbero: true },
        }),
        tx.rating.aggregate({
          where: { appointment: { barberId } },
          _avg: { barbero: true },
          _count: true,
        }),
      ]);

    const overrideByService = new Map(ofrecidos.map((o) => [o.serviceId, o.comisionPct]));

    const servicios: BarberServiceRow[] = catalogo.map((s) => ({
      serviceId: s.id,
      nombre: s.nombre,
      duracionMin: s.duracionMin,
      precio: Number(s.precio),
      ofrecido: overrideByService.has(s.id),
      comisionPct:
        overrideByService.get(s.id) != null ? Number(overrideByService.get(s.id)) : null,
    }));

    return {
      id: barber.id,
      nombre: barber.nombre,
      foto: barber.foto,
      comisionPct: Number(barber.comisionPct),
      activo: barber.activo,
      turnosVariables: barber.turnosVariables,
      servicios,
      horario: horario.map((h) => ({
        diaSemana: h.diaSemana,
        horaInicio: h.horaInicio,
        horaFin: h.horaFin,
      })),
      stats: {
        citasTotales,
        citasAtendidas,
        ingresosGenerados: Number(cierres._sum.valorCobrado ?? 0),
        comisionGanada: Number(cierres._sum.gananciaBarbero ?? 0),
        calificacionPromedio:
          ratings._avg.barbero != null ? Number(ratings._avg.barbero) : null,
        calificaciones: ratings._count,
      },
    };
  });
}

// ---------------------------------------------------------------------------
// Servicios que hace el barbero (con override de comisión por servicio)
// ---------------------------------------------------------------------------

export interface BarberServiceAssignment {
  serviceId: string;
  /** Override de comisión para este servicio (null = usa la del barbero). */
  comisionPct?: number | null;
}

/** Reemplaza el conjunto de servicios del barbero por exactamente los indicados. */
export function setBarberServices(
  base: PrismaClient,
  tenantId: string,
  barberId: string,
  items: BarberServiceAssignment[],
): Promise<{ count: number }> {
  for (const it of items) {
    if (it.comisionPct != null) assertPct(it.comisionPct, "El override de comisión");
  }
  // Sin duplicados de serviceId.
  const seen = new Set<string>();
  for (const it of items) {
    if (seen.has(it.serviceId)) throw new BarberError("Hay un servicio repetido.");
    seen.add(it.serviceId);
  }

  return withTenant(base, tenantId, async (tx) => {
    const barber = await tx.barber.findFirst({ where: { id: barberId }, select: { id: true } });
    if (!barber) throw new BarberError("El barbero no existe o no tienes acceso a él.");

    // Valida que los servicios pertenezcan al tenant (el cliente ya está scopeado).
    if (items.length > 0) {
      const ids = items.map((i) => i.serviceId);
      const found = await tx.service.count({ where: { id: { in: ids } } });
      if (found !== items.length) throw new BarberError("Algún servicio no existe en esta barbería.");
    }

    await tx.barberService.deleteMany({ where: { barberId } });
    if (items.length > 0) {
      await tx.barberService.createMany({
        data: items.map((it) => ({
          tenantId,
          barberId,
          serviceId: it.serviceId,
          comisionPct: it.comisionPct ?? null,
        })),
      });
    }
    return { count: items.length };
  });
}

// ---------------------------------------------------------------------------
// Horario semanal
// ---------------------------------------------------------------------------

/** Reemplaza el horario semanal del barbero por exactamente los bloques indicados. */
export function setBarberSchedule(
  base: PrismaClient,
  tenantId: string,
  barberId: string,
  blocks: BarberScheduleBlock[],
): Promise<{ count: number }> {
  for (const b of blocks) {
    if (!Number.isInteger(b.diaSemana) || b.diaSemana < 0 || b.diaSemana > 6) {
      throw new BarberError("Día de la semana inválido.");
    }
    if (
      !Number.isInteger(b.horaInicio) ||
      !Number.isInteger(b.horaFin) ||
      b.horaInicio < 0 ||
      b.horaFin > 1440 ||
      b.horaFin <= b.horaInicio
    ) {
      throw new BarberError("Rango de horas inválido.");
    }
  }
  // Sin solapes dentro del mismo día.
  const byDay = new Map<number, BarberScheduleBlock[]>();
  for (const b of blocks) {
    const list = byDay.get(b.diaSemana) ?? [];
    list.push(b);
    byDay.set(b.diaSemana, list);
  }
  for (const list of byDay.values()) {
    list.sort((a, b) => a.horaInicio - b.horaInicio);
    for (let i = 1; i < list.length; i++) {
      const prev = list[i - 1]!;
      const cur = list[i]!;
      if (cur.horaInicio < prev.horaFin) {
        throw new BarberError("Hay franjas de horario que se solapan.");
      }
    }
  }

  return withTenant(base, tenantId, async (tx) => {
    const barber = await tx.barber.findFirst({ where: { id: barberId }, select: { id: true } });
    if (!barber) throw new BarberError("El barbero no existe o no tienes acceso a él.");

    await tx.barberSchedule.deleteMany({ where: { barberId } });
    if (blocks.length > 0) {
      await tx.barberSchedule.createMany({
        data: blocks.map((b) => ({
          tenantId,
          barberId,
          diaSemana: b.diaSemana,
          horaInicio: b.horaInicio,
          horaFin: b.horaFin,
        })),
      });
    }
    return { count: blocks.length };
  });
}
