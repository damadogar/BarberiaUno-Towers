/**
 * Importación de clientes por CSV (§6.4). Puro y testeable: parsea el texto, normaliza celulares a
 * E.164 (Colombia) y mapea encabezados en español (tolerante a acentos/variantes). No toca la BD.
 */

/** Parser CSV RFC-4180 (comillas, comas y saltos dentro de comillas, CRLF). */
export function parseCsv(text: string): string[][] {
  const s = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (s[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  row.push(field);
  rows.push(row);

  // Quita filas totalmente vacías (p. ej. un salto final).
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

function stripAccents(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "");
}

function normKey(s: string): string {
  return stripAccents(s.toLowerCase()).replace(/[\s_.-]/g, "");
}

const TRUE_WORDS = new Set(["si", "s", "true", "1", "x", "yes", "y", "verdadero"]);
function parseBool(raw: string | undefined): boolean {
  return raw !== undefined && TRUE_WORDS.has(normKey(raw));
}

/** Normaliza un celular a E.164 colombiano; devuelve null si no es válido. */
export function normalizePhoneCo(raw: string): string | null {
  let d = raw.replace(/[^\d+]/g, "");
  if (d.startsWith("00")) {
    d = "+" + d.slice(2);
  }
  if (d.startsWith("+")) {
    const digits = d.slice(1);
    return digits.length >= 8 && digits.length <= 15 && /^\d+$/.test(digits) ? "+" + digits : null;
  }
  if (/^3\d{9}$/.test(d)) {
    return "+57" + d; // móvil colombiano de 10 dígitos
  }
  if (/^57\d{10}$/.test(d)) {
    return "+" + d;
  }
  return null;
}

const HEADER_ALIASES: Record<string, string> = {
  nombre: "nombre",
  nombres: "nombre",
  apellido: "apellido",
  apellidos: "apellido",
  celular: "celular",
  telefono: "celular",
  movil: "celular",
  whatsapp: "celular",
  correo: "correo",
  email: "correo",
  mail: "correo",
  cumpleanos: "cumple",
  cumple: "cumple",
  nacimiento: "cumple",
  fechanacimiento: "cumple",
  cumpledia: "cumpleDia",
  diacumple: "cumpleDia",
  cumplemes: "cumpleMes",
  mescumple: "cumpleMes",
  cumpleano: "cumpleAno",
  cumpleanio: "cumpleAno",
  aceptadatos: "aceptaDatos",
  autorizadatos: "aceptaDatos",
  datos: "aceptaDatos",
  habeasdata: "aceptaDatos",
  aceptamarketing: "aceptaMarketing",
  marketing: "aceptaMarketing",
  promos: "aceptaMarketing",
  promociones: "aceptaMarketing",
  fidelizado: "fidelizado",
  clientedesde: "clienteDesde",
  desde: "clienteDesde",
};

export interface CustomerImportRow {
  celular: string;
  nombre: string;
  apellido: string;
  correo: string | null;
  cumpleanosDia: number | null;
  cumpleanosMes: number | null;
  cumpleanosAno: number | null;
  aceptaDatos: boolean | null; // null = no especificado (hereda el consentimiento del lote)
  aceptaMarketing: boolean;
  fidelizado: boolean;
  clienteDesde: string | null; // YYYY-MM-DD
}

export interface CustomerCsvError {
  linea: number;
  mensaje: string;
}

export interface CustomerCsvParseResult {
  rows: CustomerImportRow[];
  errors: CustomerCsvError[];
  /** Filas de datos leídas (sin contar el encabezado). */
  total: number;
}

function parseCumple(
  valor: string | undefined,
): { dia: number | null; mes: number | null; ano: number | null } {
  if (!valor || valor.trim() === "") return { dia: null, mes: null, ano: null };
  const m = valor.trim().match(/^(\d{1,2})[/\-.](\d{1,2})(?:[/\-.](\d{2,4}))?$/);
  if (!m) return { dia: null, mes: null, ano: null };
  const dia = Number(m[1]);
  const mes = Number(m[2]);
  const ano = m[3] ? Number(m[3]) : null;
  if (dia < 1 || dia > 31 || mes < 1 || mes > 12) return { dia: null, mes: null, ano: null };
  return { dia, mes, ano };
}

/** Parsea un CSV de clientes. La primera fila es el encabezado. */
export function parseCustomersCsv(text: string): CustomerCsvParseResult {
  const grid = parseCsv(text);
  const rows: CustomerImportRow[] = [];
  const errors: CustomerCsvError[] = [];

  if (grid.length === 0) {
    return { rows, errors: [{ linea: 0, mensaje: "El archivo está vacío." }], total: 0 };
  }

  const header = grid[0]!.map((h) => HEADER_ALIASES[normKey(h)] ?? "");
  const idx = (key: string): number => header.indexOf(key);
  const col = (r: string[], key: string): string | undefined => {
    const i = idx(key);
    return i >= 0 ? r[i] : undefined;
  };

  if (idx("nombre") < 0 || idx("celular") < 0) {
    return {
      rows,
      errors: [
        { linea: 1, mensaje: "El encabezado debe incluir al menos las columnas 'nombre' y 'celular'." },
      ],
      total: 0,
    };
  }

  const dataRows = grid.slice(1);
  for (let i = 0; i < dataRows.length; i++) {
    const r = dataRows[i]!;
    const linea = i + 2; // 1 = encabezado
    const nombre = (col(r, "nombre") ?? "").trim();
    const celRaw = (col(r, "celular") ?? "").trim();
    if (nombre === "" && celRaw === "") continue;
    if (nombre === "") {
      errors.push({ linea, mensaje: "Falta el nombre." });
      continue;
    }
    const celular = normalizePhoneCo(celRaw);
    if (!celular) {
      errors.push({ linea, mensaje: `Celular inválido: "${celRaw}".` });
      continue;
    }

    const cumpleCol = col(r, "cumple");
    const cumple = parseCumple(cumpleCol);
    const diaSep = Number(col(r, "cumpleDia"));
    const mesSep = Number(col(r, "cumpleMes"));
    const anoSep = Number(col(r, "cumpleAno"));
    const dia = cumple.dia ?? (Number.isInteger(diaSep) && diaSep >= 1 && diaSep <= 31 ? diaSep : null);
    const mes = cumple.mes ?? (Number.isInteger(mesSep) && mesSep >= 1 && mesSep <= 12 ? mesSep : null);
    const ano = cumple.ano ?? (Number.isInteger(anoSep) && anoSep > 1900 ? anoSep : null);

    const correo = (col(r, "correo") ?? "").trim() || null;
    const desdeRaw = (col(r, "clienteDesde") ?? "").trim();
    const desdeMatch = desdeRaw.match(/^(\d{4})-(\d{2})-(\d{2})$/);

    const aceptaDatosCol = col(r, "aceptaDatos");
    const aceptaDatos =
      aceptaDatosCol === undefined || aceptaDatosCol.trim() === "" ? null : parseBool(aceptaDatosCol);

    rows.push({
      celular,
      nombre,
      apellido: (col(r, "apellido") ?? "").trim(),
      correo,
      cumpleanosDia: dia,
      cumpleanosMes: mes,
      cumpleanosAno: ano,
      aceptaDatos,
      aceptaMarketing: parseBool(col(r, "aceptaMarketing")),
      fidelizado: parseBool(col(r, "fidelizado")),
      clienteDesde: desdeMatch ? desdeRaw : null,
    });
  }

  return { rows, errors, total: dataRows.length };
}
