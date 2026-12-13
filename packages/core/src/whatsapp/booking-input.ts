/**
 * Helpers **puros** para interpretar las respuestas del cliente en la reserva por chat (E3.2):
 * elegir una opción numerada, un día, confirmar/cancelar, partir el nombre y rotular la hora.
 * Sin BD ni zona horaria (la conversión UTC↔local la hace la capa de datos).
 */

function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Índice 0-based de una opción elegida por número (1..count), o null si no es válido. */
export function parseChoice(text: string, count: number): number | null {
  const m = normalize(text).match(/^(\d{1,3})/);
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isInteger(n) || n < 1 || n > count) return null;
  return n - 1;
}

const AFFIRM = ["si", "sí", "si.", "confirmar", "confirmo", "dale", "ok", "listo", "vale", "1"];
const CANCEL = ["cancelar", "cancela", "no", "salir", "menu", "menú", "0"];

export function isAffirmative(text: string): boolean {
  const t = normalize(text);
  return AFFIRM.includes(t);
}

export function isCancel(text: string): boolean {
  const t = normalize(text);
  return CANCEL.includes(t);
}

function isValidYmd(y: number, mo: number, d: number): boolean {
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function addDaysKey(dateKey: string, n: number): string {
  const [y, mo, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, mo! - 1, d! + n));
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

/**
 * Interpreta el día pedido por el cliente respecto de `todayKey` ("YYYY-MM-DD", día local del
 * negocio): "hoy", "mañana", "YYYY-MM-DD", o "DD/MM" / "DD-MM" (si ya pasó este año, asume el
 * próximo). Devuelve un dateKey o null si no se entiende.
 */
export function parseDayInput(text: string, todayKey: string): string | null {
  const t = normalize(text);
  if (t === "hoy") return todayKey;
  if (t === "manana") return addDaysKey(todayKey, 1);
  if (t === "pasado manana" || t === "pasado") return addDaysKey(todayKey, 2);

  const raw = text.trim();
  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) {
    const [, y, mo, d] = iso;
    return isValidYmd(Number(y), Number(mo), Number(d)) ? raw : null;
  }

  const dm = raw.match(/^(\d{1,2})[/\-.](\d{1,2})$/);
  if (dm) {
    const day = Number(dm[1]);
    const month = Number(dm[2]);
    const year = Number(todayKey.slice(0, 4));
    if (!isValidYmd(year, month, day)) return null;
    let key = `${year}-${pad(month)}-${pad(day)}`;
    if (key < todayKey) key = `${year + 1}-${pad(month)}-${pad(day)}`;
    return key;
  }
  return null;
}

/** Parte un nombre completo en nombre + apellido (lo que sobra tras el primer token). */
export function splitName(full: string): { nombre: string; apellido: string } {
  const parts = full.trim().replace(/\s+/g, " ").split(" ");
  const nombre = parts[0] ?? "";
  const apellido = parts.slice(1).join(" ");
  return { nombre, apellido };
}

/** Rótulo de hora a partir de minutos locales (0–1439): "9:00 a. m." / "2:30 p. m.". */
export function formatHourLabel(minutes: number): string {
  const h24 = Math.floor(minutes / 60);
  const mm = minutes % 60;
  const sufijo = h24 < 12 ? "a. m." : "p. m.";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${pad(mm)} ${sufijo}`;
}
