/**
 * Resolución de tenant por host y slugs reservados (MT-7.1 del hardening multi-tenant).
 * Funciones puras, sin BD ni red: deciden, a partir de un host, si corresponde a la plataforma,
 * a un tenant (con su dominio y slug candidatos) o a nada servible.
 *
 * Reglas:
 * - normalizar el host (minúsculas, sin puerto, sin punto final);
 * - `www.` es alias del dominio raíz, no un tenant → se quita antes de derivar el slug;
 * - un host de plataforma (donde opera el SUPERADMIN) nunca es un tenant;
 * - la primera etiqueta DNS es el slug candidato;
 * - un slug reservado (colisiona con infraestructura/rutas) nunca puede ser un tenant.
 */

/** Slugs que no pueden pertenecer a un tenant (infra, rutas, hosts de plataforma). */
export const RESERVED_SLUGS: ReadonlySet<string> = new Set([
  "www",
  "app",
  "api",
  "admin",
  "panel",
  "login",
  "status",
  "static",
  "assets",
  "cdn",
  "mail",
  "ftp",
  "root",
  "help",
  "support",
  "docs",
  "blog",
  "dev",
  "staging",
  "test",
  "demo-plataforma",
]);

/** ¿El slug está reservado y por tanto no puede ser un tenant? */
export function isReservedSlug(slug: string): boolean {
  return RESERVED_SLUGS.has(slug.trim().toLowerCase());
}

/** Normaliza un hostname: minúsculas, sin puerto, sin espacios, sin punto final. */
export function normalizeHostname(host: string | null | undefined): string {
  const lowered = (host ?? "").trim().toLowerCase();
  const noPort = lowered.split(":")[0] ?? "";
  return noPort.replace(/\.$/, "");
}

/** Resultado de interpretar un host. */
export type TenantHostLookup =
  | { kind: "platform" }
  | { kind: "invalid" }
  | { kind: "tenant"; domain: string; slug: string };

/**
 * Interpreta un host para la resolución de tenant.
 * - `platform`: es un host de plataforma (SUPERADMIN), no un tenant;
 * - `invalid`: host vacío o cuyo slug es reservado → no se resuelve a ningún tenant;
 * - `tenant`: trae el `domain` (host sin `www.`, para buscar por dominio propio) y el `slug`
 *   (primera etiqueta, para buscar por slug).
 */
export function tenantHostLookup(
  host: string | null | undefined,
  opts?: { platformHosts?: readonly string[] },
): TenantHostLookup {
  const hostname = normalizeHostname(host);
  if (!hostname) {
    return { kind: "invalid" };
  }
  const platform = (opts?.platformHosts ?? []).map((h) => normalizeHostname(h)).filter(Boolean);
  const bare = hostname.startsWith("www.") ? hostname.slice(4) : hostname;
  if (platform.includes(hostname) || platform.includes(bare)) {
    return { kind: "platform" };
  }
  const slug = bare.split(".")[0] ?? "";
  if (!slug || isReservedSlug(slug)) {
    return { kind: "invalid" };
  }
  return { kind: "tenant", domain: bare, slug };
}
