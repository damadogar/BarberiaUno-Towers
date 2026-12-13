import {
  type BotContext,
  localFromUtc,
  routeInbound,
  weekdayOf,
} from "@barberia/core";

import { Prisma, type PrismaClient } from "../generated/client/index.js";
import { type TenantTransactionClient, withTenant } from "./tenant";
import {
  advanceBooking,
  type ChatBookingState,
  startBooking,
} from "./whatsapp-booking";

/**
 * Capa de datos del agente de WhatsApp (E3.1). Resuelve el tenant por número, computa el horario,
 * corre la máquina de conversación pura (`@barberia/core`) y persiste el estado + metadatos de los
 * mensajes (sin guardar el texto). El envío real lo hace el llamador con el proveedor del tenant.
 */

/** Resuelve la barbería dueña de un Phone Number ID (identificador de enrutado, no secreto). */
export function findTenantForWhatsapp(base: PrismaClient, phoneNumberId: string) {
  return base.tenant.findUnique({
    where: { whatsappPhoneId: phoneNumberId },
    select: { id: true, nombre: true, slug: true, dominio: true, zonaHoraria: true, activo: true },
  });
}

async function computeBusinessOpen(
  tx: TenantTransactionClient,
  tenantId: string,
  now: Date,
  zona: string,
): Promise<boolean> {
  const local = localFromUtc(now, zona);
  const dow = weekdayOf(local.dateKey);
  const count = await tx.barberSchedule.count({
    where: {
      tenantId,
      diaSemana: dow,
      horaInicio: { lte: local.minutes },
      horaFin: { gt: local.minutes },
    },
  });
  return count > 0;
}

export interface HandleInboundInput {
  base: PrismaClient;
  tenantId: string;
  /** Celular del cliente en formato E.164 (con "+"). */
  celular: string;
  /** Texto entrante (solo para enrutar; no se persiste). */
  text: string;
  /** Id del mensaje en Meta, para idempotencia ante reentregas del webhook. */
  waMessageId?: string | null;
  brandName: string;
  bookingUrl: string;
  handoffPauseHours?: number;
  now?: Date;
}

export interface HandleInboundResult {
  replies: string[];
  estado: "BOT" | "ASESOR";
  handedOff: boolean;
  /** true si el mensaje ya se había procesado (reentrega) y no se hizo nada. */
  duplicate: boolean;
}

/**
 * Procesa un mensaje entrante: upsert de la conversación, corre la máquina de estados (menú o
 * reserva paso a paso), persiste el nuevo estado + el flujo de reserva, y registra metadatos
 * (entrada + cada salida; sin el cuerpo). Idempotente por `waMessageId`.
 *
 * La reserva por chat llama al API de reservas (cada paso abre su propia transacción de tenant),
 * por eso NO se envuelve todo en una sola transacción: se leen datos, se decide, y al final se
 * persiste estado + logs en una transacción aparte.
 */
