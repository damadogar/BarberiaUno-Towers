/**
 * Agente de WhatsApp con IA (E3.4) — parte **pura**: arma la instrucción de sistema a partir del
 * contexto de la barbería y parsea la decisión del modelo. La llamada al modelo (side-effect) y la
 * clave por tenant viven en la capa de aplicación; la reserva real sigue siendo el flujo
 * determinista (apartados + consentimiento), nunca una escritura directa del modelo.
 *
 * El modelo solo CLASIFICA y REDACTA respuestas de información; para agendar entrega el control al
 * paso a paso, y para un caso humano deriva a un asesor. Así la IA entiende lenguaje natural sin
 * poder ejecutar acciones riesgosas.
 */

export interface AgentServicio {
  nombre: string;
  /** Precio ya formateado de cara al cliente, p. ej. "$25.000". */
  precio: string;
  duracionMin: number;
}

export interface AgentContext {
  brandName: string;
  servicios: AgentServicio[];
  /** Resumen de horario legible; vacío si no está configurado. */
  horario: string;
  abiertoAhora: boolean;
  /** Dirección de cara al cliente; vacío si no está configurada. */
  direccion: string;
}

export type AgentAction = "responder" | "reservar" | "asesor";

export interface AgentDecision {
  action: AgentAction;
  /** Texto para el cliente (español de Colombia). */
  mensaje: string;
}

const ACCIONES: ReadonlySet<string> = new Set<AgentAction>(["responder", "reservar", "asesor"]);

/** Construye la instrucción de sistema para el modelo con los datos reales de la barbería. */
export function buildAgentSystemPrompt(ctx: AgentContext): string {
  const servicios =
    ctx.servicios.length > 0
      ? ctx.servicios.map((s) => `- ${s.nombre} — ${s.precio} (${s.duracionMin} min)`).join("\n")
      : "(no disponible)";

  return [
    `Eres el asistente de WhatsApp de la barbería "${ctx.brandName}". Hablas español de Colombia,`,
    "cálido pero profesional, y breve (1 a 3 frases, sin abusar de emojis). Solo ayudas con temas de",
    "la barbería: servicios y precios, horario, ubicación y agendar citas. Si preguntan algo fuera de",
    "eso, redirige con amabilidad a esos temas. No pidas datos personales ni des consejos ajenos al",
    "negocio.",
    "",
    "Servicios:",
    servicios,
    `Horario: ${ctx.horario || "(no disponible)"}`,
    `En este momento: ${ctx.abiertoAhora ? "abierto" : "cerrado"}`,
    `Ubicación: ${ctx.direccion || "(no disponible)"}`,
    "",
    "Decide UNA acción y responde ÚNICAMENTE con un JSON compacto, sin texto adicional ni ```:",
    '{"action":"responder"|"reservar"|"asesor","mensaje":"<texto para el cliente>"}',
    "",
    '- "reservar": el cliente quiere agendar o cambiar una cita. El sistema seguirá con un paso a paso;',
    '  tu "mensaje" debe ser una frase breve de enlace (p. ej. "¡Con gusto! Te ayudo a agendar.").',
    '- "asesor": pide hablar con una persona, o es un caso que no puedes resolver con lo de arriba.',
    '  "mensaje" confirma que lo conectas con alguien del equipo.',
    '- "responder": para todo lo demás (saludo, precios, horario, ubicación, dudas). En "mensaje"',
    "  responde usando SOLO la información de arriba; si no la tienes, dilo con honestidad y ofrece",
    "  agendar o hablar con un asesor.",
    "",
    "Nunca inventes precios, horarios, promociones ni direcciones.",
  ].join("\n");
}

/**
 * Parsea la salida del modelo a una decisión. Tolera texto o cercos ``` alrededor del JSON. Devuelve
 * null si no se puede interpretar (el llamador cae al menú determinista).
 */
export function parseAgentReply(text: string): AgentDecision | null {
  if (!text) return null;
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;

  let raw: unknown;
  try {
    raw = JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
  if (typeof raw !== "object" || raw === null) return null;

  const obj = raw as Record<string, unknown>;
  const action = typeof obj.action === "string" ? obj.action.trim().toLowerCase() : "";
  const mensaje = typeof obj.mensaje === "string" ? obj.mensaje.trim() : "";
  if (!ACCIONES.has(action)) return null;
  // "responder" sin mensaje no sirve; para reservar/asesor el manejador tiene textos por defecto.
  if (action === "responder" && mensaje.length === 0) return null;

  return { action: action as AgentAction, mensaje };
}
