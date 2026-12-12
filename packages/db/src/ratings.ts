import { createHmac, timingSafeEqual } from "node:crypto";

import { FEATURES } from "@barberia/core";

import { getEnabledFeatures } from "./features";
import { createTenantClient } from "./tenant";
import type { PrismaClient } from "../generated/client/index.js";

/**
 * Calificación post-servicio (§6.4 / Etapa 4). El worker pide calificar ~2 h después del cierre
 * enviando un enlace **firmado** (sin fila extra: el token lleva el `appointmentId` + vencimiento,
 * firmado con HMAC). La página pública valida el token y guarda en `Rating` (una por cita). La
 * idempotencia del envío usa `Appointment.ratingRequestedAt`.
 */

export class RatingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RatingError";
  }
}

// --- Token firmado (HMAC-SHA256) -------------------------------------------------------------

function b64url(buf: Buffer): string {
  return buf.toString("base64url");
}

function sign(payload: string, secret: string): string {
  return b64url(createHmac("sha256", secret).update(payload).digest());
}

/** Firma un token de calificación para una cita (vence a los `ttlDays` días, 30 por defecto). */
export function signRatingToken(
  appointmentId: string,
  secret: string,
  opts?: { ttlDays?: number; now?: number },
): string {
  const now = opts?.now ?? Date.now();
  const exp = now + (opts?.ttlDays ?? 30) * 86_400_000;
  const payload = b64url(Buffer.from(JSON.stringify({ a: appointmentId, e: exp })));
  return `${payload}.${sign(payload, secret)}`;
}

/** Verifica un token y devuelve el `appointmentId`, o `null` si es inválido o venció. */
export function verifyRatingToken(
  token: string,
  secret: string,
  now: number = Date.now(),
): string | null {
  const parts = token.split(".");
  if (parts.length !== 2) {
    return null;
  }
  const [payload, sig] = parts as [string, string];
  const expected = sign(payload, secret);
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      a?: unknown;
      e?: unknown;
    };
    if (typeof data.a !== "string" || typeof data.e !== "number") {
      return null;
    }
    if (now > data.e) {
      return null;
    }
    return data.a;
  } catch {
    return null;
  }
}

// --- Mensaje ---------------------------------------------------------------------------------

export function buildRatingRequestMessage(input: {
  clienteNombre: string;
  barberiaNombre: string;
  url: string;
}): string {
  const nombre = input.clienteNombre?.trim() || "Hola";
  return (
    `${nombre}, gracias por tu visita a ${input.barberiaNombre}. ` +
    `¿Nos cuentas cómo te fue? Califica tu servicio aquí: ${input.url}`
  );
}

// --- Job: solicitar calificación -------------------------------------------------------------

export interface RatingMessenger {
  sendText(message: { to: string; body: string }): Promise<unknown>;
}

export interface ProcessRatingRequestsDeps {
  /** Cliente BASE (plataforma): barre varios tenants; el worker no tiene sesión. */
  base: PrismaClient;
  messenger: RatingMessenger;
  /** Secreto para firmar el token (p. ej. `BETTER_AUTH_SECRET`). */
  secret: string;
  /** Origen público por tenant, sin ruta (p. ej. `https://barberia.com`). */
  baseUrlFor: (tenant: { dominio: string | null; slug: string }) => string;
  /** Horas tras el inicio de la cita antes de pedir calificación (por defecto 2). */
  delayHours?: number;
  /** Hasta cuántas horas después seguir pidiendo (por defecto 72). */
  windowHours?: number;
  now?: Date;
}

export interface ProcessRatingRequestsResult {
  due: number;
  sent: number;
  failed: number;
  skipped: number;
}

