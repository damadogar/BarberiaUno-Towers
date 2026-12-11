import "server-only";

import type { DisplayFont, BodyFont, TenantPublicConfig, Vertical } from "@barberia/core";
import { getTenantPublicConfig } from "@barberia/db";
import { cache } from "react";

import { prisma } from "./prisma";
import { resolveServableRequestTenant } from "./tenant";

type ResolvedTenant = NonNullable<Awaited<ReturnType<typeof resolveServableRequestTenant>>>;

export interface PublicContext {
  tenant: ResolvedTenant;
  config: TenantPublicConfig & { vertical: Vertical };
}

/**
 * Resuelve el tenant servible y su configuración pública UNA vez por request (React cache),
 * para que layout y página no consulten dos veces. Devuelve null si no hay tenant servible.
 */
export const getPublicContext = cache(async (): Promise<PublicContext | null> => {
  const tenant = await resolveServableRequestTenant(process.env.DEV_TENANT_SLUG);
  if (!tenant) return null;
  const config = await getTenantPublicConfig(prisma, tenant.id);
  if (!config) return null;
  return { tenant, config };
});

/** Mapea el token de fuente del contrato a la variable CSS cargada por next/font en el layout raíz. */
const FONT_VAR: Record<DisplayFont | BodyFont, string> = {
  marcellus: "--font-marcellus",
  fraunces: "--font-fraunces",
  hanken: "--font-hanken",
  inter: "--font-inter",
};

const cssUrl = (u: string | null): string => (u ? `url("${u}")` : "none");

/** Variables CSS inline para tematizar `.site` por tenant (colores, fuentes e imágenes de fondo). */
export function siteThemeVars(config: TenantPublicConfig): Record<string, string> {
  const b = config.branding;
  const s = config.site;
  return {
    "--bg": b.bgColor,
    "--gold": b.primaryColor,
    "--oxblood": b.accentColor,
    "--bone": b.inkColor,
    "--site-display": `var(${FONT_VAR[b.fontDisplay]})`,
    "--site-body": `var(${FONT_VAR[b.fontBody]})`,
    "--hero-desk": cssUrl(s.heroImageDesktop),
    "--hero-mob": cssUrl(s.heroImageMobile),
    "--fachada": cssUrl(s.ogImageUrl ?? s.heroImageDesktop),
  };
}

/** Imágenes del fondo cinematográfico, armadas desde la config (héroe + galería + OG), sin vacíos ni duplicados. */
export function cineImages(config: TenantPublicConfig): string[] {
  const all = [
    config.site.heroImageDesktop,
    ...config.site.galleryImages,
    config.site.ogImageUrl,
  ].filter((x): x is string => Boolean(x));
  return [...new Set(all)];
}
