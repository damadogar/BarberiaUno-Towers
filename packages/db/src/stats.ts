// Estadísticas (§6.7): tablero interactivo. Agrega sobre ServiceClosure/Appointment/Rating en un
// rango (zona del negocio) y, si se pide, compara contra el periodo inmediatamente anterior de igual
// longitud. A escala de demo se calcula en vivo; la tabla `daily_stats` (que el §6.7 encuadra como
// "Rendimiento") es una optimización posterior y no cambia el comportamiento, solo la velocidad.
import { localFromUtc, utcFromLocal } from "@barberia/core";

import type { AppointmentOrigin, PrismaClient } from "../generated/client/index.js";
import { withTenant, type TenantTransactionClient } from "./tenant";

export class StatsError extends Error {}

export interface DashboardParams {
  desdeKey: string;
  hastaKey: string;
  timeZone: string;
  barberId?: string;
  /** Comparar contra el periodo anterior de igual longitud. */
  compare?: boolean;
}

export interface Indicator {
  valor: number;
  anterior: number | null;
  /** Variación porcentual vs. el periodo anterior (null si no aplica). */
  deltaPct: number | null;
}

export interface SeriePunto {
  fecha: string; // YYYY-MM-DD
  valor: number;
}

export interface BarraFila {
  etiqueta: string;
  valor: number;
}

export interface BarberoDetalle {
  barbero: string;
  servicios: number;
  inasistencias: number;
  calificacion: number | null;
  ingresos: number;
  comision: number;
}

export interface Dashboard {
  rango: { desdeKey: string; hastaKey: string; compara: boolean };
  indicadores: {
    servicios: Indicator;
    ingresos: Indicator;
    ticketPromedio: Indicator;
    clientesNuevos: Indicator;
    clientesRecurrentes: Indicator;
    tasaInasistencia: Indicator; // en porcentaje (0..100)
    calificacion: Indicator;
  };
  series: {
    serviciosPorDia: SeriePunto[];
    ingresosPorDia: SeriePunto[];
  };
  barras: {
    porBarbero: BarraFila[];
    porServicio: BarraFila[];
    porOrigen: BarraFila[];
  };
  tablas: {
    porBarbero: BarberoDetalle[];
    porServicio: { servicio: string; cantidad: number; ingresos: number }[];
    topClientes: { cliente: string; visitas: number }[];
  };
}

const ORIGEN_ORDER: AppointmentOrigin[] = ["WHATSAPP", "WEB", "ASESOR", "SIN_CITA"];
const ORIGEN_LABEL: Record<AppointmentOrigin, string> = {
  WHATSAPP: "WhatsApp",
  WEB: "Web",
  ASESOR: "Asesor",
  SIN_CITA: "Sin cita",
};

function deltaPct(valor: number, anterior: number | null): number | null {
  if (anterior == null || anterior === 0) return null;
  return Math.round(((valor - anterior) / anterior) * 1000) / 10;
}

function ind(valor: number, anterior: number | null): Indicator {
  return { valor, anterior, deltaPct: deltaPct(valor, anterior) };
}

/** Lista de días calendario (YYYY-MM-DD) entre desde y hasta, ambos inclusive. */
function dayKeys(desdeKey: string, hastaKey: string): string[] {
  const out: string[] = [];
  let cur = new Date(`${desdeKey}T00:00:00.000Z`);
  const end = new Date(`${hastaKey}T00:00:00.000Z`);
  let guard = 0;
  while (cur <= end && guard < 800) {
    out.push(cur.toISOString().slice(0, 10));
    cur = new Date(cur.getTime() + 86_400_000);
    guard++;
  }
  return out;
}

interface Collected {
  servicios: number;
  ingresos: number;
  nuevos: number;
  recurrentes: number;
  noShow: number;
  conCita: number; // atendidas + no llegó (citas con desenlace)
  califSum: number;
  califN: number;
  porDia: Map<string, { servicios: number; ingresos: number }>;
  porBarbero: Map<string, { nombre: string; servicios: number; ingresos: number; comision: number; noShow: number; califSum: number; califN: number }>;
  porServicio: Map<string, { cantidad: number; ingresos: number }>;
  porOrigen: Map<string, number>;
  porCliente: Map<string, { nombre: string; visitas: number }>;
}

