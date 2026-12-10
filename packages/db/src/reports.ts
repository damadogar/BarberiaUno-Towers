// Reportes (§6.5) y ranking mensual (§6.3). Agrega sobre ServiceClosure/Appointment/Rating en un
// rango de fechas (en la zona del negocio). A escala de demo se agrega en memoria; el tablero de
// estadísticas (§6.7) usará `daily_stats` precalculado. La exportación a PDF/Excel se conecta con
// `packages/integrations` en su etapa.
import { utcFromLocal } from "@barberia/core";

import type { PaymentMethod, AppointmentOrigin, PrismaClient } from "../generated/client/index.js";
import { withTenant } from "./tenant";

export class ReportError extends Error {}

export interface ReportParams {
  /** Fecha inicial inclusive (YYYY-MM-DD, zona del negocio). */
  desdeKey: string;
  /** Fecha final inclusive (YYYY-MM-DD, zona del negocio). */
  hastaKey: string;
  timeZone: string;
  /** Restringe todo a un barbero (vista por barbero o rol BARBERO). */
  barberId?: string;
}

export interface IngresosReport {
  total: number;
  propinas: number;
  gratisValorLista: number;
  porMedio: { medio: PaymentMethod | "SIN_DATO"; total: number; cantidad: number }[];
  porServicio: { servicio: string; total: number; cantidad: number }[];
}

export interface ComisionRow {
  barberId: string;
  barbero: string;
  servicios: number;
  valorCobrado: number;
  gananciaBarbero: number;
  gananciaBarberia: number;
}

export interface ProduccionRow {
  barberId: string;
  barbero: string;
  servicios: number;
}

export interface ClientesReport {
  nuevos: number;
  recurrentes: number;
  inasistencias: number;
  porOrigen: { origen: AppointmentOrigin; cantidad: number }[];
}

export interface CalidadRow {
  barberId: string;
  barbero: string;
  resenas: number;
  promedio: number;
  barberoCat: number;
  servicioCat: number;
  herramientasCat: number;
  higieneCat: number;
}

export interface RankingRow {
  barberId: string;
  barbero: string;
  servicios: number;
  calificacion: number | null;
  inasistenciasClientes: number;
}

export interface BusinessReports {
  rango: { desdeKey: string; hastaKey: string };
  ingresos: IngresosReport;
  comisiones: { filas: ComisionRow[]; totalBarbero: number; totalBarberia: number; totalCobrado: number };
  produccion: { filas: ProduccionRow[]; total: number };
  clientes: ClientesReport;
  calidad: { filas: CalidadRow[]; totalResenas: number };
  ranking: RankingRow[];
}

function avg(sum: number, n: number): number {
  return n > 0 ? Math.round((sum / n) * 100) / 100 : 0;
}

