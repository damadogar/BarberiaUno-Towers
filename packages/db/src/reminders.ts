/**
 * Recordatorios automáticos de cita (§6 / §8.5).
 *
 * El worker (apps/worker) ejecuta `processDueReminders` de forma periódica (cron). Busca, a través
 * de TODOS los tenants (contexto de plataforma: cliente base), las citas próximas que entran en la
 * ventana de recordatorio y aún no tienen un `Reminder` de ese tipo, y envía el mensaje por el
 * `MessagingProvider` (en desarrollo, el simulador de @barberia/integrations).
 *
 * Idempotencia: cada envío crea una fila `Reminder` con `@@unique([appointmentId, tipo])`, de modo
 * que una cita recibe como máximo un recordatorio por tipo aunque el cron se solape.
 *
 * El tipo de proveedor no se importa aquí (la capa de datos no debe depender de integrations): el
 * worker inyecta cualquier objeto que sepa `sendText({ to, body })`.
 */
import { FEATURES } from "@barberia/core";

import { getEnabledFeatures } from "./features";

import type { PrismaClient } from "../generated/client/index.js";

export type ReminderTipo = "H24" | "H2" | "MIN20";

/** Minutos antes del inicio en que se dispara cada tipo de recordatorio. */
export const REMINDER_LEAD_MINUTES: Record<ReminderTipo, number> = {
  H24: 24 * 60,
  H2: 2 * 60,
  MIN20: 20,
};

/** Tipos activos por defecto cuando la barbería no configura otra cosa. */
export const DEFAULT_REMINDER_TIPOS: readonly ReminderTipo[] = ["H24", "H2"];

function isReminderTipo(v: unknown): v is ReminderTipo {
  return v === "H24" || v === "H2" || v === "MIN20";
}

/**
 * Lee de `Tenant.configuracion.recordatorios` (un arreglo de tipos) qué recordatorios envía la
 * barbería. Si no está configurado devuelve el valor por defecto; si es un arreglo vacío, el
 * administrador los desactivó a propósito.
 */
export function enabledReminderTipos(configuracion: unknown): ReminderTipo[] {
  if (configuracion && typeof configuracion === "object") {
    const rec = (configuracion as Record<string, unknown>).recordatorios;
    if (Array.isArray(rec)) {
      return rec.filter(isReminderTipo);
    }
  }
  return [...DEFAULT_REMINDER_TIPOS];
}

export interface BuildReminderMessageInput {
  clienteNombre: string;
  barberiaNombre: string;
  servicioNombre: string;
  barberoNombre: string;
  inicio: Date;
  timeZone: string;
}

/** Construye el texto del recordatorio (español de Colombia). Función pura y testeable. */
export function buildReminderMessage(input: BuildReminderMessageInput): string {
  const fecha = new Intl.DateTimeFormat("es-CO", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: input.timeZone,
  }).format(input.inicio);
  const hora = new Intl.DateTimeFormat("es-CO", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: input.timeZone,
  }).format(input.inicio);
  const nombre = input.clienteNombre.trim().split(/\s+/)[0] ?? input.clienteNombre;
  return (
    `Hola ${nombre} 👋 Te recordamos tu cita en ${input.barberiaNombre}: ` +
    `${fecha} a las ${hora}, ${input.servicioNombre} con ${input.barberoNombre}. ` +
    `Si no puedes asistir, respóndenos para reprogramar. 💈`
  );
}

/** Mínimo que el worker debe pasar: un proveedor que sepa enviar texto. */
export interface ReminderMessenger {
  sendText(message: { to: string; body: string }): Promise<unknown>;
}

export interface ProcessRemindersDeps {
  /** Cliente BASE (plataforma): el barrido cruza tenants y el worker no tiene sesión. */
  base: PrismaClient;
  messenger: ReminderMessenger;
  /** Momento de referencia (para pruebas); por defecto `new Date()`. */
  now?: Date;
}

export interface ProcessRemindersResult {
  /** Recordatorios que entraron en ventana y se intentaron. */
  due: number;
  sent: number;
  failed: number;
  /** Omitidos por carrera (ya existía la fila). */
  skipped: number;
}

/**
 * Barre las citas próximas y envía los recordatorios que correspondan. Seguro de re-ejecutar.
 */
export async function processDueReminders(
  deps: ProcessRemindersDeps,
): Promise<ProcessRemindersResult> {
  const now = deps.now ?? new Date();
  const maxLead = Math.max(...Object.values(REMINDER_LEAD_MINUTES));
  const horizon = new Date(now.getTime() + maxLead * 60_000);

  const appts = await deps.base.appointment.findMany({
    where: {
      estado: { in: ["PENDIENTE", "CONFIRMADA"] },
      inicio: { gt: now, lte: horizon },
    },
    select: {
      id: true,
      tenantId: true,
      inicio: true,
      customer: { select: { nombre: true, celular: true } },
      service: { select: { nombre: true } },
      barber: { select: { nombre: true } },
      tenant: { select: { nombre: true, zonaHoraria: true, configuracion: true } },
      reminders: { select: { tipo: true } },
    },
  });

  // La feature REMINDERS se resuelve una vez por tenant (respeta plan/suscripción/overrides).
  const featureCache = new Map<string, boolean>();
  async function remindersOn(tenantId: string): Promise<boolean> {
    const cached = featureCache.get(tenantId);
    if (cached !== undefined) return cached;
    const feats = await getEnabledFeatures(deps.base, tenantId);
    const on = feats.has(FEATURES.REMINDERS);
    featureCache.set(tenantId, on);
    return on;
  }

  const result: ProcessRemindersResult = { due: 0, sent: 0, failed: 0, skipped: 0 };

  for (const a of appts) {
    if (!(await remindersOn(a.tenantId))) continue;

    const tipos = enabledReminderTipos(a.tenant.configuracion);
    const yaTiene = new Set<string>(a.reminders.map((r) => r.tipo));
    const minutesUntil = (a.inicio.getTime() - now.getTime()) / 60_000;

    for (const tipo of tipos) {
      if (yaTiene.has(tipo)) continue;
      if (minutesUntil > REMINDER_LEAD_MINUTES[tipo]) continue; // aún no entra en la ventana

      result.due++;

      // Reserva la fila: la unicidad (appointmentId, tipo) evita envíos dobles entre corridas.
      try {
        await deps.base.reminder.create({
          data: {
            tenantId: a.tenantId,
            appointmentId: a.id,
            tipo,
            programadoPara: a.inicio,
            estado: "PROGRAMADO",
          },
        });
      } catch {
        result.skipped++;
        continue;
      }

      try {
        const body = buildReminderMessage({
          clienteNombre: a.customer.nombre,
          barberiaNombre: a.tenant.nombre,
          servicioNombre: a.service.nombre,
          barberoNombre: a.barber.nombre,
          inicio: a.inicio,
          timeZone: a.tenant.zonaHoraria,
        });
        await deps.messenger.sendText({ to: a.customer.celular, body });
        await deps.base.reminder.update({
          where: { appointmentId_tipo: { appointmentId: a.id, tipo } },
          data: { estado: "ENVIADO", enviadoEn: new Date() },
        });
        result.sent++;
      } catch {
        await deps.base.reminder
          .update({
            where: { appointmentId_tipo: { appointmentId: a.id, tipo } },
            data: { estado: "FALLIDO" },
          })
          .catch(() => {
            /* el estado quedará PROGRAMADO; se reintenta cuando se habilite el reintento */
          });
        result.failed++;
      }
    }
  }

  return result;
}