async function collect(
  tx: TenantTransactionClient,
  start: Date,
  end: Date,
  tz: string,
  barberWhere: { barberId?: string },
): Promise<Collected> {
  const [closures, noShow, origenGroups, winCustomers, beforeCustomers, ratings] = await Promise.all([
    tx.serviceClosure.findMany({
      where: { asistio: true, appointment: { inicio: { gte: start, lt: end }, ...barberWhere } },
      select: {
        valorCobrado: true,
        gananciaBarbero: true,
        appointment: {
          select: {
            inicio: true,
            barberId: true,
            barber: { select: { nombre: true } },
            service: { select: { nombre: true } },
            customerId: true,
            customer: { select: { nombre: true, apellido: true } },
          },
        },
      },
    }),
    tx.appointment.count({ where: { estado: "NO_LLEGO", inicio: { gte: start, lt: end }, ...barberWhere } }),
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
        appointment: { select: { barberId: true } },
      },
    }),
  ]);

  const c: Collected = {
    servicios: 0,
    ingresos: 0,
    nuevos: 0,
    recurrentes: 0,
    noShow,
    conCita: 0,
    califSum: 0,
    califN: 0,
    porDia: new Map(),
    porBarbero: new Map(),
    porServicio: new Map(),
    porOrigen: new Map(),
    porCliente: new Map(),
  };

  for (const cl of closures) {
    const v = Number(cl.valorCobrado);
    c.servicios += 1;
    c.ingresos += v;

    const dia = localFromUtc(cl.appointment.inicio, tz).dateKey;
    const d = c.porDia.get(dia) ?? { servicios: 0, ingresos: 0 };
    d.servicios += 1;
    d.ingresos += v;
    c.porDia.set(dia, d);

    const bId = cl.appointment.barberId;
    const b = c.porBarbero.get(bId) ?? {
      nombre: cl.appointment.barber.nombre,
      servicios: 0,
      ingresos: 0,
      comision: 0,
      noShow: 0,
      califSum: 0,
      califN: 0,
    };
    b.servicios += 1;
    b.ingresos += v;
    b.comision += Number(cl.gananciaBarbero);
    c.porBarbero.set(bId, b);

    const sName = cl.appointment.service.nombre;
    const s = c.porServicio.get(sName) ?? { cantidad: 0, ingresos: 0 };
    s.cantidad += 1;
    s.ingresos += v;
    c.porServicio.set(sName, s);

    const custId = cl.appointment.customerId;
    const cu = c.porCliente.get(custId) ?? {
      nombre: `${cl.appointment.customer.nombre} ${cl.appointment.customer.apellido}`.trim(),
      visitas: 0,
    };
    cu.visitas += 1;
    c.porCliente.set(custId, cu);
  }

  // Calificación por barbero y global (promedio de las 4 categorías).
  for (const r of ratings) {
    const prom = (r.barbero + r.servicio + r.herramientas + r.higiene) / 4;
    c.califSum += prom;
    c.califN += 1;
    const b = c.porBarbero.get(r.appointment.barberId);
    if (b) {
      b.califSum += prom;
      b.califN += 1;
    }
  }

  // No-show por barbero (para la tabla por barbero).
  const noShowByBarber = await tx.appointment.groupBy({
    by: ["barberId"],
    where: { estado: "NO_LLEGO", inicio: { gte: start, lt: end }, ...barberWhere },
    _count: { barberId: true },
  });
  for (const r of noShowByBarber) {
    const b = c.porBarbero.get(r.barberId);
    if (b) b.noShow = r._count.barberId;
  }

  // Origen.
  for (const g of origenGroups) c.porOrigen.set(g.origen, g._count.origen);

  // Clientes nuevos vs. recurrentes (atendidos en el periodo, con/sin atención previa).
  const beforeSet = new Set(beforeCustomers.map((r) => r.customerId));
  for (const r of winCustomers) {
    if (beforeSet.has(r.customerId)) c.recurrentes += 1;
    else c.nuevos += 1;
  }

  c.conCita = c.servicios + c.noShow;
  return c;
}

