"use client";

import {
  BODY_FONTS,
  DISPLAY_FONTS,
  type BodyFont,
  type DisplayFont,
  type TenantBranding,
  type TenantPublicConfig,
  type TenantSiteContent,
} from "@barberia/core";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Button, Card, CardContent, CardHeader, CardTitle, Input } from "@/components/ui";

type ActionResult = { ok: true } | { ok: false; error: string };

const DISPLAY_FONT_LABEL: Record<DisplayFont, string> = {
  marcellus: "Marcellus",
  fraunces: "Fraunces",
};
const BODY_FONT_LABEL: Record<BodyFont, string> = {
  hanken: "Hanken Grotesk",
  inter: "Inter",
};

function Saved({ msg }: { msg: { ok: boolean; text: string } | null }) {
  if (!msg) return null;
  return <span style={{ fontSize: 13, color: msg.ok ? "#3f9d6b" : "var(--vino)" }}>{msg.text}</span>;
}

export function TenantConfigForm({
  config,
  saveBranding,
  saveSite,
}: {
  config: TenantPublicConfig;
  saveBranding: (branding: Partial<TenantBranding>) => Promise<ActionResult>;
  saveSite: (site: Partial<TenantSiteContent>) => Promise<ActionResult>;
}) {
  return (
    <div className="flex flex-col gap-6">
      <BrandingCard branding={config.branding} save={saveBranding} />
      <SiteCard site={config.site} save={saveSite} />
    </div>
  );
}

function BrandingCard({
  branding,
  save,
}: {
  branding: TenantBranding;
  save: (b: Partial<TenantBranding>) => Promise<ActionResult>;
}) {
  const router = useRouter();
  const [logoUrl, setLogoUrl] = useState(branding.logoUrl ?? "");
  const [primaryColor, setPrimaryColor] = useState(branding.primaryColor);
  const [accentColor, setAccentColor] = useState(branding.accentColor);
  const [inkColor, setInkColor] = useState(branding.inkColor);
  const [bgColor, setBgColor] = useState(branding.bgColor);
  const [fontDisplay, setFontDisplay] = useState<DisplayFont>(branding.fontDisplay);
  const [fontBody, setFontBody] = useState<BodyFont>(branding.fontBody);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  function guardar() {
    setMsg(null);
    start(async () => {
      const r = await save({
        logoUrl: logoUrl.trim() ? logoUrl.trim() : null,
        primaryColor,
        accentColor,
        inkColor,
        bgColor,
        fontDisplay,
        fontBody,
      });
      if (r.ok) {
        setMsg({ ok: true, text: "Marca actualizada." });
        router.refresh();
      } else setMsg({ ok: false, text: r.error });
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Marca</CardTitle>
        <span className="staff-muted" style={{ fontSize: 13 }}>
          Colores, tipografía y logo del sitio público
        </span>
      </CardHeader>
      <CardContent>
        <div className="flex flex-wrap items-end gap-4">
          <ColorField label="Color principal" value={primaryColor} onChange={setPrimaryColor} />
          <ColorField label="Acento" value={accentColor} onChange={setAccentColor} />
          <ColorField label="Texto" value={inkColor} onChange={setInkColor} />
          <ColorField label="Fondo" value={bgColor} onChange={setBgColor} />
          <label className="staff-field" style={{ minWidth: 180 }}>
            <span className="staff-label">Tipografía de títulos</span>
            <select
              className="staff-input"
              value={fontDisplay}
              onChange={(e) => setFontDisplay(e.target.value as DisplayFont)}
            >
              {DISPLAY_FONTS.map((f) => (
                <option key={f} value={f}>
                  {DISPLAY_FONT_LABEL[f]}
                </option>
              ))}
            </select>
          </label>
          <label className="staff-field" style={{ minWidth: 180 }}>
            <span className="staff-label">Tipografía de texto</span>
            <select
              className="staff-input"
              value={fontBody}
              onChange={(e) => setFontBody(e.target.value as BodyFont)}
            >
              {BODY_FONTS.map((f) => (
                <option key={f} value={f}>
                  {BODY_FONT_LABEL[f]}
                </option>
              ))}
            </select>
          </label>
          <label className="staff-field" style={{ minWidth: 260, flex: 1 }}>
            <span className="staff-label">Logo (URL, opcional)</span>
            <Input
              value={logoUrl}
              onChange={(e) => setLogoUrl(e.target.value)}
              placeholder="/images/logo.png o https://…"
            />
          </label>
        </div>
        <div className="mt-4 flex items-center gap-3">
          <Button onClick={guardar} disabled={pending}>
            {pending ? "Guardando…" : "Guardar marca"}
          </Button>
          <Saved msg={msg} />
        </div>
      </CardContent>
    </Card>
  );
}

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="staff-field" style={{ minWidth: 92 }}>
      <span className="staff-label">{label}</span>
      <span className="flex items-center gap-2">
        <input
          type="color"
          value={value.length === 7 ? value : "#000000"}
          onChange={(e) => onChange(e.target.value)}
          style={{
            width: 36,
            height: 36,
            padding: 0,
            border: "1px solid var(--line)",
            borderRadius: 6,
            background: "transparent",
            cursor: "pointer",
          }}
          aria-label={label}
        />
        <Input value={value} onChange={(e) => onChange(e.target.value)} style={{ width: 92 }} />
      </span>
    </label>
  );
}

