import {
  formatHourLabel,
  isAffirmative,
  isCancel,
  localFromUtc,
  parseChoice,
  parseDayInput,
  splitName,
} from "@barberia/core";

import type { PrismaClient } from "../generated/client/index.js";
import { createAppointment, getAvailableSlots, getBookingCatalog, holdSlot } from "./agenda";
import { findCustomerByPhone, findOrCreateCustomer } from "./customers";
import { withTenant } from "./tenant";

/**
 * Reserva paso a paso por chat (E3.2). Orquesta el API de reservas ya existente (catálogo →
 * disponibilidad → apartar → crear) guardando el avance en `Conversation.flujoReserva`. El número
 * del cliente ya está verificado por el canal (escribe desde su WhatsApp), así que no se pide OTP;
 * sí se captura el consentimiento (Ley 1581) al confirmar.
 */

export type BookingPaso = "SERVICIO" | "BARBERO" | "FECHA" | "HORA" | "NOMBRE" | "CONFIRMAR";

export interface ChatBookingState {
  paso: BookingPaso;
  serviceId?: string;
  serviceNombre?: string;
  barberId?: string;
  barberNombre?: string;
  anyBarber?: boolean;
  dateKey?: string;
  startUtcIso?: string;
  startMinutes?: number;
  holdToken?: string;
  nombre?: string;
  /** Valores presentados en el último paso, para mapear la respuesta numérica. */
  opciones?: string[];
}

export interface BookingStepResult {
  replies: string[];
  /** null = el flujo terminó (completado o cancelado). */
  nextState: ChatBookingState | null;
  /** Id de la cita recién creada (solo al confirmar con éxito); habilita ofrecer el asesor de estilo. */
  confirmedAppointmentId?: string;
}

const MAX_SLOTS = 8;
const CANCEL_HINT = "Escribe *cancelar* para salir.";

interface BookingDeps {
  base: PrismaClient;
  tenantId: string;
  celular: string;
  now: Date;
  tz: string;
  bookingUrl: string;
}

// --- Inicio del flujo -------------------------------------------------------------------------

export async function startBooking(deps: BookingDeps): Promise<BookingStepResult> {
  const catalog = await getBookingCatalog(deps.base, deps.tenantId);
  if (catalog.services.length === 0) {
    return {
      replies: [`Por ahora no hay servicios disponibles. Puedes ver el sitio en ${deps.bookingUrl}.`],
      nextState: null,
    };
  }
  const lines = catalog.services.map(
    (s, i) => `${i + 1}️⃣ ${s.nombre} · $${formatCop(s.precio)} (${s.duracionMin} min)`,
  );
  return {
    replies: [`¡Perfecto! ¿Qué servicio quieres? Responde con el número.\n\n${lines.join("\n")}\n\n${CANCEL_HINT}`],
    nextState: { paso: "SERVICIO", opciones: catalog.services.map((s) => s.id) },
  };
}

// --- Avance del flujo -------------------------------------------------------------------------

export async function advanceBooking(
  deps: BookingDeps,
  state: ChatBookingState,
  text: string,
): Promise<BookingStepResult> {
  if (isCancel(text)) {
    await releaseHold(deps, state.holdToken);
    return { replies: ["Listo, cancelé la reserva. Si quieres empezar de nuevo, escribe *reservar*."], nextState: null };
  }

  switch (state.paso) {
    case "SERVICIO":
      return stepServicio(deps, state, text);
    case "BARBERO":
      return stepBarbero(deps, state, text);
    case "FECHA":
      return stepFecha(deps, state, text);
    case "HORA":
      return stepHora(deps, state, text);
    case "NOMBRE":
      return stepNombre(deps, state, text);
    case "CONFIRMAR":
      return stepConfirmar(deps, state, text);
    default:
      return { replies: ["Algo salió mal. Escribe *reservar* para empezar de nuevo."], nextState: null };
  }
}

async function stepServicio(
  deps: BookingDeps,
  state: ChatBookingState,
  text: string,
): Promise<BookingStepResult> {
  const catalog = await getBookingCatalog(deps.base, deps.tenantId);
  const idx = parseChoice(text, state.opciones?.length ?? 0);
  if (idx === null) {
    return reprompt("No entendí. Responde con el número del servicio.", state);
  }
  const serviceId = state.opciones![idx]!;
  const service = catalog.services.find((s) => s.id === serviceId);
  if (!service) return reprompt("Ese servicio ya no está. Elige otro número.", state);

  const barbers = catalog.barbers.filter((b) => b.serviceIds.includes(serviceId));
  if (barbers.length === 0) {
    return {
      replies: [`Por ahora no hay profesional para ${service.nombre}. Prueba más tarde o escribe *asesor*.`],
      nextState: null,
    };
  }
  const lines = barbers.map((b, i) => `${i + 1}️⃣ ${b.nombre}${b.rolPublico ? ` · ${b.rolPublico}` : ""}`);
  const anyNum = barbers.length + 1;
  return {
    replies: [
      `${service.nombre}. ¿Con quién? Responde con el número.\n\n${lines.join("\n")}\n${anyNum}️⃣ Cualquiera disponible\n\n${CANCEL_HINT}`,
    ],
    nextState: {
      paso: "BARBERO",
      serviceId,
      serviceNombre: service.nombre,
      opciones: [...barbers.map((b) => b.id), "ANY"],
    },
  };
}

