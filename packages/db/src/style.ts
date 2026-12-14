// Capa de datos del ASESOR DE ESTILO (§4.6, Premium). Dos partes:
//  1) Catálogo de estilos de la barbería (CRUD), cada uno etiquetado por formas de rostro y tipos de
//     cabello; es lo que el motor de match (en @barberia/core) cruza con la clasificación del rostro.
//  2) Análisis de una cita: consume la clasificación del modelo de visión (vía un callback inyectado,
//     para no acoplar esta capa al proveedor), elige 3 opciones y las persiste SIN la foto (dato
//     sensible, Ley 1581: la foto se procesa y se descarta; solo se guarda el JSON). Registra el
//     consentimiento de uso de foto (`USO_FOTO`). Todo scoped por tenant con `withTenant` (ADR-0002).
import {
  FORMAS_ROSTRO,
  TIPOS_CABELLO,
  matchStyles,
  parseFaceAnalysis,
  type AdvisorStyle,
  type ScoredStyle,
} from "@barberia/core";
import { Prisma, type PrismaClient } from "../generated/client/index.js";
import { withTenant } from "./tenant";

export class StyleError extends Error {}

const FORMAS = new Set<string>(FORMAS_ROSTRO);
const CABELLOS = new Set<string>(TIPOS_CABELLO);

