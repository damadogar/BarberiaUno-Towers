// Fidelización (§6.4): configuración por barbería (corte gratis por visitas + cumpleaños), estado
// de fidelización de un cliente, cumpleaños próximos y el enganche con el cierre de servicio.
// La configuración se guarda en Tenant.configuracion (JSON) → sin migración de esquema.
import { Prisma, type PrismaClient } from "../generated/client/index.js";
import { type TenantTransactionClient, withTenant } from "./tenant";

export class LoyaltyError extends Error {}

export interface LoyaltyConfig {
  /** Corte gratis por visitas activo. */
  visitasActivo: boolean;
  /** Cada cuántos servicios ATENDIDOS se gana un corte gratis. */
  cortesGratisCada: number;
  /** Beneficio de cumpleaños (corte gratis en su mes) activo. */
  cumpleanosActivo: boolean;
  /** Mensaje "te extrañamos" activo (solo a clientes que aceptaron marketing). */
  winbackActivo: boolean;
  /** Días de inactividad para clientes con historial escaso (<3 visitas). */
  winbackDiasInactivo: number;
}

export const DEFAULT_LOYALTY_CONFIG: LoyaltyConfig = {
  visitasActivo: false,
  cortesGratisCada: 10,
  cumpleanosActivo: true,
  winbackActivo: false,
  winbackDiasInactivo: 60,
};

/** Lee la config de fidelización de un blob `configuracion` (tolerante a datos viejos/parciales). */
export function parseLoyaltyConfig(configuracion: unknown): LoyaltyConfig {
  const root = (configuracion ?? {}) as Record<string, unknown>;
  const l = (root.loyalty ?? {}) as Record<string, unknown>;
  const cada = Number(l.cortesGratisCada);
  const dias = Number(l.winbackDiasInactivo);
  return {
    visitasActivo: l.visitasActivo === true,
    cortesGratisCada: Number.isInteger(cada) && cada >= 1 ? cada : DEFAULT_LOYALTY_CONFIG.cortesGratisCada,
    cumpleanosActivo: l.cumpleanosActivo !== false, // por defecto true
    winbackActivo: l.winbackActivo === true,
    winbackDiasInactivo:
      Number.isInteger(dias) && dias >= 7 && dias <= 365
        ? dias
        : DEFAULT_LOYALTY_CONFIG.winbackDiasInactivo,
  };
}

export function getLoyaltyConfig(base: PrismaClient, tenantId: string): Promise<LoyaltyConfig> {
  return withTenant(base, tenantId, async (tx) => {
    const t = await tx.tenant.findUnique({
      where: { id: tenantId },
      select: { configuracion: true },
    });
    return parseLoyaltyConfig(t?.configuracion);
  });
}

export function setLoyaltyConfig(
  base: PrismaClient,
  tenantId: string,
  cfg: LoyaltyConfig,
): Promise<{ ok: true }> {
  if (!Number.isInteger(cfg.cortesGratisCada) || cfg.cortesGratisCada < 1 || cfg.cortesGratisCada > 100) {
    throw new LoyaltyError("“Corte gratis cada” debe ser un número entre 1 y 100.");
  }
  if (
    !Number.isInteger(cfg.winbackDiasInactivo) ||
    cfg.winbackDiasInactivo < 7 ||
    cfg.winbackDiasInactivo > 365
  ) {
    throw new LoyaltyError("Los días de inactividad de “te extrañamos” deben estar entre 7 y 365.");
  }
  return withTenant(base, tenantId, async (tx) => {
    const t = await tx.tenant.findUnique({
      where: { id: tenantId },
      select: { configuracion: true },
    });
    const root = (t?.configuracion ?? {}) as Record<string, unknown>;
    const next = {
      ...root,
      loyalty: {
        visitasActivo: cfg.visitasActivo,
        cortesGratisCada: cfg.cortesGratisCada,
        cumpleanosActivo: cfg.cumpleanosActivo,
        winbackActivo: cfg.winbackActivo,
        winbackDiasInactivo: cfg.winbackDiasInactivo,
      },
    };
    await tx.tenant.update({
      where: { id: tenantId },
      data: { configuracion: next as Prisma.InputJsonValue },
    });
    return { ok: true as const };
  });
}

// ---------------------------------------------------------------------------
// Estado de fidelización de un cliente
// ---------------------------------------------------------------------------

export interface CustomerLoyalty {
  atendidas: number;
  ganados: number;
  usados: number;
  disponibles: number;
  /** Servicios atendidos dentro del ciclo actual (0..N-1) y cuántos faltan para el próximo. */
  progreso: number;
  faltan: number | null;
}

export function getCustomerLoyalty(
  base: PrismaClient,
  tenantId: string,
  customerId: string,
): Promise<CustomerLoyalty> {
  return withTenant(base, tenantId, async (tx) => {
    const t = await tx.tenant.findUnique({ where: { id: tenantId }, select: { configuracion: true } });
    const cfg = parseLoyaltyConfig(t?.configuracion);
    const [atendidas, ganados, usados] = await Promise.all([
      tx.appointment.count({ where: { customerId, estado: "ATENDIDA" } }),
      tx.loyaltyEvent.count({ where: { customerId, tipo: "CORTE_GRATIS_GANADO" } }),
      tx.loyaltyEvent.count({ where: { customerId, tipo: "CORTE_GRATIS_USADO" } }),
    ]);
    const N = cfg.cortesGratisCada;
    return {
      atendidas,
      ganados,
      usados,
      disponibles: Math.max(0, ganados - usados),
      progreso: cfg.visitasActivo ? atendidas % N : 0,
      faltan: cfg.visitasActivo ? N - (atendidas % N) : null,
    };
  });
}