export function getDashboard(
  base: PrismaClient,
  tenantId: string,
  params: DashboardParams,
): Promise<Dashboard> {
  if (params.desdeKey > params.hastaKey) {
    throw new StatsError("El rango de fechas es inválido: 'desde' es posterior a 'hasta'.");
  }
  const tz = params.timeZone;
  const start = utcFromLocal(params.desdeKey, 0, tz);
  const end = utcFromLocal(params.hastaKey, 24 * 60, tz);
  const lenMs = end.getTime() - start.getTime();
  const prevStart = new Date(start.getTime() - lenMs);
  const barberWhere = params.barberId ? { barberId: params.barberId } : {};

  return withTenant(base, tenantId, async (tx) => {
    const cur = await collect(tx, start, end, tz, barberWhere);
    const prev = params.compare ? await collect(tx, prevStart, start, tz, barberWhere) : null;

    const ticket = cur.servicios > 0 ? Math.round(cur.ingresos / cur.servicios) : 0;
    const ticketPrev = prev && prev.servicios > 0 ? Math.round(prev.ingresos / prev.servicios) : null;
    const tasa = cur.conCita > 0 ? Math.round((cur.noShow / cur.conCita) * 1000) / 10 : 0;
    const tasaPrev = prev ? (prev.conCita > 0 ? Math.round((prev.noShow / prev.conCita) * 1000) / 10 : 0) : null;
    const calif = cur.califN > 0 ? Math.round((cur.califSum / cur.califN) * 100) / 100 : 0;
    const califPrev = prev ? (prev.califN > 0 ? Math.round((prev.califSum / prev.califN) * 100) / 100 : 0) : null;

    const dias = dayKeys(params.desdeKey, params.hastaKey);
    const serviciosPorDia: SeriePunto[] = dias.map((f) => ({ fecha: f, valor: cur.porDia.get(f)?.servicios ?? 0 }));
    const ingresosPorDia: SeriePunto[] = dias.map((f) => ({ fecha: f, valor: cur.porDia.get(f)?.ingresos ?? 0 }));

    const porBarberoArr = [...cur.porBarbero.entries()].map(([id, b]) => ({ id, ...b }));

    return {
      rango: { desdeKey: params.desdeKey, hastaKey: params.hastaKey, compara: !!prev },
      indicadores: {
        servicios: ind(cur.servicios, prev?.servicios ?? null),
        ingresos: ind(cur.ingresos, prev?.ingresos ?? null),
        ticketPromedio: ind(ticket, ticketPrev),
        clientesNuevos: ind(cur.nuevos, prev?.nuevos ?? null),
        clientesRecurrentes: ind(cur.recurrentes, prev?.recurrentes ?? null),
        tasaInasistencia: ind(tasa, tasaPrev),
        calificacion: ind(calif, califPrev),
      },
      series: { serviciosPorDia, ingresosPorDia },
      barras: {
        porBarbero: porBarberoArr
          .map((b) => ({ etiqueta: b.nombre, valor: b.servicios }))
          .sort((a, b) => b.valor - a.valor),
        porServicio: [...cur.porServicio.entries()]
          .map(([servicio, s]) => ({ etiqueta: servicio, valor: s.cantidad }))
          .sort((a, b) => b.valor - a.valor),
        porOrigen: ORIGEN_ORDER.filter((o) => cur.porOrigen.has(o)).map((o) => ({
          etiqueta: ORIGEN_LABEL[o],
          valor: cur.porOrigen.get(o) ?? 0,
        })),
      },
      tablas: {
        porBarbero: porBarberoArr
          .map((b) => ({
            barbero: b.nombre,
            servicios: b.servicios,
            inasistencias: b.noShow,
            calificacion: b.califN > 0 ? Math.round((b.califSum / b.califN) * 100) / 100 : null,
            ingresos: b.ingresos,
            comision: b.comision,
          }))
          .sort((a, b) => b.servicios - a.servicios),
        porServicio: [...cur.porServicio.entries()]
          .map(([servicio, s]) => ({ servicio, cantidad: s.cantidad, ingresos: s.ingresos }))
          .sort((a, b) => b.cantidad - a.cantidad),
        topClientes: [...cur.porCliente.values()]
          .map((cu) => ({ cliente: cu.nombre, visitas: cu.visitas }))
          .sort((a, b) => b.visitas - a.visitas)
          .slice(0, 10),
      },
    };
  });
}
