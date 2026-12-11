import type { PrismaClient } from "../generated/client/index.js";

/**
 * Auditoría de **denegaciones** de acceso (MT-7.7). Deja rastro cuando una acción autenticada se
 * rechaza por no corresponder al tenant/host (p. ej. personal de una barbería abriendo el panel en
 * el host de otra). Escribe con el cliente **base** (contexto de plataforma: el `AuditLog` puede no
 * tener tenant o tenerlo del actor); por eso vive en `@barberia/db` y no en las apps (el guardia
 * MT-5 prohíbe tocar modelos scoped con el cliente base desde `apps/`).
 *
 * No guardar PII de más: nunca el celular/correo completos del cliente. Los campos deben ser
 * metadatos del intento (motivo, host, ids), no datos personales.
 */
export interface DeniedAccessEntry {
  /** Tenant del actor (su sesión), si se conoce. */
  tenantId?: string | null;
  /** Usuario que intentó la acción, si hay sesión. */
  userId?: string | null;
  /** Qué se intentaba, en forma de verbo corto (p. ej. "acceso_panel"). */
  accion: string;
  /** Entidad/área afectada (p. ej. "panel", "reservas"). */
  entidad: string;
  entidadId?: string | null;
  /** Metadatos del intento (motivo, host, etc.). Sin PII. */
  detalle?: Record<string, unknown>;
}

/** Registra una denegación en `AuditLog`. Nunca lanza: la auditoría no debe tumbar el flujo. */
export async function logDeniedAccess(base: PrismaClient, entry: DeniedAccessEntry): Promise<void> {
  try {
    await base.auditLog.create({
      data: {
        tenantId: entry.tenantId ?? null,
        userId: entry.userId ?? null,
        accion: entry.accion,
        entidad: entry.entidad,
        entidadId: entry.entidadId ?? null,
        detalle: { resultado: "denegado", ...(entry.detalle ?? {}) },
      },
    });
  } catch {
    // Auditoría best-effort: si falla el insert, no interrumpir la denegación en curso.
  }
}