/** Barre las citas atendidas recientes sin solicitud de calificación y la envía. Re-ejecutable. */
export async function processDueRatingRequests(
  deps: ProcessRatingRequestsDeps,
): Promise<ProcessRatingRequestsResult> {
  const now = deps.now ?? new Date();
  const delayH = deps.delayHours ?? 2;
  const windowH = deps.windowHours ?? 72;
  const hasta = new Date(now.getTime() - delayH * 3_600_000);
  const desde = new Date(now.getTime() - windowH * 3_600_000);

  const appts = await deps.base.appointment.findMany({
    where: {
      estado: "ATENDIDA",
      ratingRequestedAt: null,
      rating: null,
      inicio: { gte: desde, lte: hasta },
      closure: { asistio: true },
    },
    select: {
      id: true,
      tenantId: true,
      customer: { select: { nombre: true, celular: true } },
      tenant: { select: { nombre: true, dominio: true, slug: true } },
    },
  });

  const featureCache = new Map<string, boolean>();
  async function ratingsOn(tenantId: string): Promise<boolean> {
    const cached = featureCache.get(tenantId);
    if (cached !== undefined) return cached;
    const feats = await getEnabledFeatures(deps.base, tenantId);
    const on = feats.has(FEATURES.RATINGS);
    featureCache.set(tenantId, on);
    return on;
  }

  const result: ProcessRatingRequestsResult = { due: 0, sent: 0, failed: 0, skipped: 0 };

  for (const a of appts) {
    if (!(await ratingsOn(a.tenantId))) continue;
    result.due++;

    // Reserva idempotente: solo una corrida gana el stamp (ratingRequestedAt null → now).
    const claimed = await deps.base.appointment.updateMany({
      where: { id: a.id, ratingRequestedAt: null },
      data: { ratingRequestedAt: now },
    });
    if (claimed.count === 0) {
      result.skipped++;
      continue;
    }

    try {
      const token = signRatingToken(a.id, deps.secret, { now: now.getTime() });
      const url = `${deps.baseUrlFor(a.tenant)}/calificar/${token}`;
      const body = buildRatingRequestMessage({
        clienteNombre: a.customer.nombre,
        barberiaNombre: a.tenant.nombre,
        url,
      });
      await deps.messenger.sendText({ to: a.customer.celular, body });
      result.sent++;
    } catch {
      // Revertir el stamp para reintentar en la próxima corrida.
      await deps.base.appointment
        .updateMany({ where: { id: a.id }, data: { ratingRequestedAt: null } })
        .catch(() => {});
      result.failed++;
    }
  }

  return result;
}

// --- Página pública: contexto y envío --------------------------------------------------------

export interface RatingContext {
  appointmentId: string;
  tenantId: string;
  barberiaNombre: string;
  barberoNombre: string;
  servicioNombre: string;
  googleReviewUrl: string | null;
  yaCalificada: boolean;
}

/** Datos para pintar la página pública de calificación (vía cliente base por `appointmentId`). */
export async function getRatingContext(
  base: PrismaClient,
  appointmentId: string,
): Promise<RatingContext | null> {
  const appt = await base.appointment.findUnique({
    where: { id: appointmentId },
    select: {
      id: true,
      tenantId: true,
      barber: { select: { nombre: true } },
      service: { select: { nombre: true } },
      tenant: { select: { nombre: true, googleReviewUrl: true } },
      rating: { select: { id: true } },
    },
  });
  if (!appt) {
    return null;
  }
  return {
    appointmentId: appt.id,
    tenantId: appt.tenantId,
    barberiaNombre: appt.tenant.nombre,
    barberoNombre: appt.barber.nombre,
    servicioNombre: appt.service.nombre,
    googleReviewUrl: appt.tenant.googleReviewUrl,
    yaCalificada: appt.rating !== null,
  };
}

export interface RatingInput {
  barbero: number;
  servicio: number;
  herramientas: number;
  higiene: number;
  comentario?: string | null;
}

function validScore(n: number): boolean {
  return Number.isInteger(n) && n >= 1 && n <= 5;
}

export interface SubmitRatingResult {
  ok: boolean;
  yaCalificada?: boolean;
}

/** Guarda la calificación de una cita (una por cita). Scoped al tenant de la cita. */
export async function submitRating(
  base: PrismaClient,
  appointmentId: string,
  input: RatingInput,
): Promise<SubmitRatingResult> {
  const appt = await base.appointment.findUnique({
    where: { id: appointmentId },
    select: { id: true, tenantId: true, rating: { select: { id: true } } },
  });
  if (!appt) {
    throw new RatingError("La cita no existe.");
  }
  if (appt.rating) {
    return { ok: false, yaCalificada: true };
  }
  for (const n of [input.barbero, input.servicio, input.herramientas, input.higiene]) {
    if (!validScore(n)) {
      throw new RatingError("Cada puntaje debe estar entre 1 y 5.");
    }
  }
  const comentario = input.comentario?.trim().slice(0, 1000) || null;
  const db = createTenantClient(base, appt.tenantId);
  try {
    await db.rating.create({
      data: {
        tenantId: appt.tenantId,
        appointmentId,
        barbero: input.barbero,
        servicio: input.servicio,
        herramientas: input.herramientas,
        higiene: input.higiene,
        comentario,
      },
    });
  } catch {
    // Carrera: alguien calificó entre la lectura y el insert (unique appointmentId).
    return { ok: false, yaCalificada: true };
  }
  return { ok: true };
}