export async function handleInboundMessage(
  input: HandleInboundInput,
): Promise<HandleInboundResult> {
  const now = input.now ?? new Date();
  const { base, tenantId, celular } = input;

  // Idempotencia: si ya registramos este waMessageId, no reprocesar.
  if (input.waMessageId) {
    const dup = await withTenant(base, tenantId, (tx) =>
      tx.messageLog.findUnique({ where: { waMessageId: input.waMessageId! } }),
    );
    if (dup) return { replies: [], estado: "BOT", handedOff: false, duplicate: true };
  }

  // Carga/crea la conversación y lee la zona horaria.
  const loaded = await withTenant(base, tenantId, async (tx) => {
    let c = await tx.conversation.findFirst({ where: { tenantId, celular } });
    if (!c) c = await tx.conversation.create({ data: { tenantId, celular, estado: "BOT" } });
    const t = await tx.tenant.findUnique({ where: { id: tenantId }, select: { zonaHoraria: true } });
    return { convo: c, zona: t?.zonaHoraria ?? "America/Bogota" };
  });
  const { convo, zona } = loaded;
  const flujo = (convo.flujoReserva as unknown as ChatBookingState | null) ?? null;

  let replies: string[] = [];
  let estado: "BOT" | "ASESOR" = convo.estado;
  let pausadoHasta: Date | null = convo.pausadoHasta;
  let handedOff = false;
  let nextFlujo: ChatBookingState | null = flujo;

  const deps = { base, tenantId, celular, now, tz: zona, bookingUrl: input.bookingUrl };

  if (flujo) {
    // Reserva en curso: avanza el flujo (ignora el menú).
    const r = await advanceBooking(deps, flujo, input.text);
    replies = r.replies;
    nextFlujo = r.nextState;
  } else {
    const businessOpen = await withTenant(base, tenantId, (tx) =>
      computeBusinessOpen(tx, tenantId, now, zona),
    );
    const ctx: BotContext = {
      brandName: input.brandName,
      bookingUrl: input.bookingUrl,
      businessOpen,
      handoffPauseHours: input.handoffPauseHours,
    };
    const outcome = routeInbound({ estado, pausadoHasta, now, text: input.text }, ctx);
    estado = outcome.estado;
    pausadoHasta = outcome.pausadoHasta;
    handedOff = outcome.handedOff;
    if (outcome.intent === "RESERVAR") {
      const r = await startBooking(deps);
      replies = r.replies;
      nextFlujo = r.nextState;
    } else {
      replies = outcome.replies;
    }
  }

  // Persiste estado + flujo + metadatos de los mensajes.
  await withTenant(base, tenantId, async (tx) => {
    await tx.conversation.update({
      where: { id: convo.id },
      data: {
        estado,
        pausadoHasta,
        ultimoMensajeCliente: now,
        flujoReserva:
          nextFlujo === null ? Prisma.DbNull : (nextFlujo as unknown as Prisma.InputJsonValue),
      },
    });
    await tx.messageLog.create({
      data: {
        tenantId,
        conversationId: convo.id,
        direccion: "ENTRANTE",
        tipo: "TEXTO",
        waMessageId: input.waMessageId ?? null,
      },
    });
    for (let i = 0; i < replies.length; i++) {
      await tx.messageLog.create({
        data: { tenantId, conversationId: convo.id, direccion: "SALIENTE", tipo: "TEXTO" },
      });
    }
  });

  return { replies, estado, handedOff, duplicate: false };
}

/** Reanuda el bot en una conversación (p. ej. cuando el asesor termina de atender). */
export function resumeBotConversation(
  base: PrismaClient,
  tenantId: string,
  celular: string,
): Promise<{ ok: true }> {
  return withTenant(base, tenantId, async (tx) => {
    await tx.conversation.updateMany({
      where: { tenantId, celular },
      data: { estado: "BOT", pausadoHasta: null },
    });
    return { ok: true as const };
  });
}

// --- Bandeja de conversaciones (E3.3) ---------------------------------------------------------

export interface ConversationRow {
  id: string;
  celular: string;
  estado: "BOT" | "ASESOR";
  /** Hasta cuándo el bot está en pausa (handoff a asesor). */
  pausadoHasta: Date | null;
  ultimoMensajeCliente: Date | null;
  updatedAt: Date;
  /** true si hay una reserva paso a paso en curso. */
  enReserva: boolean;
}

/**
 * Lista las conversaciones de la barbería para la bandeja del panel. Las que esperan asesor
 * (estado ASESOR) van primero; luego por actividad más reciente. Sin cuerpos de mensajes.
 */
export function listConversations(
  base: PrismaClient,
  tenantId: string,
  opts: { estado?: "BOT" | "ASESOR"; limit?: number } = {},
): Promise<ConversationRow[]> {
  const limit = Math.min(Math.max(opts.limit ?? 100, 1), 300);
  return withTenant(base, tenantId, async (tx) => {
    const rows = await tx.conversation.findMany({
      where: { tenantId, ...(opts.estado ? { estado: opts.estado } : {}) },
      orderBy: [{ estado: "desc" }, { ultimoMensajeCliente: "desc" }],
      take: limit,
    });
    return rows.map((c) => ({
      id: c.id,
      celular: c.celular,
      estado: c.estado,
      pausadoHasta: c.pausadoHasta,
      ultimoMensajeCliente: c.ultimoMensajeCliente,
      updatedAt: c.updatedAt,
      enReserva: c.flujoReserva != null,
    }));
  });
}

/**
 * Correos del personal que atiende clientes (ADMIN/ASESOR) de una barbería, para avisar de un
 * handoff. `User` es tabla de plataforma (unscoped): se consulta con el cliente base.
 */
export function listStaffEmailsForHandoff(
  base: PrismaClient,
  tenantId: string,
): Promise<{ name: string; email: string }[]> {
  return base.user.findMany({
    where: { tenantId, role: { in: ["ADMIN", "ASESOR"] } },
    select: { name: true, email: true },
    orderBy: { role: "asc" },
  });
}
