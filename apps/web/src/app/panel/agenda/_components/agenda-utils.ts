// Utilidades de fecha/hora para la agenda. Puras: se usan en servidor y cliente.

/** Hora local "HH:MM" (24h) de un instante, en la zona horaria de la barbería. */
export function formatHora(d: Date, tz: string): string {
  return new Intl.DateTimeFormat("es-CO", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: tz,
  }).format(d);
}

/** Etiqueta larga de un día calendario ("martes, 15 de diciembre"). */
export function formatFechaLarga(dateKey: string): string {
  const d = new Date(`${dateKey}T12:00:00.000Z`);
  const s = new Intl.DateTimeFormat("es-CO", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(d);
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Etiqueta corta de un día ("mar 15"). */
export function formatFechaCorta(dateKey: string): string {
  const d = new Date(`${dateKey}T12:00:00.000Z`);
  return new Intl.DateTimeFormat("es-CO", {
    weekday: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(d);
}

/** Suma días a un dateKey "YYYY-MM-DD" y devuelve el nuevo dateKey. */
export function addDaysKey(dateKey: string, days: number): string {
  const d = new Date(`${dateKey}T12:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Día de la semana de un dateKey: 0=domingo … 6=sábado. */
export function weekdayOfKey(dateKey: string): number {
  return new Date(`${dateKey}T12:00:00.000Z`).getUTCDay();
}

/** Lunes de la semana que contiene a dateKey. */
export function mondayOfKey(dateKey: string): string {
  const wd = weekdayOfKey(dateKey); // 0..6, domingo=0
  const diff = wd === 0 ? -6 : 1 - wd; // retrocede al lunes
  return addDaysKey(dateKey, diff);
}

/** Los 7 dateKeys de la semana (lunes a domingo) que contiene a dateKey. */
export function weekKeys(dateKey: string): string[] {
  const mon = mondayOfKey(dateKey);
  return Array.from({ length: 7 }, (_, i) => addDaysKey(mon, i));
}

/** Hoy en la zona horaria dada, como dateKey "YYYY-MM-DD". */
export function todayKey(tz: string): string {
  // en-CA da el formato ISO YYYY-MM-DD directamente.
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
}

/** Minutos desde medianoche → "HH:MM". */
export function minutesToHHMM(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** "HH:MM" → minutos desde medianoche. NaN si no es válido. */
export function hhmmToMinutes(value: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!m) return NaN;
  return Number(m[1]) * 60 + Number(m[2]);
}
