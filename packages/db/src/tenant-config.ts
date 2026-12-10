// Marca y contenido público por tenant (white-label, MT-2). Se guarda en `Tenant.configuracion`
// bajo las claves `vertical` / `branding` / `site`, con merge namespaced que NO pisa `loyalty` ni
// `recordatorios`. Toda escritura vuelve a pasar por los saneadores de `@barberia/core`.
import {
  isVertical,
  parseTenantPublicConfig,
  type TenantBranding,
  type TenantPublicConfig,
  type TenantSiteContent,
  type Vertical,
} from "@barberia/core";

import { Prisma, type PrismaClient } from "../generated/client/index.js";
import { withTenant } from "./tenant";

export class TenantConfigError extends Error {}

/** Lee el vertical guardado en `configuracion.vertical` (default barbería). */
export function readVertical(configuracion: unknown): Vertical {
  const root = (configuracion ?? {}) as Record<string, unknown>;
  const v = root.vertical;
  return typeof v === "string" && isVertical(v) ? v : "barberia";
}

/** Config pública (marca + contenido) de un tenant, saneada y rellenada con defaults del vertical. */
export async function getTenantPublicConfig(
  base: PrismaClient,
  tenantId: string,
): Promise<(TenantPublicConfig & { vertical: Vertical }) | null> {
  const t = await base.tenant.findUnique({
    where: { id: tenantId },
    select: { nombre: true, configuracion: true },
  });
  if (!t) return null;
  const vertical = readVertical(t.configuracion);
  return { vertical, ...parseTenantPublicConfig(t.configuracion, vertical, t.nombre) };
}

async function mergeConfig(
  base: PrismaClient,
  tenantId: string,
  mutate: (current: TenantPublicConfig, vertical: Vertical, nombre: string) => Partial<TenantPublicConfig>,
): Promise<void> {
  await withTenant(base, tenantId, async (tx) => {
    const t = await tx.tenant.findUnique({
      where: { id: tenantId },
      select: { nombre: true, configuracion: true },
    });
    if (!t) throw new TenantConfigError("Barbería no encontrada.");
    const root = (t.configuracion ?? {}) as Record<string, unknown>;
    const vertical = readVertical(t.configuracion);
    const current = parseTenantPublicConfig(t.configuracion, vertical, t.nombre);
    const patch = mutate(current, vertical, t.nombre);

    // Candidato = valores nuevos sobre los actuales; se re-sanea con parse antes de guardar.
    const candidate = {
      branding: { ...current.branding, ...(patch.branding ?? {}) },
      site: { ...current.site, ...(patch.site ?? {}) },
    };
    const clean = parseTenantPublicConfig(candidate, vertical, t.nombre);

    const next = { ...root, vertical, branding: clean.branding, site: clean.site };
    await tx.tenant.update({
      where: { id: tenantId },
      data: { configuracion: next as unknown as Prisma.InputJsonValue },
    });
  });
}

/** Actualiza la marca (merge namespaced; re-saneado). */
export function updateTenantBranding(
  base: PrismaClient,
  tenantId: string,
  branding: Partial<TenantBranding>,
): Promise<void> {
  return mergeConfig(base, tenantId, () => ({ branding: branding as TenantBranding }));
}

/** Actualiza el contenido del sitio (merge namespaced; re-saneado). */
export function updateTenantSiteContent(
  base: PrismaClient,
  tenantId: string,
  site: Partial<TenantSiteContent>,
): Promise<void> {
  return mergeConfig(base, tenantId, () => ({ site: site as TenantSiteContent }));
}
