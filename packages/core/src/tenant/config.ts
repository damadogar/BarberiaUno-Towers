/**
 * Contrato de marca y contenido público por tenant (white-label, MT-2 del hardening).
 * Funciones puras: tipos, validación anti-inyección y presets por vertical. Sin BD ni red.
 *
 * Persistencia: se guarda bajo `Tenant.configuracion.branding` y `Tenant.configuracion.site`
 * (merge namespaced con las demás claves — `loyalty`, `recordatorios` — sin pisarlas).
 */

// ---------------------------------------------------------------------------
// Verticales soportados (barbería / peluquería). Define textos y catálogo base.
// ---------------------------------------------------------------------------
export const VERTICALS = ["barberia", "peluqueria"] as const;
export type Vertical = (typeof VERTICALS)[number];

export function isVertical(value: string): value is Vertical {
  return (VERTICALS as readonly string[]).includes(value);
}

// ---------------------------------------------------------------------------
// Fuentes permitidas (allowlist). Solo familias ya empaquetadas en el sitio;
// evita cargar fuentes arbitrarias (rendimiento + seguridad). El token se mapea
// a la variable CSS real en el sitio público (MT-3).
// ---------------------------------------------------------------------------
export const DISPLAY_FONTS = ["marcellus", "fraunces"] as const;
export const BODY_FONTS = ["hanken", "inter"] as const;
export type DisplayFont = (typeof DISPLAY_FONTS)[number];
export type BodyFont = (typeof BODY_FONTS)[number];

// ---------------------------------------------------------------------------
// Tipos del contrato público
// ---------------------------------------------------------------------------
export interface TenantBranding {
  logoUrl: string | null;
  /** Colores CSS en formato hex (#rgb, #rrggbb, #rrggbbaa). Validados para evitar CSS-injection. */
  primaryColor: string;
  accentColor: string;
  inkColor: string;
  bgColor: string;
  fontDisplay: DisplayFont;
  fontBody: BodyFont;
}

export interface TenantSiteContent {
  /** Nombre de marca que se muestra como wordmark (héroe, login). Puede diferir del nombre legal. */
  brandName: string;
  tagline: string;
  heroTitle: string;
  heroSubtitle: string;
  ctaLabel: string;
  /** Texto plano (NO HTML): se renderiza escapado para evitar XSS. */
  aboutText: string;
  addressLine: string | null;
  phoneE164: string;
  hoursText: string;
  sundayText: string;
  seoTitle: string;
  seoDescription: string;
  ogImageUrl: string | null;
  heroImageDesktop: string | null;
  heroImageMobile: string | null;
  galleryImages: string[];
}

export interface TenantPublicConfig {
  branding: TenantBranding;
  site: TenantSiteContent;
}

// ---------------------------------------------------------------------------
// Validación / saneamiento (anti CSS-injection y XSS)
// ---------------------------------------------------------------------------
const HEX_COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

/** Devuelve el color si es un hex válido; si no, el fallback. Nunca interpola texto arbitrario en CSS. */
export function sanitizeColor(input: unknown, fallback: string): string {
  return typeof input === "string" && HEX_COLOR.test(input.trim()) ? input.trim() : fallback;
}

/** Texto plano saneado: recorta, limita longitud y elimina caracteres de control. No permite HTML. */
export function sanitizeText(input: unknown, maxLen = 2000): string {
  if (typeof input !== "string") return "";
  // eslint-disable-next-line no-control-regex
  return input.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, maxLen);
}

function pickFont<T extends string>(input: unknown, allowed: readonly T[], fallback: T): T {
  return typeof input === "string" && (allowed as readonly string[]).includes(input)
    ? (input as T)
    : fallback;
}

