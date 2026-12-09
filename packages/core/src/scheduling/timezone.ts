/**
 * Conversión entre instantes UTC y la hora de pared local de una zona IANA (p. ej.
 * "America/Bogota"), sin dependencias externas: usa Intl. El motor de disponibilidad trabaja en
 * minutos locales; estas funciones hacen el puente con los `Timestamptz` (UTC) de la BD.
 */

export interface LocalDateTime {
  /** Fecha local en formato "YYYY-MM-DD". */
  dateKey: string;
  /** Minutos desde la medianoche local (0–1439). */
  minutes: number;
}

const pad = (n: number): string => String(n).padStart(2, "0");

/** Offset de la zona en un instante dado: (hora de pared como-si-UTC) − UTC, en minutos. */
function offsetMinutes(utc: Date, timeZone: string): number {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const parts = dtf.formatToParts(utc);
  const get = (type: string): number => Number(parts.find((p) => p.type === type)?.value);
  const asUtc = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    get("hour"),
    get("minute"),
    get("second"),
  );
  return (asUtc - utc.getTime()) / 60_000;
}

/** Hora de pared local (fecha + minutos) de un instante UTC, en la zona dada. */
export function localFromUtc(utc: Date, timeZone: string): LocalDateTime {
  const local = new Date(utc.getTime() + offsetMinutes(utc, timeZone) * 60_000);
  return {
    dateKey: `${local.getUTCFullYear()}-${pad(local.getUTCMonth() + 1)}-${pad(local.getUTCDate())}`,
    minutes: local.getUTCHours() * 60 + local.getUTCMinutes(),
  };
}

/** Instante UTC que corresponde a una hora de pared local (fecha "YYYY-MM-DD" + minutos). */
export function utcFromLocal(dateKey: string, minutes: number, timeZone: string): Date {
  const [y, mo, d] = dateKey.split("-").map(Number);
  const guess = Date.UTC(y!, mo! - 1, d!, Math.floor(minutes / 60), minutes % 60);
  // Dos pasadas resuelven los bordes de horario de verano; en zonas sin DST basta la primera.
  let utc = guess - offsetMinutes(new Date(guess), timeZone) * 60_000;
  utc = guess - offsetMinutes(new Date(utc), timeZone) * 60_000;
  return new Date(utc);
}

/** Día de la semana (0=domingo … 6=sábado) de una fecha local "YYYY-MM-DD". */
export function weekdayOf(dateKey: string): number {
  const [y, mo, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y!, mo! - 1, d!)).getUTCDay();
}
