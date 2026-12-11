import "server-only";

import { FEATURES } from "@barberia/core";
import { isFeatureEnabledForTenant } from "@barberia/db";

import { logEvent } from "./obs";
import { prisma } from "./prisma";
import { resolveServableRequestTenant } from "./tenant";

/**
 * Puerta común de la API pública de reservas (MT-1):
 * 1) el tenant debe ser **servible** (`activo`), si no → 404 genérico;
 * 2) la **reserva en línea** (módulo `AGENDA`) debe estar activa para ese tenant, si no → 403
 *    con mensaje amable (un tenant suspendido conserva su sitio, pero sin reservar).
 *
 * Devuelve `{ tenant, response: null }` cuando puede continuar, o `{ tenant: null, response }`
 * con la respuesta de error ya lista.
 */
export async function gateReservas(devSlug?: string | null) {
  const tenant = await resolveServableRequestTenant(devSlug);
  if (!tenant) {
    logEvent("reservas.denegada", { motivo: "tenant-no-servible" });
    return {
      tenant: null,
      response: Response.json({ error: "Barbería no encontrada." }, { status: 404 }),
    };
  }

  const reservaActiva = await isFeatureEnabledForTenant(prisma, tenant.id, FEATURES.AGENDA);
  if (!reservaActiva) {
    logEvent("reservas.denegada", { motivo: "agenda-inactiva", tenantId: tenant.id });
    return {
      tenant: null,
      response: Response.json(
        { error: "Las reservas en línea no están disponibles por ahora." },
        { status: 403 },
      ),
    };
  }

  return { tenant, response: null };
}
