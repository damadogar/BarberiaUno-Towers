import {
  type BotContext,
  localFromUtc,
  routeInbound,
  weekdayOf,
} from "@barberia/core";

import type { PrismaClient } from "../generated/client/index.js";
import { type TenantTransactionClient, withTenant } from "./tenant";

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
 * Procesa un mensaje entrante: upsert de la conversación, corre la máquina de estados, persiste el
 * nuevo estado y registra metadatos (entrada + cada salida). Devuelve las respuestas a enviar.
 * Idempotente por `waMessageId`.
 */
export function handleInboundMessage(input: HandleInboundInput): Promise<HandleInboundResult> {
  const now = input.now ?? new Date();
  return withTenant(input.base, input.tenantId, async (tx) => {
    // Idempotencia: si ya registramos este waMessageId, no reprocesar.
    if (input.waMessageId) {
      const existing = await tx.messageLog.findUnique({ where: { waMessageId: input.waMessageId } });
      if (existing) {
        return { replies: [], estado: "BOT", handedOff: false, duplicate: true };
      }
    }

    const tenant = await tx.tenant.findUnique({
      where: { id: input.tenantId },
      select: { zonaHoraria: true },
    });
    const zona = tenant?.zonaHoraria ?? "America/Bogota";
    const businessOpen = await computeBusinessOpen(tx, input.tenantId, now, zona);

    let convo = await tx.conversation.findFirst({
      where: { tenantId: input.tenantId, celular: input.celular },
    });
    if (!convo) {
      convo = await tx.conversation.create({
        data: { tenantId: input.tenantId, celular: input.celular, estado: "BOT" },
      });
    }

    const ctx: BotContext = {
      brandName: input.brandName,
      bookingUrl: input.bookingUrl,
      businessOpen,
      handoffPauseHours: input.handoffPauseHours,
    };
    const outcome = routeInbound(
      { estado: convo.estado, pausadoHasta: convo.pausadoHasta, now, text: input.text },
      ctx,
    );

    await tx.conversation.update({
      where: { id: convo.id },
      data: {
        estado: outcome.estado,
        pausadoHasta: outcome.pausadoHasta,
        ultimoMensajeCliente: now,
      },
    });

    // Metadatos del mensaje entrante (sin cuerpo).
    await tx.messageLog.create({
      data: {
        tenantId: input.tenantId,
        conversationId: convo.id,
        direccion: "ENTRANTE",
        tipo: "TEXTO",
        waMessageId: input.waMessageId ?? null,
      },
    });
    // Un registro por respuesta saliente (sin cuerpo).
    for (let i = 0; i < outcome.replies.length; i++) {
      await tx.messageLog.create({
        data: {
          tenantId: input.tenantId,
          conversationId: convo.id,
          direccion: "SALIENTE",
          tipo: "TEXTO",
        },
      });
    }

    return {
      replies: outcome.replies,
      estado: outcome.estado,
      handedOff: outcome.handedOff,
      duplicate: false,
    };
  });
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
