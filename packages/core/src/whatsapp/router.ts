/**
 * Máquina de conversación del agente de WhatsApp (E3.1) — **pura**, sin BD ni red.
 *
 * El esquema de datos es minimalista por privacidad: la conversación solo recuerda si la atiende
 * el BOT o un ASESOR (y hasta cuándo está en pausa). No se guarda el texto de los mensajes. Por eso
 * el enrutado es **por turno**: a partir del mensaje entrante y de un contexto (marca, enlace de
 * reserva, horario), se decide la(s) respuesta(s) y el nuevo estado. La reserva paso a paso vive en
 * el API de reservas (apartados con token) y, más adelante, en un Flow interactivo (E3.3).
 */

export type ConversationStateId = "BOT" | "ASESOR";

/** Contexto del tenant para construir las respuestas (resuelto por la capa de datos). */
export interface BotContext {
  /** Nombre de marca de la barbería (wordmark). */
  brandName: string;
  /** Enlace al sitio de reserva (funciona 24/7). */
  bookingUrl: string;
  /** ¿La barbería está en horario de atención en este instante? */
  businessOpen: boolean;
  /** Horas que dura la pausa del bot cuando pide un asesor (por defecto 12). */
  handoffPauseHours?: number;
}

export interface InboundTurn {
  estado: ConversationStateId;
  pausadoHasta: Date | null;
  now: Date;
  /** Texto del cliente (se usa solo para enrutar; no se persiste). */
  text: string;
}

export type BotIntent = "MENU" | "RESERVAR" | "INFO" | "PRECIOS" | "ASESOR" | "SILENCIO";

export interface RouterOutcome {
  estado: ConversationStateId;
  pausadoHasta: Date | null;
  /** Respuestas a enviar (vacío = el bot no responde, p. ej. en modo ASESOR). */
  replies: string[];
  /** Si en este turno se pidió un asesor (para notificar al panel). */
  handedOff: boolean;
  /** Intención detectada. El manejador usa RESERVAR para iniciar el flujo de reserva por chat. */
  intent: BotIntent;
}

/** Normaliza para comparar: minúsculas, sin acentos ni signos, espacios colapsados. */
function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function matchesAny(text: string, words: string[]): boolean {
  const tokens = new Set(text.split(" "));
  return words.some((w) => (w.includes(" ") ? text.includes(w) : tokens.has(w)));
}

const KW_ASESOR = ["asesor", "humano", "persona", "agente", "asesora", "ayuda", "hablar"];
const KW_RESERVAR = ["reservar", "reserva", "cita", "agendar", "agenda", "turno", "cortar", "1"];
const KW_INFO = ["horario", "horarios", "direccion", "ubicacion", "donde", "abren", "abierto", "2"];
const KW_PRECIOS = ["precio", "precios", "cuanto", "valor", "costo", "cuesta", "tarifa", "3"];
const KW_SALUDO = ["hola", "buenas", "menu", "inicio", "empezar", "0", "ok"];

function menu(ctx: BotContext): string {
  const saludo = ctx.businessOpen
    ? `¡Hola! Bienvenido a ${ctx.brandName}. 💈`
    : `¡Hola! Soy el asistente de ${ctx.brandName}. En este momento estamos cerrados, pero puedo ayudarte y la reserva en línea funciona a cualquier hora.`;
  return [
    saludo,
    "",
    "¿En qué te ayudo? Responde con el número:",
    "1️⃣ Reservar una cita",
    "2️⃣ Horario y ubicación",
    "3️⃣ Precios",
    "4️⃣ Hablar con un asesor",
  ].join("\n");
}

function infoReply(ctx: BotContext): string {
  const estado = ctx.businessOpen ? "Estamos abiertos ahora." : "Ahora mismo estamos cerrados.";
  return `${estado}\nPuedes ver horarios, ubicación y reservar en ${ctx.bookingUrl}.`;
}

function preciosReply(ctx: BotContext): string {
  return `Consulta los precios de cada servicio y reserva aquí 👉 ${ctx.bookingUrl}`;
}

/**
 * Decide la respuesta de un turno. Es idempotente respecto al tiempo: si la pausa de asesor ya
 * venció, reanuda el BOT automáticamente.
 */
export function routeInbound(turn: InboundTurn, ctx: BotContext): RouterOutcome {
  const text = normalize(turn.text);

  // Reanudación automática: si estaba con asesor pero la pausa venció, vuelve al bot.
  const pausaVencida =
    turn.estado === "ASESOR" && turn.pausadoHasta !== null && turn.now >= turn.pausadoHasta;
  const estadoEfectivo: ConversationStateId =
    turn.estado === "ASESOR" && !pausaVencida ? "ASESOR" : "BOT";

  // En modo asesor vigente, el bot calla (lo atiende una persona).
  if (estadoEfectivo === "ASESOR") {
    return {
      estado: "ASESOR",
      pausadoHasta: turn.pausadoHasta,
      replies: [],
      handedOff: false,
      intent: "SILENCIO",
    };
  }

  // Petición de asesor → handoff + pausa del bot.
  if (matchesAny(text, KW_ASESOR) && !matchesAny(text, KW_RESERVAR)) {
    const horas = ctx.handoffPauseHours ?? 12;
    const hasta = new Date(turn.now.getTime() + horas * 60 * 60 * 1000);
    return {
      estado: "ASESOR",
      pausadoHasta: hasta,
      replies: [
        "Con gusto. Le aviso a una persona del equipo para que te escriba por aquí. 🙌\nMientras tanto, si quieres puedes reservar en línea cuando gustes.",
      ],
      handedOff: true,
      intent: "ASESOR",
    };
  }

  // Opciones del menú (bot). Reservar inicia el flujo por chat (el manejador lo arranca).
  if (matchesAny(text, KW_RESERVAR)) {
    return base("BOT", [], "RESERVAR");
  }
  if (matchesAny(text, KW_INFO)) {
    return base("BOT", [infoReply(ctx)], "INFO");
  }
  if (matchesAny(text, KW_PRECIOS)) {
    return base("BOT", [preciosReply(ctx)], "PRECIOS");
  }

  // Saludo / desconocido → menú.
  void KW_SALUDO;
  return base("BOT", [menu(ctx)], "MENU");
}

function base(estado: ConversationStateId, replies: string[], intent: BotIntent): RouterOutcome {
  return { estado, pausadoHasta: null, replies, handedOff: false, intent };
}

/**
 * ¿El mensaje pide ayuda humana? Se usa para permitir salir a un asesor incluso en medio del flujo
 * de reserva paso a paso. No dispara con una petición de reservar (p. ej. "ayuda para agendar").
 */
export function wantsHuman(text: string): boolean {
  const t = normalize(text);
  return matchesAny(t, KW_ASESOR) && !matchesAny(t, KW_RESERVAR);
}