export function getBusinessReports(
  base: PrismaClient,
  tenantId: string,
  params: ReportParams,
): Promise<BusinessReports> {
  if (params.desdeKey > params.hastaKey) {
    throw new ReportError("El rango de fechas es inválido: 'desde' es posterior a 'hasta'.");
  }
  const start = utcFromLocal(params.desdeKey, 0, params.timeZone);
  const end = utcFromLocal(params.hastaKey, 24 * 60, params.timeZone); // fin exclusivo del último día
  const barberWhere = params.barberId ? { barberId: params.barberId } : {};

  return withTenant(base, tenantId, async (tx) => {
    const [closures, noShow, origenGroups, windowCustomers, beforeCustomers, ratings] =
      await Promise.all([
        tx.serviceClosure.findMany({
          where: { asistio: true, appointment: { inicio: { gte: start, lt: end }, ...barberWhere } },
          select: {
            valorCobrado: true,
            precioLista: true,
            propina: true,
            medioPago: true,
            gananciaBarbero: true,
            gananciaBarberia: true,
            motivoGratis: true,
            appointment: {
              select: {
                barberId: true,
                barber: { select: { nombre: true } },
                service: { select: { nombre: true } },
              },
            },
          },
        }),
        tx.appointment.count({
          where: { estado: "NO_LLEGO", inicio: { gte: start, lt: end }, ...barberWhere },
        }),
        tx.appointment.groupBy({
          by: ["origen"],
          where: { inicio: { gte: start, lt: end }, ...barberWhere },
          _count: { origen: true },
        }),
        tx.appointment.findMany({
          where: { estado: "ATENDIDA", inicio: { gte: start, lt: end }, ...barberWhere },
          select: { customerId: true },
          distinct: ["customerId"],
        }),
        tx.appointment.findMany({
          where: { estado: "ATENDIDA", inicio: { lt: start }, ...barberWhere },
          select: { customerId: true },
          distinct: ["customerId"],
        }),
        tx.rating.findMany({
          where: { appointment: { inicio: { gte: start, lt: end }, ...barberWhere } },
          select: {
            barbero: true,
            servicio: true,
            herramientas: true,
            higiene: true,
            appointment: { select: { barberId: true, barber: { select: { nombre: true } } } },
          },
        }),
      ]);

    // --- Ingresos ---
    let total = 0;
    let propinas = 0;
    let gratisValorLista = 0;
    const porMedio = new Map<string, { total: number; cantidad: number }>();
    const porServicio = new Map<string, { total: number; cantidad: number }>();
    // --- Comisiones / Producción (por barbero) ---
    const porBarbero = new Map<
      string,
      { barbero: string; servicios: number; valorCobrado: number; gBarbero: number; gBarberia: number }
    >();

    for (const c of closures) {
      const v = Number(c.valorCobrado);
      total += v;
      propinas += Number(c.propina);
      if (c.motivoGratis) gratisValorLista += Number(c.precioLista);

      const medio = c.medioPago ?? "SIN_DATO";
      const m = porMedio.get(medio) ?? { total: 0, cantidad: 0 };
      m.total += v;
      m.cantidad += 1;
      porMedio.set(medio, m);

      const sName = c.appointment.service.nombre;
      const s = porServicio.get(sName) ?? { total: 0, cantidad: 0 };
      s.total += v;
      s.cantidad += 1;
      porServicio.set(sName, s);

      const bId = c.appointment.barberId;
      const b = porBarbero.get(bId) ?? {
        barbero: c.appointment.barber.nombre,
        servicios: 0,
        valorCobrado: 0,
        gBarbero: 0,
        gBarberia: 0,
      };
      b.servicios += 1;
      b.valorCobrado += v;
      b.gBarbero += Number(c.gananciaBarbero);
      b.gBarberia += Number(c.gananciaBarberia);
      porBarbero.set(bId, b);
    }

    const comisionFilas: ComisionRow[] = [...porBarbero.entries()]
      .map(([barberId, b]) => ({
        barberId,
        barbero: b.barbero,
        servicios: b.servicios,
        valorCobrado: b.valorCobrado,
        gananciaBarbero: b.gBarbero,
        gananciaBarberia: b.gBarberia,
      }))
      .sort((a, b) => b.valorCobrado - a.valorCobrado);

    const produccionFilas: ProduccionRow[] = [...porBarbero.entries()]
      .map(([barberId, b]) => ({ barberId, barbero: b.barbero, servicios: b.servicios }))
      .sort((a, b) => b.servicios - a.servicios);

    // --- Clientes ---
    const beforeSet = new Set(beforeCustomers.map((r) => r.customerId));
    let nuevos = 0;
    let recurrentes = 0;
    for (const r of windowCustomers) {
      if (beforeSet.has(r.customerId)) recurrentes += 1;
      else nuevos += 1;
    }

    // --- Calidad (por barbero) ---
    const porBarberoCal = new Map<
      string,
      { barbero: string; n: number; b: number; s: number; h: number; hi: number }
    >();
    for (const r of ratings) {
      const bId = r.appointment.barberId;
      const acc = porBarberoCal.get(bId) ?? {
        barbero: r.appointment.barber.nombre,
        n: 0,
        b: 0,
        s: 0,
        h: 0,
        hi: 0,
      };
      acc.n += 1;
      acc.b += r.barbero;
      acc.s += r.servicio;
      acc.h += r.herramientas;
      acc.hi += r.higiene;
      porBarberoCal.set(bId, acc);
    }
    const calidadFilas: CalidadRow[] = [...porBarberoCal.entries()]
      .map(([barberId, a]) => ({
        barberId,
        barbero: a.barbero,
        resenas: a.n,
        promedio: avg(a.b + a.s + a.h + a.hi, a.n * 4),
        barberoCat: avg(a.b, a.n),
        servicioCat: avg(a.s, a.n),
        herramientasCat: avg(a.h, a.n),
        higieneCat: avg(a.hi, a.n),
      }))
      .sort((a, b) => b.promedio - a.promedio);

    // --- No-show por barbero (para ranking) ---
    const noShowByBarber = await tx.appointment.groupBy({
      by: ["barberId"],
      where: { estado: "NO_LLEGO", inicio: { gte: start, lt: end }, ...barberWhere },
      _count: { barberId: true },
    });
    const noShowMap = new Map(noShowByBarber.map((r) => [r.barberId, r._count.barberId]));
    const calMap = new Map(calidadFilas.map((r) => [r.barberId, r.promedio]));

    // --- Ranking (§6.3): servicios desc, calificación desc, menos inasistencias ---
    const ranking: RankingRow[] = produccionFilas
      .map((p) => ({
        barberId: p.barberId,
        barbero: p.barbero,
        servicios: p.servicios,
        calificacion: calMap.get(p.barberId) ?? null,
        inasistenciasClientes: noShowMap.get(p.barberId) ?? 0,
      }))
      .sort(
        (a, b) =>
          b.servicios - a.servicios ||
          (b.calificacion ?? 0) - (a.calificacion ?? 0) ||
          a.inasistenciasClientes - b.inasistenciasClientes,
      );

    return {
      rango: { desdeKey: params.desdeKey, hastaKey: params.hastaKey },
      ingresos: {
        total,
        propinas,
        gratisValorLista,
        porMedio: [...porMedio.entries()]
          .map(([medio, v]) => ({ medio: medio as PaymentMethod | "SIN_DATO", ...v }))
          .sort((a, b) => b.total - a.total),
        porServicio: [...porServicio.entries()]
          .map(([servicio, v]) => ({ servicio, ...v }))
          .sort((a, b) => b.total - a.total),
      },
      comisiones: {
        filas: comisionFilas,
        totalBarbero: comisionFilas.reduce((s, r) => s + r.gananciaBarbero, 0),
        totalBarberia: comisionFilas.reduce((s, r) => s + r.gananciaBarberia, 0),
        totalCobrado: total,
      },
      produccion: { filas: produccionFilas, total: produccionFilas.reduce((s, r) => s + r.servicios, 0) },
      clientes: {
        nuevos,
        recurrentes,
        inasistencias: noShow,
        porOrigen: origenGroups
          .map((g) => ({ origen: g.origen, cantidad: g._count.origen }))
          .sort((a, b) => b.cantidad - a.cantidad),
      },
      calidad: { filas: calidadFilas, totalResenas: ratings.length },
      ranking,
    };
  });
}