// ---------------------------------------------------------------------------
// Cumpleaños próximos (§6.4)
// ---------------------------------------------------------------------------

export interface BirthdayRow {
  id: string;
  nombre: string;
  apellido: string;
  celular: string;
  dia: number;
  mes: number;
  /** Días que faltan para el cumpleaños (0 = hoy). */
  faltanDias: number;
  /** Cumple el requisito de 1+ año de antigüedad para el beneficio. */
  elegible: boolean;
  aceptaMarketing: boolean;
}

/** Clientes que cumplen en los próximos `dias`, con bandera de elegibilidad (1+ año de antigüedad). */
export function getUpcomingBirthdays(
  base: PrismaClient,
  tenantId: string,
  opts: { dias?: number; tz?: string } = {},
): Promise<BirthdayRow[]> {
  const dias = opts.dias ?? 30;
  const tz = opts.tz ?? "America/Bogota";
  return withTenant(base, tenantId, async (tx) => {
    const rows = await tx.customer.findMany({
      where: { cumpleanosDia: { not: null }, cumpleanosMes: { not: null } },
      select: {
        id: true,
        nombre: true,
        apellido: true,
        celular: true,
        cumpleanosDia: true,
        cumpleanosMes: true,
        clienteDesde: true,
        aceptaMarketing: true,
      },
    });

    // "Hoy" en la zona del negocio.
    const hoyKey = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date()); // YYYY-MM-DD
    const [ay, am, ad] = hoyKey.split("-").map(Number);
    const hoy = new Date(Date.UTC(ay!, am! - 1, ad!));

    const out: BirthdayRow[] = [];
    for (const c of rows) {
      const dia = c.cumpleanosDia!;
      const mes = c.cumpleanosMes!;
      // Próxima ocurrencia del cumpleaños a partir de hoy (mismo año o el siguiente).
      let next = new Date(Date.UTC(ay!, mes - 1, dia));
      if (next < hoy) next = new Date(Date.UTC(ay! + 1, mes - 1, dia));
      const faltanDias = Math.round((next.getTime() - hoy.getTime()) / 86_400_000);
      if (faltanDias > dias) continue;

      // Elegibilidad: 1+ año desde "cliente desde".
      let elegible = false;
      if (c.clienteDesde) {
        const unAno = new Date(Date.UTC(ay! - 1, am! - 1, ad!));
        elegible = c.clienteDesde <= unAno;
      }
      out.push({
        id: c.id,
        nombre: c.nombre,
        apellido: c.apellido,
        celular: c.celular,
        dia,
        mes,
        faltanDias,
        elegible,
        aceptaMarketing: c.aceptaMarketing,
      });
    }
    out.sort((a, b) => a.faltanDias - b.faltanDias);
    return out;
  });
}

// ---------------------------------------------------------------------------
// Enganche con el cierre de servicio (lo llama closeService dentro de su tx)
// ---------------------------------------------------------------------------

/**
 * Sincroniza la fidelización al cerrar un servicio. Opera sobre el `tx` ya scopeado de closeService.
 * - Si el corte por visitas está activo, otorga los CORTE_GRATIS_GANADO que correspondan según el
 *   total de servicios atendidos (basado en totales → idempotente ante recierres).
 * - Si el cierre fue gratis por fidelización, registra un CORTE_GRATIS_USADO (una vez por cita).
 */
export async function syncLoyaltyAtClosure(
  tx: TenantTransactionClient,
  tenantId: string,
  args: { customerId: string; appointmentId: string; asistio: boolean; usaFidelizacion: boolean },
  cfg: LoyaltyConfig,
): Promise<void> {
  if (args.asistio && cfg.visitasActivo) {
    const [atendidas, ganados] = await Promise.all([
      tx.appointment.count({ where: { customerId: args.customerId, estado: "ATENDIDA" } }),
      tx.loyaltyEvent.count({ where: { customerId: args.customerId, tipo: "CORTE_GRATIS_GANADO" } }),
    ]);
    const objetivo = Math.floor(atendidas / cfg.cortesGratisCada);
    for (let i = ganados; i < objetivo; i++) {
      await tx.loyaltyEvent.create({
        data: { tenantId, customerId: args.customerId, tipo: "CORTE_GRATIS_GANADO" },
      });
    }
  }

  if (args.usaFidelizacion) {
    const yaUsado = await tx.loyaltyEvent.findFirst({
      where: { appointmentId: args.appointmentId, tipo: "CORTE_GRATIS_USADO" },
      select: { id: true },
    });
    if (!yaUsado) {
      await tx.loyaltyEvent.create({
        data: {
          tenantId,
          customerId: args.customerId,
          tipo: "CORTE_GRATIS_USADO",
          appointmentId: args.appointmentId,
        },
      });
    }
  }
}
