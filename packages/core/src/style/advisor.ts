/**
 * Asesor de estilo con IA (§4.6) — parte **pura**: arma la instrucción de visión, parsea la
 * clasificación del rostro que devuelve el modelo y cruza ese resultado con el catálogo de estilos
 * de la barbería para elegir las 3 mejores opciones.
 *
 * La llamada al modelo de visión (side-effect) y la clave por tenant viven en la capa de aplicación.
 * La clasificación NO son medidas en milímetros: son categorías. La foto del rostro es un dato
 * sensible (Ley 1581): se procesa para obtener este JSON y se borra; aquí no se guarda ninguna foto.
 */

/** Formas de rostro reconocidas (clasificación, no medidas). */
export const FORMAS_ROSTRO = [
  "ovalado",
  "redondo",
  "cuadrado",
  "alargado",
  "corazon",
  "diamante",
  "triangular",
] as const;
export type FormaRostro = (typeof FORMAS_ROSTRO)[number];

/** Tipos de cabello. Debe coincidir con las etiquetas del catálogo (`StyleCatalog.tiposCabello`). */
export const TIPOS_CABELLO = ["liso", "ondulado", "rizado", "crespo"] as const;
export type TipoCabello = (typeof TIPOS_CABELLO)[number];

export const DENSIDADES = ["baja", "media", "alta"] as const;
export type Densidad = (typeof DENSIDADES)[number];

export const FORMAS_BARBA = ["poblada", "rala", "irregular", "lampino"] as const;
export type FormaBarba = (typeof FORMAS_BARBA)[number];

export const NIVELES_ENTRADAS = ["ninguna", "leves", "marcadas"] as const;
export type NivelEntradas = (typeof NIVELES_ENTRADAS)[number];

export const TAMANOS_FRENTE = ["estrecha", "media", "amplia"] as const;
export type TamanoFrente = (typeof TAMANOS_FRENTE)[number];

/** Clasificación del rostro devuelta por el modelo de visión. */
export interface FaceAnalysis {
  formaRostro: FormaRostro;
  tipoCabello: TipoCabello;
  densidad: Densidad;
  barba: FormaBarba;
  entradas: NivelEntradas;
  frente: TamanoFrente;
}

/** Estilo del catálogo, en la forma mínima que necesita el motor de recomendación. */
export interface AdvisorStyle {
  id: string;
  nombre: string;
  imagen?: string | null;
  formasRostro: string[];
  tiposCabello: string[];
  incluyeBarba: boolean;
  activo: boolean;
}

/** Una opción recomendada: el estilo, su puntaje y el porqué, de cara al cliente. */
export interface ScoredStyle {
  id: string;
  nombre: string;
  imagen?: string | null;
  incluyeBarba: boolean;
  puntaje: number;
  razon: string;
}

const PESO_ROSTRO = 3;
const PESO_CABELLO = 2;
const PESO_BARBA = 1;

/**
 * Instrucción de sistema para el modelo de visión (Claude Sonnet). Pide una clasificación en JSON
 * estricto, sin medidas, con los valores exactos de los catálogos de arriba.
 */
export function buildVisionSystemPrompt(): string {
  return [
    "Eres un asesor de imagen de una barbería. Observa la foto de frente (y de perfil si la hay) y",
    "clasifica el rostro para recomendar un corte. NO des medidas en milímetros ni centímetros: solo",
    "categorías. Responde ÚNICAMENTE con un objeto JSON válido, sin texto adicional ni explicaciones,",
    "con exactamente estas claves y uno de los valores permitidos:",
    `- "formaRostro": ${FORMAS_ROSTRO.join(" | ")}`,
    `- "tipoCabello": ${TIPOS_CABELLO.join(" | ")}`,
    `- "densidad": ${DENSIDADES.join(" | ")}`,
    `- "barba": ${FORMAS_BARBA.join(" | ")}`,
    `- "entradas": ${NIVELES_ENTRADAS.join(" | ")}`,
    `- "frente": ${TAMANOS_FRENTE.join(" | ")}`,
    'Ejemplo: {"formaRostro":"ovalado","tipoCabello":"ondulado","densidad":"media","barba":"poblada","entradas":"leves","frente":"media"}',
  ].join("\n");
}