function cleanTags(values: string[] | undefined, allowed: Set<string>, label: string): string[] {
  const out: string[] = [];
  for (const v of values ?? []) {
    const t = v.trim().toLowerCase();
    if (t.length === 0) continue;
    if (!allowed.has(t)) throw new StyleError(`Valor no válido en ${label}: "${v}".`);
    if (!out.includes(t)) out.push(t);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Catálogo de estilos (CRUD)
// ---------------------------------------------------------------------------

export interface StyleRow {
  id: string;
  nombre: string;
  imagen: string | null;
  formasRostro: string[];
  tiposCabello: string[];
  incluyeBarba: boolean;
  activo: boolean;
}

/** Lista el catálogo de estilos del tenant (activos primero, luego por nombre). */
export function listStyles(base: PrismaClient, tenantId: string): Promise<StyleRow[]> {
  return withTenant(base, tenantId, async (tx) => {
    const rows = await tx.styleCatalog.findMany({
      orderBy: [{ activo: "desc" }, { nombre: "asc" }],
    });
    return rows.map((s) => ({
      id: s.id,
      nombre: s.nombre,
      imagen: s.imagen,
      formasRostro: s.formasRostro,
      tiposCabello: s.tiposCabello,
      incluyeBarba: s.incluyeBarba,
      activo: s.activo,
    }));
  });
}

export interface NewStyleInput {
  nombre: string;
  imagen?: string | null;
  formasRostro?: string[];
  tiposCabello?: string[];
  incluyeBarba?: boolean;
}

/** Crea un estilo en el catálogo. Devuelve su id. */
export async function createStyle(
  base: PrismaClient,
  tenantId: string,
  input: NewStyleInput,
): Promise<{ id: string }> {
  const nombre = input.nombre.trim();
  if (!nombre) throw new StyleError("El nombre es obligatorio.");
  const formasRostro = cleanTags(input.formasRostro, FORMAS, "formas de rostro");
  const tiposCabello = cleanTags(input.tiposCabello, CABELLOS, "tipos de cabello");
  return withTenant(base, tenantId, (tx) =>
    tx.styleCatalog.create({
      data: {
        tenantId,
        nombre,
        imagen: input.imagen?.trim() || null,
        formasRostro,
        tiposCabello,
        incluyeBarba: input.incluyeBarba ?? false,
      },
      select: { id: true },
    }),
  );
}

export interface UpdateStyleInput {
  nombre?: string;
  imagen?: string | null;
  formasRostro?: string[];
  tiposCabello?: string[];
  incluyeBarba?: boolean;
}

/** Edita un estilo del catálogo. */
export async function updateStyle(
  base: PrismaClient,
  tenantId: string,
  styleId: string,
  input: UpdateStyleInput,
): Promise<{ id: string }> {
  const data: Prisma.StyleCatalogUpdateManyMutationInput = {};
  if (input.nombre !== undefined) {
    const nombre = input.nombre.trim();
    if (!nombre) throw new StyleError("El nombre es obligatorio.");
    data.nombre = nombre;
  }
  if (input.imagen !== undefined) data.imagen = input.imagen?.trim() || null;
  if (input.formasRostro !== undefined) data.formasRostro = cleanTags(input.formasRostro, FORMAS, "formas de rostro");
  if (input.tiposCabello !== undefined) data.tiposCabello = cleanTags(input.tiposCabello, CABELLOS, "tipos de cabello");
  if (input.incluyeBarba !== undefined) data.incluyeBarba = input.incluyeBarba;

  return withTenant(base, tenantId, async (tx) => {
    const { count } = await tx.styleCatalog.updateMany({ where: { id: styleId }, data });
    if (count === 0) throw new StyleError("El estilo no existe o no tienes acceso a él.");
    return { id: styleId };
  });
}

/** Activa o desactiva un estilo (baja lógica: conserva el historial de análisis). */
export function setStyleActive(
  base: PrismaClient,
  tenantId: string,
  styleId: string,
  activo: boolean,
): Promise<{ id: string }> {
  return withTenant(base, tenantId, async (tx) => {
    const { count } = await tx.styleCatalog.updateMany({ where: { id: styleId }, data: { activo } });
    if (count === 0) throw new StyleError("El estilo no existe o no tienes acceso a él.");
    return { id: styleId };
  });
}

// ---------------------------------------------------------------------------
// Análisis de estilo de una cita
// ---------------------------------------------------------------------------

/** Lee el modelo de visión a partir de las imágenes. La inyecta la capa de aplicación (web/whatsapp)
 * para no acoplar esta capa al proveedor; devuelve el texto crudo del modelo. */
export type RunVision = () => Promise<string>;

export interface AnalyzeStyleInput {
  appointmentId: string;
  /** Versión de la política de datos vigente, para el registro de consentimiento. */
  versionPolitica: string;
}

export interface AnalyzeStyleResult {
  analysisId: string;
  opciones: ScoredStyle[];
}

/**
 * Analiza el rostro del cliente de una cita y guarda las 3 opciones. Requiere que el cliente YA haya
 * autorizado el uso de su foto (la autorización es responsabilidad del llamador): aquí se registra el
 * consentimiento `USO_FOTO` y se persiste solo el JSON del análisis, nunca la foto. Idempotente por
 * cita (upsert): repetir reemplaza el análisis anterior.
 */
export async function analyzeAppointmentStyle(
  base: PrismaClient,
  tenantId: string,
  input: AnalyzeStyleInput,
  runVision: RunVision,
): Promise<AnalyzeStyleResult> {
  // 1) Lecturas (cita + catálogo activo). Fuera de transacción larga para no retener la conexión
  //    mientras se llama al modelo de visión.
  const { customerId, catalog } = await withTenant(base, tenantId, async (tx) => {
    const appt = await tx.appointment.findUnique({
      where: { id: input.appointmentId },
      select: { customerId: true },
    });
    if (!appt) throw new StyleError("La cita no existe o no tienes acceso a ella.");
    const rows = await tx.styleCatalog.findMany({ where: { activo: true } });
    const mapped: AdvisorStyle[] = rows.map((s) => ({
      id: s.id,
      nombre: s.nombre,
      imagen: s.imagen,
      formasRostro: s.formasRostro,
      tiposCabello: s.tiposCabello,
      incluyeBarba: s.incluyeBarba,
      activo: s.activo,
    }));
    return { customerId: appt.customerId, catalog: mapped };
  });

  // 2) Visión + clasificación + match (puro, sin BD ni foto persistida).
  const rawText = await runVision();
  const analysis = parseFaceAnalysis(rawText);
  if (!analysis) {
    throw new StyleError("No se pudo analizar la foto. Pídele al cliente una selfie de frente clara.");
  }
  const opciones = matchStyles(analysis, catalog);

  // 3) Persistencia: consentimiento de foto + análisis (sin foto). Atómico.
  const analysisId = await withTenant(base, tenantId, async (tx) => {
    await tx.consent.create({
      data: { tenantId, customerId, tipo: "USO_FOTO", versionPolitica: input.versionPolitica },
    });
    const saved = await tx.styleAnalysis.upsert({
      where: { appointmentId: input.appointmentId },
      create: {
        tenantId,
        appointmentId: input.appointmentId,
        resultado: analysis as unknown as Prisma.InputJsonValue,
        opciones: opciones as unknown as Prisma.InputJsonValue,
      },
      update: {
        resultado: analysis as unknown as Prisma.InputJsonValue,
        opciones: opciones as unknown as Prisma.InputJsonValue,
        elegidoId: null,
      },
      select: { id: true },
    });
    return saved.id;
  });

  return { analysisId, opciones };
}

export interface ChooseStyleInput {
  analysisId: string;
  styleId: string;
}

/**
 * Fija el estilo elegido por el cliente: lo marca en el análisis y en la cita. Valida que el estilo
 * pertenezca al tenant y esté activo.
 */
export function chooseStyle(
  base: PrismaClient,
  tenantId: string,
  input: ChooseStyleInput,
): Promise<{ appointmentId: string }> {
  return withTenant(base, tenantId, async (tx) => {
    const analysis = await tx.styleAnalysis.findUnique({
      where: { id: input.analysisId },
      select: { appointmentId: true },
    });
    if (!analysis) throw new StyleError("El análisis no existe o no tienes acceso a él.");

    const estilo = await tx.styleCatalog.findFirst({
      where: { id: input.styleId, activo: true },
      select: { id: true },
    });
    if (!estilo) throw new StyleError("El estilo no existe, está inactivo o no tienes acceso a él.");

    await tx.styleAnalysis.updateMany({
      where: { id: input.analysisId },
      data: { elegidoId: input.styleId },
    });
    await tx.appointment.updateMany({
      where: { id: analysis.appointmentId },
      data: { estiloElegidoId: input.styleId },
    });
    return { appointmentId: analysis.appointmentId };
  });
}
