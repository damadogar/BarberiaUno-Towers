import "server-only";

import { headers } from "next/headers";

/** Normaliza un host: minúsculas, sin puerto ni espacios. */
export function normalizeHost(host: string | null | undefined): string {
  return (host ?? "").split(":")[0]?.trim().toLowerCase() ?? "";
}

/**
 * Hosts de plataforma (donde opera el SUPERADMIN). Se leen de `PLATFORM_HOSTS`
 * (coma-separado). En desarrollo, si no se define, se asume `app.localhost` para no
 * romper el flujo local. En producción, sin configurar, no hay host de plataforma.
 */
export function platformHosts(): string[] {
  const raw =
    process.env.PLATFORM_HOSTS ??
    (process.env.NODE_ENV !== "production" ? "app.localhost" : "");
  return raw
    .split(",")
    .map((h) => normalizeHost(h))
    .filter((h) => h.length > 0);
}

/** ¿El host dado es un host de plataforma? */
export function isPlatformHost(host: string | null | undefined): boolean {
  const h = normalizeHost(host);
  return h.length > 0 && platformHosts().includes(h);
}

/** Host de la petición actual (normalizado). */
export async function currentHost(): Promise<string> {
  return normalizeHost((await headers()).get("host"));
}
