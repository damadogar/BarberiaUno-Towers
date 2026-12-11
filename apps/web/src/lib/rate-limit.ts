import "server-only";

import { takeFromWindow, type RateDecision, type RateWindow } from "@barberia/core";

import { logEvent } from "./obs";

/**
 * Limitador de tasa en memoria por proceso (MT-7.2). Un `Map` guarda la ventana por clave; la
 * decisión la toma `takeFromWindow` (puro, en core). Suficiente para un nodo; en multi-instancia
 * haría falta Redis (ver ADR-0003 / MT-6.3). No persiste entre reinicios (aceptable: es anti-abuso,
 * no contabilidad).
 */
const store = new Map<string, RateWindow>();

/** Config de límites por tipo de acción sensible de la API pública. */
export const RESERVAS_LIMITS = {
  // Enviar código al celular: caro (WhatsApp) y abusable → estricto.
  verificacion: { limit: 5, windowMs: 60_000 },
  // Apartar una hora: bloquea agenda → moderado.
  apartar: { limit: 15, windowMs: 60_000 },
} as const;

/** Toma un cupo para `key`. Limpia claves expiradas de forma oportunista si el mapa crece. */
export function rateLimit(
  key: string,
  cfg: { limit: number; windowMs: number },
  now: number = Date.now(),
): RateDecision {
  const decision = takeFromWindow(store.get(key), now, cfg);
  store.set(key, decision.window);
  if (store.size > 5_000) {
    for (const [k, w] of store) {
      if (now >= w.resetAt) {
        store.delete(k);
      }
    }
  }
  return decision;
}

/**
 * IP del cliente a partir de las cabeceras. `X-Forwarded-For` solo es de fiar detrás de un proxy
 * conocido (Caddy/balanceador) — ver nota MT-7.1 en CLAUDE.md; se toma el **primer** salto. Si no
 * hay cabeceras de proxy, cae a un marcador fijo (mejor limitar de más que filtrar por IP falsa).
 */
export function clientIp(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) {
      return first;
    }
  }
  return req.headers.get("x-real-ip")?.trim() || "ip-desconocida";
}

/**
 * Aplica el límite a una acción de reservas por `IP + tenant`. Devuelve `null` si pasa, o una
 * respuesta `429` en español (con `Retry-After`) si se excedió. No filtra datos del tenant.
 */
export function enforceReservasLimit(
  req: Request,
  tenantId: string,
  accion: keyof typeof RESERVAS_LIMITS,
): Response | null {
  const key = `reservas:${accion}:${tenantId}:${clientIp(req)}`;
  const decision = rateLimit(key, RESERVAS_LIMITS[accion]);
  if (decision.ok) {
    return null;
  }
  logEvent("reservas.limitada", { tenantId, accion });
  const retryAfter = Math.max(1, Math.ceil(decision.retryAfterMs / 1000));
  return Response.json(
    { error: "Demasiadas solicitudes. Intenta de nuevo en un momento." },
    { status: 429, headers: { "Retry-After": String(retryAfter) } },
  );
}
