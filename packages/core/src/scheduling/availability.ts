import { type Interval, normalize, overlaps } from "./intervals";

/** Paso de agenda por defecto (minutos entre horas de inicio ofrecidas). Configurable por barbería. */
export const DEFAULT_STEP_MIN = 15;
/** Colchón por defecto (minutos de descanso tras cada cita). Configurable por barbería/barbero. */
export const DEFAULT_BUFFER_MIN = 10;

export interface AvailabilityInput {
  /** Bloques de trabajo del día, en minutos locales (horario semanal recortado por excepciones). */
  working: readonly Interval[];
  /** Ocupados del día: citas, apartados y bloqueos, en minutos locales (sin colchón). */
  busy: readonly Interval[];
  /** Duración del servicio (o suma de servicios) en minutos. */
  durationMin: number;
  /** Paso de la rejilla de inicios. Por defecto {@link DEFAULT_STEP_MIN}. */
  stepMin?: number;
  /** Colchón tras cada cita. Por defecto {@link DEFAULT_BUFFER_MIN}. */
  bufferMin?: number;
  /**
   * Si el día consultado es HOY, el minuto local actual: se descartan los inicios anteriores.
   * `null`/omitido para días futuros (toda la jornada disponible).
   */
  nowMin?: number | null;
}

interface ResolvedConfig {
  working: Interval[];
  busyPadded: Interval[];
  durationMin: number;
  stepMin: number;
  bufferMin: number;
  nowMin: number | null;
}

function resolve(input: AvailabilityInput): ResolvedConfig {
  const stepMin = input.stepMin ?? DEFAULT_STEP_MIN;
  const bufferMin = input.bufferMin ?? DEFAULT_BUFFER_MIN;
  if (!Number.isFinite(input.durationMin) || input.durationMin <= 0) {
    throw new Error("La duración del servicio debe ser un número de minutos positivo.");
  }
  if (!Number.isFinite(stepMin) || stepMin <= 0) {
    throw new Error("El paso de agenda debe ser un número de minutos positivo.");
  }
  if (!Number.isFinite(bufferMin) || bufferMin < 0) {
    throw new Error("El colchón no puede ser negativo.");
  }
  // Cada ocupado reserva además su colchón al final: así entre dos citas siempre queda el colchón.
  const busyPadded = normalize(input.busy).map((b) => ({ start: b.start, end: b.end + bufferMin }));
  return {
    working: normalize(input.working),
    busyPadded,
    durationMin: input.durationMin,
    stepMin,
    bufferMin,
    nowMin: input.nowMin ?? null,
  };
}

/**
 * ¿Un inicio puntual (minuto local) sigue siendo reservable? Valida que el servicio quepa en un
 * bloque de trabajo, que no sea en el pasado y que —con su colchón— no choque con ningún ocupado.
 * No exige alineación a la rejilla: sirve para re-validar un apartado antes de confirmar la cita.
 */
export function isSlotAvailable(input: AvailabilityInput, startMin: number): boolean {
  const cfg = resolve(input);
  if (cfg.nowMin !== null && startMin < cfg.nowMin) {
    return false;
  }
  const serviceEnd = startMin + cfg.durationMin;
  // El servicio en sí debe caber en algún bloque de trabajo (el colchón puede desbordar el cierre).
  const fits = cfg.working.some((w) => startMin >= w.start && serviceEnd <= w.end);
  if (!fits) {
    return false;
  }
  const candidate: Interval = { start: startMin, end: serviceEnd + cfg.bufferMin };
  return !cfg.busyPadded.some((b) => overlaps(candidate, b));
}

/**
 * Genera las horas de inicio disponibles del día (minutos locales desde medianoche), alineadas al
 * paso de agenda dentro de cada bloque de trabajo, respetando duración, colchón, ocupados y "ahora".
 */
export function generateSlots(input: AvailabilityInput): number[] {
  const cfg = resolve(input);
  const slots: number[] = [];
  for (const w of cfg.working) {
    for (let s = w.start; s + cfg.durationMin <= w.end; s += cfg.stepMin) {
      if (cfg.nowMin !== null && s < cfg.nowMin) {
        continue;
      }
      const candidate: Interval = { start: s, end: s + cfg.durationMin + cfg.bufferMin };
      if (!cfg.busyPadded.some((b) => overlaps(candidate, b))) {
        slots.push(s);
      }
    }
  }
  return slots;
}
