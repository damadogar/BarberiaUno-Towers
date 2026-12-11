import "server-only";

import { headers } from "next/headers";

import { normalizeHost } from "./host";

/**
 * Origen público de una barbería (protocolo + host) para armar enlaces que le llegan al cliente o
 * al personal (p. ej. el enlace de invitación del ADMIN). Preferencia:
 *  1) su dominio propio si está configurado;
 *  2) `<slug>.<dominio-raíz>`, donde el dominio raíz se deriva del host actual quitando su primera
 *     etiqueta (en dev, `app.localhost:3000` → `localhost:3000` → `http://<slug>.localhost:3000`).
 *
 * No incluye datos personales; el `slug`/`dominio` son públicos del negocio.
 */
export async function tenantOrigin(input: {
  slug: string;
  dominio: string | null;
}): Promise<string> {
  const h = await headers();
  const proto = (h.get("x-forwarded-proto") ?? "http").split(",")[0]!.trim();
  const host = normalizeHostWithPort(h.get("host"));

  if (input.dominio && input.dominio.trim().length > 0) {
    return `${proto}://${input.dominio.trim().toLowerCase()}`;
  }

  // Raíz = host actual sin su primera etiqueta DNS (mantiene el puerto en dev).
  const { name, port } = splitHostPort(host);
  const labels = name.split(".");
  const root = labels.length > 1 ? labels.slice(1).join(".") : name;
  // Algunos entornos (Next dev) entregan el Host sin puerto; recupéralo de BETTER_AUTH_URL para que
  // el enlace funcione en desarrollo. En producción los hosts usan el puerto por defecto (sin sufijo).
  const effectivePort = port ?? portFromEnvUrl();
  const rootWithPort = effectivePort ? `${root}:${effectivePort}` : root;
  return `${proto}://${input.slug}.${rootWithPort}`;
}

function normalizeHostWithPort(raw: string | null): string {
  return (raw ?? "localhost:3000").trim().toLowerCase();
}

function splitHostPort(host: string): { name: string; port: string | null } {
  const idx = host.lastIndexOf(":");
  if (idx === -1) return { name: normalizeHost(host), port: null };
  return { name: host.slice(0, idx), port: host.slice(idx + 1) };
}

/** Puerto de BETTER_AUTH_URL (p. ej. 3000 en dev); null si no tiene o no se puede leer. */
function portFromEnvUrl(): string | null {
  const raw = process.env.BETTER_AUTH_URL;
  if (!raw) return null;
  try {
    const u = new URL(raw);
    return u.port || null;
  } catch {
    return null;
  }
}
