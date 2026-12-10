/**
 * Reportes programados (§6.6, adicional). Cada ADMIN elige qué reportes recibe y con qué
 * frecuencia; una tarea cron del worker los genera a la hora programada y los entrega.
 * **No llevan valores de dinero** (regla §6.6 / §11).
 *
 * Entrega: por **correo** (MailProvider; en dev, simulador). El canal WhatsApp queda en el enum
 * para el futuro, pero hoy no se envía: el modelo `User` no guarda un teléfono de destino y los
 * mensajes de utilidad de WhatsApp los cobra Meta por mensaje (por eso el módulo es "adicional").
 *
 * Idempotencia sin estado: el cron corre UNA vez al día; `shouldRunToday` decide por frecuencia
 * (diaria siempre; semanal los lunes; mensual el día 1, en la zona del tenant), de modo que cada
 * reporte sale una sola vez por periodo sin necesitar una marca de "último envío".
 */
import { FEATURES } from "@barberia/core";

import { getEnabledFeatures } from "./features";
import { getDashboard, type Dashboard } from "./stats";
import { withTenant } from "./tenant";

import type { PrismaClient } from "../generated/client/index.js";

export type ReportTipo = "SERVICIOS_TOTALES" | "SERVICIOS_POR_BARBERO" | "CRECIMIENTO_MENSUAL";
export type ReportFrecuencia = "DIARIA" | "SEMANAL" | "MENSUAL";
export type ReportCanal = "CORREO" | "WHATSAPP";

export const REPORT_TIPO_LABEL: Record<ReportTipo, string> = {
  SERVICIOS_TOTALES: "Servicios totales",
  SERVICIOS_POR_BARBERO: "Servicios por barbero",
  CRECIMIENTO_MENSUAL: "Crecimiento mensual",
};

export const REPORT_FRECUENCIA_LABEL: Record<ReportFrecuencia, string> = {
  DIARIA: "Diaria",
  SEMANAL: "Semanal",
  MENSUAL: "Mensual",
};

export class ReportScheduleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ReportScheduleError";
  }
}

export interface ReportScheduleRow {
  id: string;
  reporte: ReportTipo;
  frecuencia: ReportFrecuencia;
  canal: ReportCanal;
  activo: boolean;
}

// ---------------------------------------------------------------------------
// CRUD (por barbería + admin; cada admin gestiona los suyos)
// ---------------------------------------------------------------------------

export async function listReportSchedules(
  base: PrismaClient,
  tenantId: string,
  userId: string,
): Promise<ReportScheduleRow[]> {
  return withTenant(base, tenantId, async (tx) => {
    const rows = await tx.reportSchedule.findMany({
      where: { userId },
      orderBy: [{ reporte: "asc" }, { frecuencia: "asc" }],
      select: { id: true, reporte: true, frecuencia: true, canal: true, activo: true },
    });
    return rows as ReportScheduleRow[];
  });
}

export interface CreateReportScheduleInput {
  userId: string;
  reporte: ReportTipo;
  frecuencia: ReportFrecuencia;
  canal?: ReportCanal;
}

export async function createReportSchedule(
  base: PrismaClient,
  tenantId: string,
  input: CreateReportScheduleInput,
): Promise<void> {
  const canal: ReportCanal = input.canal ?? "CORREO";
  if (canal === "WHATSAPP") {
    throw new ReportScheduleError(
      "El envío por WhatsApp aún no está disponible; por ahora los reportes se envían por correo.",
    );
  }
  await withTenant(base, tenantId, async (tx) => {
    const existe = await tx.reportSchedule.findFirst({
      where: { userId: input.userId, reporte: input.reporte, frecuencia: input.frecuencia },
      select: { id: true },
    });
    if (existe) {
      throw new ReportScheduleError("Ya tienes ese reporte con esa frecuencia.");
    }
    await tx.reportSchedule.create({
      data: {
        tenantId,
        userId: input.userId,
        reporte: input.reporte,
        frecuencia: input.frecuencia,
        canal,
        activo: true,
      },
    });
  });
}

export async function setReportScheduleActive(
  base: PrismaClient,
  tenantId: string,
  input: { id: string; userId: string; activo: boolean },
): Promise<void> {
  await withTenant(base, tenantId, async (tx) => {
    const r = await tx.reportSchedule.updateMany({
      where: { id: input.id, userId: input.userId },
      data: { activo: input.activo },
    });
    if (r.count === 0) throw new ReportScheduleError("No se encontró el reporte programado.");
  });
}

