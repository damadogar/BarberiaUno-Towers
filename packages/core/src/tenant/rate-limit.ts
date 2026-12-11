/**
 * Limitador de tasa de ventana fija (MT-7.2). Lógica **pura**: dado el estado actual de una clave,
 * el instante `now` y la configuración, decide si la petición pasa y cuál es el nuevo estado. El
 * almacén (un `Map` en memoria por proceso) vive en la capa web; aquí solo está la decisión, para
 * poder probarla sin estado global.
 *
 * Nota de arquitectura: en memoria basta para un solo nodo. En multi-instancia el conteo real
 * necesita un almacén compartido (Redis con claves `tenant:{id}:...`, ver ADR-0003 / MT-6.3).
 */

export interface RateWindow {
  /** Peticiones contadas en la ventana vigente. */
  count: number;
  /** Instante (ms epoch) en que la ventana se reinicia. */
  resetAt: number;
}

export interface RateDecision {
  /** ¿Se permite esta petición? */
  ok: boolean;
  /** Peticiones restantes en la ventana (0 si se denegó). */
  remaining: number;
  /** Si se denegó, milisegundos hasta poder reintentar (0 si pasó). */
  retryAfterMs: number;
  /** Estado a persistir para la clave tras esta decisión. */
  window: RateWindow;
}

/**
 * Toma un cupo de la ventana de una clave. Reinicia la ventana si expiró; incrementa si hay cupo;
 * deniega si se alcanzó el límite (sin mover `resetAt`, para no "castigar" alargando la espera).
 */
export function takeFromWindow(
  current: RateWindow | undefined,
  now: number,
  cfg: { limit: number; windowMs: number },
): RateDecision {
  if (!current || now >= current.resetAt) {
    const window: RateWindow = { count: 1, resetAt: now + cfg.windowMs };
    return { ok: true, remaining: Math.max(0, cfg.limit - 1), retryAfterMs: 0, window };
  }
  if (current.count < cfg.limit) {
    const window: RateWindow = { count: current.count + 1, resetAt: current.resetAt };
    return { ok: true, remaining: cfg.limit - window.count, retryAfterMs: 0, window };
  }
  return { ok: false, remaining: 0, retryAfterMs: current.resetAt - now, window: current };
}
