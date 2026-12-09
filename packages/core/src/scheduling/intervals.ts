/**
 * Utilidades puras de intervalos de tiempo, en MINUTOS desde la medianoche local de la barbería
 * (0–1440). El extremo `end` es exclusivo y siempre `start < end`. Sirven al motor de
 * disponibilidad (availability.ts) y a la capa de datos para recortar bloqueos de la jornada.
 */
export interface Interval {
  /** Minuto de inicio (inclusivo), desde la medianoche local. */
  start: number;
  /** Minuto de fin (exclusivo). */
  end: number;
}

/** ¿Se solapan dos intervalos (con extremo final exclusivo)? Tocarse en el borde no es solape. */
export function overlaps(a: Interval, b: Interval): boolean {
  return a.start < b.end && b.start < a.end;
}

/** Ordena por inicio y descarta intervalos vacíos o invertidos (start >= end). */
export function normalize(intervals: readonly Interval[]): Interval[] {
  return intervals
    .filter((i) => i.start < i.end)
    .map((i) => ({ start: i.start, end: i.end }))
    .sort((a, b) => a.start - b.start || a.end - b.end);
}

/** Une intervalos solapados o contiguos en el mínimo conjunto de bloques disjuntos. */
export function merge(intervals: readonly Interval[]): Interval[] {
  const sorted = normalize(intervals);
  const out: Interval[] = [];
  for (const i of sorted) {
    const last = out[out.length - 1];
    if (last && i.start <= last.end) {
      last.end = Math.max(last.end, i.end);
    } else {
      out.push({ ...i });
    }
  }
  return out;
}

/** Resta un conjunto de huecos (p. ej. bloqueos) de un intervalo base; devuelve lo que queda. */
export function subtract(base: Interval, holes: readonly Interval[]): Interval[] {
  let pieces: Interval[] = base.start < base.end ? [{ ...base }] : [];
  for (const hole of merge(holes)) {
    const next: Interval[] = [];
    for (const p of pieces) {
      if (!overlaps(p, hole)) {
        next.push(p);
        continue;
      }
      if (p.start < hole.start) next.push({ start: p.start, end: hole.start });
      if (hole.end < p.end) next.push({ start: hole.end, end: p.end });
    }
    pieces = next;
  }
  return pieces;
}

/** Resta huecos de varios bloques base (p. ej. la jornada partida por almuerzo menos bloqueos). */
export function subtractAll(bases: readonly Interval[], holes: readonly Interval[]): Interval[] {
  return normalize(bases).flatMap((b) => subtract(b, holes));
}
