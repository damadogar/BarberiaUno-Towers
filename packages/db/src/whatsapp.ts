import {
  type AgentContext,
  type AgentDecision,
  type BotContext,
  formatHourLabel,
  localFromUtc,
  routeInbound,
  wantsHuman,
  weekdayOf,
} from "@barberia/core";

import { Prisma, type PrismaClient } from "../generated/client/index.js";
import { getBookingCatalog } from "./agenda";
import { getTenantPublicConfig } from "./tenant-config";
import { type TenantTransactionClient, withTenant } from "./tenant";
import {
  advanceBooking,
  type ChatBookingState,
  releaseBookingHold,
  startBooking,
} from "./whatsapp-booking";
import {
  advanceStyle,
  type ChatStyleState,
  type StyleImage,
  styleOffer,
} from "./whatsapp-style";

const HANDOFF_PAUSE_HOURS = 12;

function formatCop(precio: string): string {
  const n = Math.round(Number(precio));
  return Number.isFinite(n) ? `$${n.toLocaleString("es-CO")}` : precio;
}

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

// --- Contexto para el agente con IA (E3.4) ----------------------------------------------------

const DOW_NOMBRE = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const DOW_ORDEN = [1, 2, 3, 4, 5, 6, 0]; // lun→dom

/** Resumen de horario por día (min apertura / max cierre), en orden lun→dom. */
function resumenHorario(
  schedules: { diaSemana: number; horaInicio: number; horaFin: number }[],
): string {
  const porDia = new Map<number, { min: number; max: number }>();
  for (const s of schedules) {
    const cur = porDia.get(s.diaSemana);
    porDia.set(s.diaSemana, {
      min: cur ? Math.min(cur.min, s.horaInicio) : s.horaInicio,
      max: cur ? Math.max(cur.max, s.horaFin) : s.horaFin,
    });
  }
  const partes: string[] = [];
  for (const d of DOW_ORDEN) {
    const h = porDia.get(d);
    if (h) partes.push(`${DOW_NOMBRE[d]} ${formatHourLabel(h.min)}–${formatHourLabel(h.max)}`);
  }
  return partes.join(", ");
}

/** Arma el contexto (servicios, horario, ubicación, abierto ahora) que el modelo recibe por tenant. */
export async function buildAgentContext(
  base: PrismaClient,
  tenantId: string,
  now: Date,
  zona: string,
  brandNameFallback: string,
): Promise<AgentContext> {
  const [catalog, schedules, config] = await Promise.all([
    getBookingCatalog(base, tenantId),
    withTenant(base, tenantId, (tx) =>
      tx.barberSchedule.findMany({
        where: { tenantId },
        select: { diaSemana: true, horaInicio: true, horaFin: true },
      }),
    ),
    getTenantPublicConfig(base, tenantId).catch(() => null),
  ]);

  const local = localFromUtc(now, zona);
  const dowAhora = weekdayOf(local.dateKey);
  const abiertoAhora = schedules.some(
    (s) => s.diaSemana === dowAhora && s.horaInicio <= local.minutes && s.horaFin > local.minutes,
  );

  return {
    brandName: config?.site.brandName ?? brandNameFallback,
    servicios: catalog.services.map((s) => ({
      nombre: s.nombre,
      precio: formatCop(s.precio),
      duracionMin: s.duracionMin,
    })),
    horario: resumenHorario(schedules),
    abiertoAhora,
    direccion: config?.site.addressLine ?? "",
  };
}