export async function deleteReportSchedule(
  base: PrismaClient,
  tenantId: string,
  input: { id: string; userId: string },
): Promise<void> {
  await withTenant(base, tenantId, async (tx) => {
    const r = await tx.reportSchedule.deleteMany({ where: { id: input.id, userId: input.userId } });
    if (r.count === 0) throw new ReportScheduleError("No se encontró el reporte programado.");
  });
}

// ---------------------------------------------------------------------------
// Programación (puro): qué corre hoy y qué periodo cubre
// ---------------------------------------------------------------------------

function keyInTz(now: Date, tz: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(now); // YYYY-MM-DD
}
function partsOfKey(key: string): [number, number, number] {
  const p = key.split("-");
  return [Number(p[0]), Number(p[1]), Number(p[2])];
}
function addDaysKey(key: string, n: number): string {
  const [y, m, d] = partsOfKey(key);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + n);
  return dt.toISOString().slice(0, 10);
}
function weekdayOfKey(key: string): number {
  const [y, m, d] = partsOfKey(key);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=domingo … 1=lunes
}
function dayOfMonthOfKey(key: string): number {
  return partsOfKey(key)[2];
}
function monthStartKey(key: string): string {
  const [y, m] = partsOfKey(key);
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-01`;
}
function formatKeyLong(key: string): string {
  const [y, m, d] = partsOfKey(key);
  return new Intl.DateTimeFormat("es-CO", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, d)));
}
function formatMonthLong(key: string): string {
  const [y, m] = partsOfKey(key);
  return new Intl.DateTimeFormat("es-CO", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(y, m - 1, 1)),
  );
}

/** ¿Corresponde enviar hoy un reporte de esta frecuencia? (cron diario, decide por fecha/zona). */
export function shouldRunToday(frecuencia: ReportFrecuencia, now: Date, tz: string): boolean {
  const key = keyInTz(now, tz);
  if (frecuencia === "DIARIA") return true;
  if (frecuencia === "SEMANAL") return weekdayOfKey(key) === 1; // lunes: cubre la semana anterior
  return dayOfMonthOfKey(key) === 1; // MENSUAL: día 1, cubre el mes anterior
}

export interface ReportPeriod {
  desdeKey: string;
  hastaKey: string;
  label: string;
}

/** Periodo ya cerrado que cubre un reporte enviado hoy. */
export function periodForFrequency(
  frecuencia: ReportFrecuencia,
  now: Date,
  tz: string,
): ReportPeriod {
  const hoy = keyInTz(now, tz);
  if (frecuencia === "DIARIA") {
    const ayer = addDaysKey(hoy, -1);
    return { desdeKey: ayer, hastaKey: ayer, label: `ayer, ${formatKeyLong(ayer)}` };
  }
  if (frecuencia === "SEMANAL") {
    const desde = addDaysKey(hoy, -7);
    const hasta = addDaysKey(hoy, -1);
    return {
      desdeKey: desde,
      hastaKey: hasta,
      label: `la semana del ${formatKeyLong(desde)} al ${formatKeyLong(hasta)}`,
    };
  }
  const hasta = addDaysKey(monthStartKey(hoy), -1); // último día del mes anterior
  const desde = monthStartKey(hasta);
  return { desdeKey: desde, hastaKey: hasta, label: formatMonthLong(desde) };
}

// ---------------------------------------------------------------------------
// Texto del reporte (puro, sin dinero)
// ---------------------------------------------------------------------------

function fmtDelta(deltaPct: number | null): string {
  if (deltaPct === null) return "sin comparación";
  if (deltaPct === 0) return "igual que el periodo anterior";
  const flecha = deltaPct > 0 ? "▲" : "▼";
  return `${flecha} ${Math.abs(deltaPct)}% vs. el periodo anterior`;
}

export interface BuildScheduledReportInput {
  reporte: ReportTipo;
  dashboard: Dashboard;
  periodLabel: string;
  barberiaNombre: string;
}

export interface BuiltReport {
  subject: string;
  text: string;
  html: string;
}

export function buildScheduledReport(input: BuildScheduledReportInput): BuiltReport {
  const { dashboard: d, periodLabel, barberiaNombre } = input;
  const lineas: string[] = [];
  let titulo: string;

  if (input.reporte === "SERVICIOS_TOTALES") {
    titulo = "Servicios totales";
    lineas.push(`Servicios atendidos: ${d.indicadores.servicios.valor}`);
    lineas.push(fmtDelta(d.indicadores.servicios.deltaPct));
  } else if (input.reporte === "SERVICIOS_POR_BARBERO") {
    titulo = "Servicios por barbero";
    if (d.barras.porBarbero.length === 0) {
      lineas.push("Sin servicios atendidos en el periodo.");
    } else {
      for (const b of d.barras.porBarbero) {
        lineas.push(`${b.etiqueta}: ${b.valor}`);
      }
    }
  } else {
    titulo = "Crecimiento";
    lineas.push(`Servicios: ${d.indicadores.servicios.valor} (${fmtDelta(d.indicadores.servicios.deltaPct)})`);
    lineas.push(
      `Clientes nuevos: ${d.indicadores.clientesNuevos.valor} (${fmtDelta(d.indicadores.clientesNuevos.deltaPct)})`,
    );
    lineas.push(
      `Clientes recurrentes: ${d.indicadores.clientesRecurrentes.valor} (${fmtDelta(d.indicadores.clientesRecurrentes.deltaPct)})`,
    );
    lineas.push(
      `Inasistencia: ${d.indicadores.tasaInasistencia.valor}% (${fmtDelta(d.indicadores.tasaInasistencia.deltaPct)})`,
    );
    const calif = d.indicadores.calificacion.valor;
    lineas.push(
      `Calificación: ${calif > 0 ? calif.toFixed(1) : "sin reseñas"} (${fmtDelta(d.indicadores.calificacion.deltaPct)})`,
    );
  }

  const subject = `${titulo} — ${barberiaNombre} (${periodLabel})`;
  const encabezado = `Hola 👋 Este es tu reporte de ${titulo.toLowerCase()} de ${barberiaNombre} para ${periodLabel}.`;
  const text = `${encabezado}\n\n${lineas.map((l) => `• ${l}`).join("\n")}\n\n— BarberIA`;
  const html =
    `<div style="font-family:system-ui,sans-serif;color:#1c1a17;line-height:1.5">` +
    `<p>${encabezado}</p><ul>${lineas.map((l) => `<li>${l}</li>`).join("")}</ul>` +
    `<p style="color:#8f897e;font-size:12px">— BarberIA</p></div>`;

  return { subject, text, html };
}

// ---------------------------------------------------------------------------
// Generación programada (la ejecuta el worker, cliente base cruzando tenants)
// ---------------------------------------------------------------------------

export interface ScheduledReportMailer {
  send(email: { to: string; subject: string; html: string; text?: string }): Promise<unknown>;
}

export interface GenerateScheduledReportsDeps {
  base: PrismaClient;
  mail: ScheduledReportMailer;
  now?: Date;
}

export interface GenerateScheduledReportsResult {
  due: number;
  sent: number;
  skipped: number;
  failed: number;
}

export async function generateScheduledReports(
  deps: GenerateScheduledReportsDeps,
): Promise<GenerateScheduledReportsResult> {
  const now = deps.now ?? new Date();
  const schedules = await deps.base.reportSchedule.findMany({
    where: { activo: true },
    select: {
      id: true,
      tenantId: true,
      reporte: true,
      frecuencia: true,
      canal: true,
      user: { select: { email: true, role: true } },
      tenant: { select: { nombre: true, zonaHoraria: true } },
    },
  });

  const featureCache = new Map<string, boolean>();
  async function reportsOn(tenantId: string): Promise<boolean> {
    const cached = featureCache.get(tenantId);
    if (cached !== undefined) return cached;
    const feats = await getEnabledFeatures(deps.base, tenantId);
    const on = feats.has(FEATURES.SCHEDULED_REPORTS);
    featureCache.set(tenantId, on);
    return on;
  }

  const result: GenerateScheduledReportsResult = { due: 0, sent: 0, skipped: 0, failed: 0 };

  for (const s of schedules) {
    if (s.user.role !== "ADMIN") continue; // los reportes programados son solo para admins
    if (!(await reportsOn(s.tenantId))) continue;
    const tz = s.tenant.zonaHoraria;
    const frecuencia = s.frecuencia as ReportFrecuencia;
    if (!shouldRunToday(frecuencia, now, tz)) continue;

    result.due++;

    // Canal WhatsApp aún no entregable (sin teléfono de destino en User): se omite.
    if (s.canal !== "CORREO") {
      result.skipped++;
      continue;
    }

    try {
      const period = periodForFrequency(frecuencia, now, tz);
      const dashboard = await getDashboard(deps.base, s.tenantId, {
        desdeKey: period.desdeKey,
        hastaKey: period.hastaKey,
        timeZone: tz,
        compare: true,
      });
      const report = buildScheduledReport({
        reporte: s.reporte as ReportTipo,
        dashboard,
        periodLabel: period.label,
        barberiaNombre: s.tenant.nombre,
      });
      await deps.mail.send({
        to: s.user.email,
        subject: report.subject,
        html: report.html,
        text: report.text,
      });
      result.sent++;
    } catch {
      result.failed++;
    }
  }

  return result;
}