function pick<T extends string>(value: unknown, allowed: readonly T[]): T | null {
  if (typeof value !== "string") return null;
  const v = value.trim().toLowerCase();
  return (allowed as readonly string[]).includes(v) ? (v as T) : null;
}

/**
 * Parsea la respuesta del modelo de visión a una clasificación válida. Tolera cercos de código y
 * texto alrededor del JSON. Requiere forma de rostro y tipo de cabello válidos; el resto cae a un
 * valor neutro si falta, para no bloquear la recomendación por un campo secundario.
 */
export function parseFaceAnalysis(text: string): FaceAnalysis | null {
  if (typeof text !== "string") return null;
  const inicio = text.indexOf("{");
  const fin = text.lastIndexOf("}");
  if (inicio === -1 || fin === -1 || fin < inicio) return null;

  let raw: unknown;
  try {
    raw = JSON.parse(text.slice(inicio, fin + 1));
  } catch {
    return null;
  }
  if (typeof raw !== "object" || raw === null) return null;
  const obj = raw as Record<string, unknown>;

  const formaRostro = pick(obj.formaRostro, FORMAS_ROSTRO);
  const tipoCabello = pick(obj.tipoCabello, TIPOS_CABELLO);
  if (!formaRostro || !tipoCabello) return null;

  return {
    formaRostro,
    tipoCabello,
    densidad: pick(obj.densidad, DENSIDADES) ?? "media",
    barba: pick(obj.barba, FORMAS_BARBA) ?? "rala",
    entradas: pick(obj.entradas, NIVELES_ENTRADAS) ?? "ninguna",
    frente: pick(obj.frente, TAMANOS_FRENTE) ?? "media",
  };
}

function norm(values: string[]): Set<string> {
  return new Set(values.map((v) => v.trim().toLowerCase()).filter((v) => v.length > 0));
}

/**
 * Cruza la clasificación con el catálogo y devuelve las mejores opciones (por defecto 3), ordenadas
 * por puntaje y, a igualdad, por nombre (determinista). Solo considera estilos activos. Un estilo
 * que no coincide ni en forma de rostro ni en tipo de cabello se descarta (puntaje base 0).
 */
export function matchStyles(
  analysis: FaceAnalysis,
  catalog: AdvisorStyle[],
  options: { max?: number } = {},
): ScoredStyle[] {
  const max = options.max ?? 3;
  const quiereBarba = analysis.barba !== "lampino";

  const scored: ScoredStyle[] = [];
  for (const estilo of catalog) {
    if (!estilo.activo) continue;
    const formas = norm(estilo.formasRostro);
    const cabellos = norm(estilo.tiposCabello);

    const coincideRostro = formas.has(analysis.formaRostro);
    const coincideCabello = cabellos.has(analysis.tipoCabello);
    if (!coincideRostro && !coincideCabello) continue;

    let puntaje = 0;
    const motivos: string[] = [];
    if (coincideRostro) {
      puntaje += PESO_ROSTRO;
      motivos.push(`favorece el rostro ${analysis.formaRostro}`);
    }
    if (coincideCabello) {
      puntaje += PESO_CABELLO;
      motivos.push(`va con cabello ${analysis.tipoCabello}`);
    }
    if (estilo.incluyeBarba && quiereBarba) {
      puntaje += PESO_BARBA;
      motivos.push("incluye diseño de barba");
    }

    scored.push({
      id: estilo.id,
      nombre: estilo.nombre,
      imagen: estilo.imagen ?? null,
      incluyeBarba: estilo.incluyeBarba,
      puntaje,
      razon: motivos.length > 0 ? capitalizar(motivos.join(", ")) : "Opción sugerida",
    });
  }

  scored.sort((a, b) => (b.puntaje - a.puntaje) || a.nombre.localeCompare(b.nombre, "es"));
  return scored.slice(0, max);
}

function capitalizar(s: string): string {
  return s.length === 0 ? s : s[0]!.toUpperCase() + s.slice(1);
}