async function tryRunAgent(
  input: HandleInboundInput,
  base: PrismaClient,
  tenantId: string,
  now: Date,
  zona: string,
): Promise<AgentDecision | null> {
  if (!input.runAgent) return null;
  try {
    const ctx = await buildAgentContext(base, tenantId, now, zona, input.brandName);
    return await input.runAgent(ctx, input.text);
  } catch {
    return null;
  }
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
  /**
   * Agente con IA (E3.4). Si se provee y la conversación no está en un flujo de reserva ni en pausa
   * de asesor, interpreta el mensaje y decide la acción. Devuelve null para caer al menú determinista
   * (sin IA, parseo fallido o error). La clave Claude por tenant y la llamada al modelo viven en la
   * capa de aplicación.
   */
  runAgent?: (ctx: AgentContext, text: string) => Promise<AgentDecision | null>;
  /** Imagen entrante (selfie del asesor de estilo, E6.4); null si el mensaje es solo texto. No se persiste. */
  image?: StyleImage | null;
  /** true si la barbería tiene el módulo Asesor de estilo (Premium). Habilita la oferta tras reservar. */
  styleAdvisorEnabled?: boolean;
  /** Versión de la política de datos, para el consentimiento de uso de foto. Por defecto "v1". */
  versionPolitica?: string;
  /** Llama al modelo de visión por barbería (Claude Sonnet); undefined = sin IA de visión. */
  runVision?: (images: StyleImage[]) => Promise<string>;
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
  const estiloState = (convo.flujoEstilo as unknown as ChatStyleState | null) ?? null;

  let replies: string[] = [];
  let estado: "BOT" | "ASESOR" = convo.estado;
  let pausadoHasta: Date | null = convo.pausadoHasta;
  let handedOff = false;
  let nextFlujo: ChatBookingState | null = flujo;
  let nextEstilo: ChatStyleState | null = estiloState;

  const deps = { base, tenantId, celular, now, tz: zona, bookingUrl: input.bookingUrl };
  const styleDeps = {
    base,
    tenantId,
    versionPolitica: input.versionPolitica ?? "v1",
    runVision: input.runVision,
  };

  const handoff = () => {
    estado = "ASESOR";
    pausadoHasta = new Date(now.getTime() + (input.handoffPauseHours ?? HANDOFF_PAUSE_HOURS) * 3_600_000);
    handedOff = true;
  };

  if (flujo) {
    if (wantsHuman(input.text)) {
      // Salida a un humano en medio de la reserva: cancela el flujo, libera el apartado y deriva.
      await releaseBookingHold(base, tenantId, flujo.holdToken);
      handoff();
      nextFlujo = null;
      replies = [
        "Claro, le aviso a una persona del equipo para que te atienda por aquí. 🙌 Dejé tu reserva sin confirmar; cuando quieras puedes retomarla escribiendo *reservar*.",
      ];
    } else {
      // Reserva en curso: avanza el flujo (ignora el menú y la IA).
      const r = await advanceBooking(deps, flujo, input.text);
      replies = r.replies;
      nextFlujo = r.nextState;
      // Al confirmar, ofrece el asesor de estilo si el módulo está habilitado (§4.6).
      if (r.nextState === null && r.confirmedAppointmentId && input.styleAdvisorEnabled) {
        const offer = styleOffer(r.confirmedAppointmentId);
        replies = [...replies, ...offer.replies];
        nextEstilo = offer.nextState;
      }
    }
  } else if (estiloState) {
    if (wantsHuman(input.text)) {
      handoff();
      nextEstilo = null;
      replies = ["Claro, le aviso a una persona del equipo para que te atienda por aquí. 🙌"];
    } else {
      const r = await advanceStyle(styleDeps, estiloState, input.text, input.image ?? null);
      replies = r.replies;
      nextEstilo = r.nextState;
    }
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

    // La IA solo actúa con el bot activo. El router ya resolvió la pausa/reanudación del asesor:
    // SILENCIO = un asesor está atendiendo (pausa vigente) → el bot calla y no se llama al modelo.
    const decision =
      outcome.intent === "SILENCIO" ? null : await tryRunAgent(input, base, tenantId, now, zona);

    if (decision) {
      // Camino IA (reanuda el bot si venía de una pausa ya vencida).
      estado = "BOT";
      pausadoHasta = null;
      handedOff = false;
      if (decision.action === "reservar") {
        const r = await startBooking(deps);
        const intro = decision.mensaje.trim();
        replies = intro ? [intro, ...r.replies] : r.replies;
        nextFlujo = r.nextState;
      } else if (decision.action === "asesor") {
        estado = "ASESOR";
        pausadoHasta = new Date(now.getTime() + (input.handoffPauseHours ?? HANDOFF_PAUSE_HOURS) * 3_600_000);
        handedOff = true;
        replies = [decision.mensaje.trim() || "Con gusto, le aviso a una persona del equipo para que te escriba por aquí. 🙌"];
      } else {
        replies = [decision.mensaje];
      }
    } else {
      // Camino determinista (sin IA o parseo fallido): menú del router.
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
        flujoEstilo:
          nextEstilo === null ? Prisma.DbNull : (nextEstilo as unknown as Prisma.InputJsonValue),
      },
    });
    await tx.messageLog.create({
      data: {
        tenantId,
        conversationId: convo.id,
        direccion: "ENTRANTE",
        tipo: input.image ? "IMAGEN" : "TEXTO",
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

/** Cuántas conversaciones esperan asesor (aviso in-app en el panel). */
export function countWaitingConversations(base: PrismaClient, tenantId: string): Promise<number> {
  return withTenant(base, tenantId, (tx) =>
    tx.conversation.count({ where: { tenantId, estado: "ASESOR" } }),
  );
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