/** URL http(s) o ruta absoluta del propio sitio (`/images/...`); si no, null. Evita `javascript:` y demás. */
export function sanitizeUrl(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const v = input.trim();
  if (v.startsWith("/")) return v.slice(0, 500);
  if (/^https:\/\//i.test(v) || /^http:\/\//i.test(v)) return v.slice(0, 500);
  return null;
}

// ---------------------------------------------------------------------------
// Presets por vertical (defaults de marca + contenido). Datos puros.
// ---------------------------------------------------------------------------
const BRANDING_BARBERIA: TenantBranding = {
  logoUrl: null,
  primaryColor: "#b9c0c6", // platino
  accentColor: "#3f4a52", // acero/pizarra
  inkColor: "#ece4d6", // hueso cálido
  bgColor: "#0c0b0a", // carbón cálido
  fontDisplay: "marcellus",
  fontBody: "hanken",
};

const BRANDING_PELUQUERIA: TenantBranding = {
  logoUrl: null,
  primaryColor: "#c9a28a", // nude cálido
  accentColor: "#8d6b7d", // malva apagado
  inkColor: "#f3ece6", // marfil
  bgColor: "#141011", // ciruela muy oscuro
  fontDisplay: "fraunces",
  fontBody: "hanken",
};

function siteBarberia(nombre: string): TenantSiteContent {
  return {
    brandName: nombre,
    tagline: "Barbería",
    heroTitle: "El oficio\ndel buen corte",
    heroSubtitle:
      "Fades de precisión, barba a navaja y ritual de toalla caliente. Se reserva en un minuto.",
    ctaLabel: "Reservar cita",
    aboutText: "Un espacio pensado para desconectar mientras te ponen a punto.",
    addressLine: null,
    phoneE164: "",
    hoursText: "Lunes a sábado · 9:00 a.m. a 8:00 p.m.",
    sundayText: "Cerrado",
    seoTitle: `${nombre} · Barbería`,
    seoDescription: "Fades de precisión, barba a navaja y ritual de toalla caliente.",
    ogImageUrl: null,
    heroImageDesktop: null,
    heroImageMobile: null,
    galleryImages: [],
  };
}

function sitePeluqueria(nombre: string): TenantSiteContent {
  return {
    brandName: nombre,
    tagline: "Peluquería",
    heroTitle: "Tu estilo,\ncon intención",
    heroSubtitle:
      "Color, corte y tratamiento en un espacio para cuidarte. Agenda tu cita en un minuto.",
    ctaLabel: "Reservar cita",
    aboutText: "Un lugar para cuidarte con calma y salir sintiéndote tú.",
    addressLine: null,
    phoneE164: "",
    hoursText: "Lunes a sábado · 9:00 a.m. a 7:00 p.m.",
    sundayText: "Cerrado",
    seoTitle: `${nombre} · Peluquería`,
    seoDescription: "Color, corte y tratamiento con asesoría personalizada.",
    ogImageUrl: null,
    heroImageDesktop: null,
    heroImageMobile: null,
    galleryImages: [],
  };
}

/** Marca por defecto del vertical. */
export function brandingDefaults(vertical: Vertical): TenantBranding {
  return vertical === "peluqueria" ? { ...BRANDING_PELUQUERIA } : { ...BRANDING_BARBERIA };
}

/** Contenido de sitio por defecto del vertical (incluye el nombre del negocio en el SEO). */
export function siteDefaults(vertical: Vertical, nombre: string): TenantSiteContent {
  return vertical === "peluqueria" ? sitePeluqueria(nombre) : siteBarberia(nombre);
}

/** Config pública por defecto completa para un vertical + nombre. */
export function publicConfigDefaults(vertical: Vertical, nombre: string): TenantPublicConfig {
  return { branding: brandingDefaults(vertical), site: siteDefaults(vertical, nombre) };
}

// ---------------------------------------------------------------------------
// Parseo tolerante desde `Tenant.configuracion` (datos viejos/parciales → defaults)
// ---------------------------------------------------------------------------
/**
 * Lee branding+site de un blob `configuracion`, rellenando y saneando contra los defaults del
 * vertical. Tolerante a datos ausentes o malformados. `nombre` alimenta los textos SEO por defecto.
 */
export function parseTenantPublicConfig(
  configuracion: unknown,
  vertical: Vertical,
  nombre: string,
): TenantPublicConfig {
  const root = (configuracion ?? {}) as Record<string, unknown>;
  const b = (root.branding ?? {}) as Record<string, unknown>;
  const s = (root.site ?? {}) as Record<string, unknown>;
  const db = brandingDefaults(vertical);
  const ds = siteDefaults(vertical, nombre);

  const branding: TenantBranding = {
    logoUrl: sanitizeUrl(b.logoUrl),
    primaryColor: sanitizeColor(b.primaryColor, db.primaryColor),
    accentColor: sanitizeColor(b.accentColor, db.accentColor),
    inkColor: sanitizeColor(b.inkColor, db.inkColor),
    bgColor: sanitizeColor(b.bgColor, db.bgColor),
    fontDisplay: pickFont(b.fontDisplay, DISPLAY_FONTS, db.fontDisplay),
    fontBody: pickFont(b.fontBody, BODY_FONTS, db.fontBody),
  };

  const galleryRaw = Array.isArray(s.galleryImages) ? s.galleryImages : [];
  const galleryImages = galleryRaw
    .map((u) => sanitizeUrl(u))
    .filter((u): u is string => u !== null)
    .slice(0, 12);

  const site: TenantSiteContent = {
    brandName: s.brandName != null ? sanitizeText(s.brandName, 60) : ds.brandName,
    tagline: s.tagline != null ? sanitizeText(s.tagline, 60) : ds.tagline,
    heroTitle: s.heroTitle != null ? sanitizeText(s.heroTitle, 120) : ds.heroTitle,
    heroSubtitle: s.heroSubtitle != null ? sanitizeText(s.heroSubtitle, 300) : ds.heroSubtitle,
    ctaLabel: s.ctaLabel != null ? sanitizeText(s.ctaLabel, 40) : ds.ctaLabel,
    aboutText: s.aboutText != null ? sanitizeText(s.aboutText, 2000) : ds.aboutText,
    addressLine: s.addressLine != null ? sanitizeText(s.addressLine, 200) || null : ds.addressLine,
    phoneE164: typeof s.phoneE164 === "string" ? s.phoneE164.replace(/[^\d+]/g, "").slice(0, 20) : ds.phoneE164,
    hoursText: s.hoursText != null ? sanitizeText(s.hoursText, 120) : ds.hoursText,
    sundayText: s.sundayText != null ? sanitizeText(s.sundayText, 60) : ds.sundayText,
    seoTitle: s.seoTitle != null ? sanitizeText(s.seoTitle, 120) : ds.seoTitle,
    seoDescription: s.seoDescription != null ? sanitizeText(s.seoDescription, 320) : ds.seoDescription,
    ogImageUrl: sanitizeUrl(s.ogImageUrl),
    heroImageDesktop: sanitizeUrl(s.heroImageDesktop),
    heroImageMobile: sanitizeUrl(s.heroImageMobile),
    galleryImages,
  };

  return { branding, site };
}
