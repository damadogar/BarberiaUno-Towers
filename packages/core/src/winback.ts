/**
 * "Te extrañamos" (§6.4): decide si un cliente superó su **frecuencia habitual** sin volver.
 * Pura y testeable. Con ≥3 visitas usa el promedio de intervalos entre visitas (× factor, con un
 * piso para no molestar por una semana de atraso); con historial escaso usa un umbral configurable.
 */

const DIA_MS = 86_400_000;

export interface WinbackParams {
  /** Multiplicador sobre el intervalo habitual (por defecto 1.5). */
  factor?: number;
  /** Piso de días de inactividad para clientes con frecuencia conocida (por defecto 21). */
  minFloorDias?: number;
  /** Umbral para clientes con historial escaso (<3 visitas). Lo fija el administrador. */
  fallbackDiasInactivo: number;
}

export interface WinbackEvaluation {
  /** El cliente superó su umbral de inactividad. */
  due: boolean;
  /** Última visita conocida (o null si no tiene). */
  lastVisit: Date | null;
  /** Días transcurridos desde la última visita. */
  diasInactivo: number;
  /** Umbral efectivo usado (días). */
  umbralDias: number;
}

/**
 * @param visits Fechas de visitas ATENDIDAS del cliente (en cualquier orden).
 */
export function evaluateWinback(
  visits: readonly Date[],
  now: Date,
  params: WinbackParams,
): WinbackEvaluation {
  const factor = params.factor ?? 1.5;
  const minFloor = params.minFloorDias ?? 21;

  if (visits.length === 0) {
    return { due: false, lastVisit: null, diasInactivo: 0, umbralDias: 0 };
  }

  const sorted = [...visits].sort((a, b) => a.getTime() - b.getTime());
  const lastVisit = sorted[sorted.length - 1]!;
  const diasInactivo = (now.getTime() - lastVisit.getTime()) / DIA_MS;

  let umbralDias: number;
  if (sorted.length >= 3) {
    const gaps: number[] = [];
    for (let i = 1; i < sorted.length; i++) {
      gaps.push((sorted[i]!.getTime() - sorted[i - 1]!.getTime()) / DIA_MS);
    }
    const habitual = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    umbralDias = Math.max(habitual * factor, minFloor);
  } else {
    umbralDias = params.fallbackDiasInactivo;
  }

  return { due: diasInactivo > umbralDias, lastVisit, diasInactivo, umbralDias };
}
