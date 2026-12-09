import "server-only";

import { resolveTenantByHost } from "@barberia/db";
import { headers } from "next/headers";

import { prisma } from "./prisma";

/**
 * Resuelve la barbería de la petición por el host (dominio propio o subdominio = slug).
 * En desarrollo (localhost no tiene subdominio) admite un `slug` explícito como respaldo.
 */
export async function resolveRequestTenant(devSlug?: string | null) {
  const host = (await headers()).get("host") ?? "";
  const byHost = await resolveTenantByHost(prisma, host);
  if (byHost) {
    return byHost;
  }
  if (process.env.NODE_ENV !== "production" && devSlug) {
    return prisma.tenant.findUnique({ where: { slug: devSlug } });
  }
  return null;
}
