import "server-only";

import { isDevTenantFallbackAllowed, isTenantServable } from "@barberia/core";
import { resolveTenantByHost } from "@barberia/db";
import { headers } from "next/headers";

import { platformHosts } from "./host";
import { prisma } from "./prisma";

/**
 * Resuelve la barbería de la petición por el host (dominio propio o subdominio = slug).
 * En desarrollo (localhost no tiene subdominio) admite un `slug` explícito como respaldo;
 * en producción ese respaldo se ignora y el tenant se resuelve ÚNICAMENTE por host.
 */
export async function resolveRequestTenant(devSlug?: string | null) {
  const host = (await headers()).get("host") ?? "";
  const byHost = await resolveTenantByHost(prisma, host, { platformHosts: platformHosts() });
  if (byHost) {
    return byHost;
  }
  if (devSlug && isDevTenantFallbackAllowed(process.env.NODE_ENV)) {
    return prisma.tenant.findUnique({ where: { slug: devSlug } });
  }
  return null;
}

/**
 * Igual que `resolveRequestTenant`, pero devuelve la barbería solo si es **servible**
 * (`Tenant.activo === true`). Un tenant apagado por el SUPERADMIN se trata como inexistente
 * para la web pública y la API (MT-1). El estado de la suscripción NO se evalúa aquí: solo apaga
 * módulos (p. ej. la reserva), no la visibilidad del sitio.
 */
export async function resolveServableRequestTenant(devSlug?: string | null) {
  const tenant = await resolveRequestTenant(devSlug);
  if (!tenant || !isTenantServable(tenant)) {
    return null;
  }
  return tenant;
}