async function stepBarbero(
  deps: BookingDeps,
  state: ChatBookingState,
  text: string,
): Promise<BookingStepResult> {
  const idx = parseChoice(text, state.opciones?.length ?? 0);
  if (idx === null) return reprompt("Responde con el número del profesional.", state);
  const value = state.opciones![idx]!;

  let barberId: string | undefined;
  let barberNombre: string | undefined;
  let anyBarber = false;
  if (value === "ANY") {
    anyBarber = true;
  } else {
    barberId = value;
    const catalog = await getBookingCatalog(deps.base, deps.tenantId);
    barberNombre = catalog.barbers.find((b) => b.id === value)?.nombre;
  }
  return {
    replies: [
      `¿Para qué día? Puedes responder *hoy*, *mañana* o una fecha como *20/12*.\n\n${CANCEL_HINT}`,
    ],
    nextState: { ...state, paso: "FECHA", barberId, barberNombre, anyBarber, opciones: undefined },
  };
}

async function stepFecha(
  deps: BookingDeps,
  state: ChatBookingState,
  text: string,
): Promise<BookingStepResult> {
  const todayKey = localFromUtc(deps.now, deps.tz).dateKey;
  const dateKey = parseDayInput(text, todayKey);
  if (!dateKey) {
    return reprompt("No entendí la fecha. Responde *hoy*, *mañana* o algo como *20/12*.", state);
  }
  if (dateKey < todayKey) {
    return reprompt("Esa fecha ya pasó. Dime *hoy*, *mañana* u otra fecha futura.", state);
  }

  // Resuelve el barbero y las horas disponibles para el día.
  const catalog = await getBookingCatalog(deps.base, deps.tenantId);
  const candidatos = state.anyBarber
    ? catalog.barbers.filter((b) => b.serviceIds.includes(state.serviceId!)).map((b) => b.id)
    : [state.barberId!];

  let chosenBarber: string | undefined;
  let chosenBarberNombre: string | undefined;
  let slots: Date[] = [];
  for (const bId of candidatos) {
    const s = await getAvailableSlots(deps.base, deps.tenantId, {
      barberId: bId,
      serviceId: state.serviceId!,
      dateKey,
    });
    if (s.length > 0) {
      chosenBarber = bId;
      chosenBarberNombre = catalog.barbers.find((b) => b.id === bId)?.nombre;
      slots = s;
      break;
    }
  }

  if (!chosenBarber || slots.length === 0) {
    return reprompt("No hay horas disponibles ese día. Dime otra fecha (*mañana*, *20/12*…).", state);
  }

  const limited = slots.slice(0, MAX_SLOTS);
  const lines = limited.map((d, i) => `${i + 1}️⃣ ${formatHourLabel(localFromUtc(d, deps.tz).minutes)}`);
  const quien = state.anyBarber ? ` con ${chosenBarberNombre}` : "";
  return {
    replies: [
      `Horas para el ${formatDateLabel(dateKey)}${quien}. Responde con el número.\n\n${lines.join("\n")}\n\n${CANCEL_HINT}`,
    ],
    nextState: {
      ...state,
      paso: "HORA",
      dateKey,
      barberId: chosenBarber,
      barberNombre: chosenBarberNombre,
      opciones: limited.map((d) => d.toISOString()),
    },
  };
}

async function stepHora(
  deps: BookingDeps,
  state: ChatBookingState,
  text: string,
): Promise<BookingStepResult> {
  const idx = parseChoice(text, state.opciones?.length ?? 0);
  if (idx === null) return reprompt("Responde con el número de la hora.", state);
  const startUtc = new Date(state.opciones![idx]!);

  const hold = await holdSlot(deps.base, deps.tenantId, {
    barberId: state.barberId!,
    serviceId: state.serviceId!,
    startUtc,
  });
  if (!hold) {
    // Se ocupó mientras elegía: recalcula las horas del mismo día.
    return stepFecha(deps, { ...state, paso: "FECHA" }, state.dateKey!);
  }

  const minutes = localFromUtc(startUtc, deps.tz).minutes;
  const next: ChatBookingState = {
    ...state,
    paso: "NOMBRE",
    startUtcIso: startUtc.toISOString(),
    startMinutes: minutes,
    holdToken: hold.token,
    opciones: undefined,
  };

  // Si ya es cliente, salta el nombre y confirma.
  const existing = await findCustomerByPhone(deps.base, deps.tenantId, deps.celular);
  if (existing) {
    return {
      replies: [resumen({ ...next, paso: "CONFIRMAR", nombre: existing.nombre })],
      nextState: { ...next, paso: "CONFIRMAR", nombre: existing.nombre },
    };
  }
  return {
    replies: [`¡Casi listo! ¿A nombre de quién reservo? (nombre y apellido)\n\n${CANCEL_HINT}`],
    nextState: next,
  };
}