function SiteCard({
  site,
  save,
}: {
  site: TenantSiteContent;
  save: (s: Partial<TenantSiteContent>) => Promise<ActionResult>;
}) {
  const router = useRouter();
  const [f, setF] = useState({
    brandName: site.brandName,
    tagline: site.tagline,
    heroTitle: site.heroTitle,
    heroSubtitle: site.heroSubtitle,
    ctaLabel: site.ctaLabel,
    aboutText: site.aboutText,
    addressLine: site.addressLine ?? "",
    phoneE164: site.phoneE164,
    hoursText: site.hoursText,
    sundayText: site.sundayText,
    seoTitle: site.seoTitle,
    seoDescription: site.seoDescription,
    ogImageUrl: site.ogImageUrl ?? "",
    heroImageDesktop: site.heroImageDesktop ?? "",
    heroImageMobile: site.heroImageMobile ?? "",
    gallery: site.galleryImages.join("\n"),
  });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  function set<K extends keyof typeof f>(k: K, v: (typeof f)[K]) {
    setF((prev) => ({ ...prev, [k]: v }));
  }

  function guardar() {
    setMsg(null);
    start(async () => {
      const r = await save({
        brandName: f.brandName,
        tagline: f.tagline,
        heroTitle: f.heroTitle,
        heroSubtitle: f.heroSubtitle,
        ctaLabel: f.ctaLabel,
        aboutText: f.aboutText,
        addressLine: f.addressLine.trim() ? f.addressLine.trim() : null,
        phoneE164: f.phoneE164,
        hoursText: f.hoursText,
        sundayText: f.sundayText,
        seoTitle: f.seoTitle,
        seoDescription: f.seoDescription,
        ogImageUrl: f.ogImageUrl.trim() ? f.ogImageUrl.trim() : null,
        heroImageDesktop: f.heroImageDesktop.trim() ? f.heroImageDesktop.trim() : null,
        heroImageMobile: f.heroImageMobile.trim() ? f.heroImageMobile.trim() : null,
        galleryImages: f.gallery
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean),
      });
      if (r.ok) {
        setMsg({ ok: true, text: "Contenido actualizado." });
        router.refresh();
      } else setMsg({ ok: false, text: r.error });
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Contenido del sitio</CardTitle>
        <span className="staff-muted" style={{ fontSize: 13 }}>
          Textos, contacto, horarios e imágenes
        </span>
      </CardHeader>
      <CardContent>
        <div className="flex flex-col gap-4" style={{ maxWidth: 760 }}>
          <div className="flex flex-wrap gap-3">
            <Field label="Nombre de marca (wordmark)" minW={200}>
              <Input value={f.brandName} onChange={(e) => set("brandName", e.target.value)} />
            </Field>
            <Field label="Lema (tagline)" minW={180}>
              <Input value={f.tagline} onChange={(e) => set("tagline", e.target.value)} />
            </Field>
            <Field label="Texto del botón" minW={160}>
              <Input value={f.ctaLabel} onChange={(e) => set("ctaLabel", e.target.value)} />
            </Field>
          </div>
          <Field label="Título principal (una línea por renglón)">
            <textarea
              className="staff-input"
              rows={2}
              value={f.heroTitle}
              onChange={(e) => set("heroTitle", e.target.value)}
            />
          </Field>
          <Field label="Subtítulo principal">
            <textarea
              className="staff-input"
              rows={2}
              value={f.heroSubtitle}
              onChange={(e) => set("heroSubtitle", e.target.value)}
            />
          </Field>
          <Field label="Sobre el lugar">
            <textarea
              className="staff-input"
              rows={3}
              value={f.aboutText}
              onChange={(e) => set("aboutText", e.target.value)}
            />
          </Field>
          <div className="flex flex-wrap gap-3">
            <Field label="Dirección" minW={240}>
              <Input value={f.addressLine} onChange={(e) => set("addressLine", e.target.value)} />
            </Field>
            <Field label="WhatsApp (E.164)" minW={180}>
              <Input
                value={f.phoneE164}
                onChange={(e) => set("phoneE164", e.target.value)}
                placeholder="573001234567"
              />
            </Field>
          </div>
          <div className="flex flex-wrap gap-3">
            <Field label="Horario (lun–sáb)" minW={240}>
              <Input value={f.hoursText} onChange={(e) => set("hoursText", e.target.value)} />
            </Field>
            <Field label="Domingo" minW={160}>
              <Input value={f.sundayText} onChange={(e) => set("sundayText", e.target.value)} />
            </Field>
          </div>
          <div className="flex flex-wrap gap-3">
            <Field label="Imagen héroe (escritorio)" minW={240}>
              <Input
                value={f.heroImageDesktop}
                onChange={(e) => set("heroImageDesktop", e.target.value)}
                placeholder="/images/hero-16x9.jpg"
              />
            </Field>
            <Field label="Imagen héroe (celular)" minW={240}>
              <Input
                value={f.heroImageMobile}
                onChange={(e) => set("heroImageMobile", e.target.value)}
                placeholder="/images/hero-9x16.jpg"
              />
            </Field>
          </div>
          <Field label="Galería (una URL por renglón)">
            <textarea
              className="staff-input"
              rows={3}
              value={f.gallery}
              onChange={(e) => set("gallery", e.target.value)}
              placeholder="/images/interior-01.jpg"
            />
          </Field>
          <div className="flex flex-wrap gap-3">
            <Field label="Título SEO" minW={240}>
              <Input value={f.seoTitle} onChange={(e) => set("seoTitle", e.target.value)} />
            </Field>
            <Field label="Imagen para compartir (OG)" minW={240}>
              <Input value={f.ogImageUrl} onChange={(e) => set("ogImageUrl", e.target.value)} />
            </Field>
          </div>
          <Field label="Descripción SEO">
            <textarea
              className="staff-input"
              rows={2}
              value={f.seoDescription}
              onChange={(e) => set("seoDescription", e.target.value)}
            />
          </Field>
          <div className="flex items-center gap-3">
            <Button onClick={guardar} disabled={pending}>
              {pending ? "Guardando…" : "Guardar contenido"}
            </Button>
            <Saved msg={msg} />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function Field({
  label,
  minW,
  children,
}: {
  label: string;
  minW?: number;
  children: React.ReactNode;
}) {
  return (
    <label className="staff-field" style={{ minWidth: minW, flex: minW ? 1 : undefined }}>
      <span className="staff-label">{label}</span>
      {children}
    </label>
  );
}