async function stepNombre(
  _deps: BookingDeps,
  state: ChatBookingState,
  text: string,
): Promise<BookingStepResult> {
  const nombre = text.trim();
  if (nombre.length < 2) return reprompt("Dime tu nombre y apellido, por favor.", state);
  const next: ChatBookingState = { ...state, paso: "CONFIRMAR", nombre };
  return { replies: [resumen(next)], nextState: next };
}

async function stepConfirmar(
  deps: BookingDeps,
  state: ChatBookingState,
  text: string,
): Promise<BookingStepResult> {
  if (!isAffirmative(text)) {
    return reprompt("Responde *sí* para confirmar o *cancelar* para salir.", state);
  }
  const startUtc = new Date(state.startUtcIso!);
  const { nombre, apellido } = splitName(state.nombre ?? "Cliente");

  // Identifica o crea al cliente (consentimiento Ley 1581 implícito al confirmar por su número).
  const customer = await findOrCreateCustomer(deps.base, deps.tenantId, {
    celular: deps.celular,
    nombre,
    apellido,
    aceptaDatos: true,
  });

  let appointmentId: string;
  try {
    const appt = await createAppointment(deps.base, deps.tenantId, {
      barberId: state.barberId!,
      serviceId: state.serviceId!,
      customerId: customer.id,
      startUtc,
      origen: "WHATSAPP",
      holdToken: state.holdToken,
    });
    appointmentId = appt.id;
  } catch {
    await releaseHold(deps, state.holdToken);
    return {
      replies: ["Uy, esa hora se acaba de ocupar. Escribe *reservar* para elegir otra."],
      nextState: null,
    };
  }

  const fecha = formatDateLabel(state.dateKey!);
  const hora = formatHourLabel(state.startMinutes ?? localFromUtc(startUtc, deps.tz).minutes);
  return {
    replies: [
      `✅ ¡Listo, ${nombre}! Tu cita de ${state.serviceNombre} con ${state.barberNombre} quedó para el ${fecha} a las ${hora}.\nSi necesitas cambiarla, escríbenos por aquí. ¡Te esperamos! 💈`,
    ],
    nextState: null,
    confirmedAppointmentId: appointmentId,
  };
}

// --- Utilidades -------------------------------------------------------------------------------

/** Vuelve a pedir el dato del paso actual sin avanzar: conserva el estado del flujo. */
function reprompt(message: string, state: ChatBookingState): BookingStepResult {
  return { replies: [`${message}\n\n${CANCEL_HINT}`], nextState: state };
}

function resumen(state: ChatBookingState): string {
  const fecha = state.dateKey ? formatDateLabel(state.dateKey) : "";
  const hora = state.startMinutes !== undefined ? formatHourLabel(state.startMinutes) : "";
  return [
    "Confirmemos tu cita:",
    `• Servicio: ${state.serviceNombre}`,
    `• Profesional: ${state.barberNombre}`,
    `• Cuándo: ${fecha} a las ${hora}`,
    state.nombre ? `• A nombre de: ${state.nombre}` : "",
    "",
    "Responde *sí* para confirmar o *cancelar*. Al confirmar aceptas el tratamiento de tus datos (Ley 1581).",
  ]
    .filter(Boolean)
    .join("\n");
}

async function releaseHold(deps: BookingDeps, token: string | undefined): Promise<void> {
  await releaseBookingHold(deps.base, deps.tenantId, token);
}

/** Libera un apartado por su token (al cancelar o salir del flujo). Sin token, no hace nada. */
export function releaseBookingHold(
  base: PrismaClient,
  tenantId: string,
  token: string | undefined,
): Promise<void> {
  if (!token) return Promise.resolve();
  return withTenant(base, tenantId, async (tx) => {
    await tx.slotHold.deleteMany({ where: { token } });
  });
}

function formatCop(precio: string): string {
  const n = Math.round(Number(precio));
  if (!Number.isFinite(n)) return precio;
  return n.toLocaleString("es-CO");
}

const MESES = [
  "ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic",
];

function formatDateLabel(dateKey: string): string {
  const [y, mo, d] = dateKey.split("-").map(Number);
  return `${d} de ${MESES[(mo ?? 1) - 1]}. ${y}`;
}
