import { describe, expect, it } from "vitest";

import {
  parseTenantPublicConfig,
  publicConfigDefaults,
  sanitizeColor,
  sanitizeText,
  sanitizeUrl,
} from "./config";

describe("sanitizeColor (anti CSS-injection)", () => {
  it("acepta hex válidos", () => {
    expect(sanitizeColor("#fff", "#000")).toBe("#fff");
    expect(sanitizeColor("#AABBCC", "#000")).toBe("#AABBCC");
    expect(sanitizeColor("#11223344", "#000")).toBe("#11223344");
  });
  it("rechaza valores no-hex y devuelve el fallback", () => {
    expect(sanitizeColor("red", "#000")).toBe("#000");
    expect(sanitizeColor("#000; } body{display:none}", "#123456")).toBe("#123456");
    expect(sanitizeColor(123, "#123456")).toBe("#123456");
    expect(sanitizeColor(undefined, "#123456")).toBe("#123456");
  });
});

describe("sanitizeText (anti-XSS: texto plano)", () => {
  it("recorta y limita longitud", () => {
    expect(sanitizeText("  hola  ")).toBe("hola");
    expect(sanitizeText("a".repeat(5000), 10)).toHaveLength(10);
  });
  it("no es HTML: el contenido se conserva como texto (se escapa al render)", () => {
    // sanitizeText no interpreta HTML; solo limpia control chars. El escape ocurre en React.
    expect(sanitizeText("<b>x</b>")).toBe("<b>x</b>");
  });
  it("elimina caracteres de control", () => {
    expect(sanitizeText("a\u0000b\u001fc")).toBe("a b c");
  });
});

describe("sanitizeUrl", () => {
  it("acepta rutas propias y http(s)", () => {
    expect(sanitizeUrl("/images/x.jpg")).toBe("/images/x.jpg");
    expect(sanitizeUrl("https://cdn.example.com/a.png")).toBe("https://cdn.example.com/a.png");
  });
  it("rechaza esquemas peligrosos", () => {
    expect(sanitizeUrl("javascript:alert(1)")).toBeNull();
    expect(sanitizeUrl("data:text/html,x")).toBeNull();
    expect(sanitizeUrl(42)).toBeNull();
  });
});

describe("presets por vertical", () => {
  it("barbería y peluquería tienen marca y textos distintos", () => {
    const barberia = publicConfigDefaults("barberia", "Mi Barbería");
    const peluqueria = publicConfigDefaults("peluqueria", "Mi Salón");
    expect(barberia.site.tagline).toBe("Barbería");
    expect(peluqueria.site.tagline).toBe("Peluquería");
    expect(barberia.branding.primaryColor).not.toBe(peluqueria.branding.primaryColor);
    expect(barberia.site.seoTitle).toContain("Mi Barbería");
  });
});

describe("parseTenantPublicConfig (tolerante + merge)", () => {
  it("rellena con defaults del vertical cuando falta todo", () => {
    const cfg = parseTenantPublicConfig(undefined, "barberia", "Demo");
    expect(cfg.branding.fontDisplay).toBe("marcellus");
    expect(cfg.site.tagline).toBe("Barbería");
  });

  it("respeta valores guardados y sanea los inválidos", () => {
    const cfg = parseTenantPublicConfig(
      {
        branding: { primaryColor: "#123456", fontDisplay: "no-existe", logoUrl: "javascript:x" },
        site: { heroTitle: "Hola", galleryImages: ["/a.jpg", "javascript:x", "/b.jpg"] },
      },
      "barberia",
      "Demo",
    );
    expect(cfg.branding.primaryColor).toBe("#123456");
    expect(cfg.branding.fontDisplay).toBe("marcellus"); // fuente inválida → fallback
    expect(cfg.branding.logoUrl).toBeNull(); // url peligrosa → null
    expect(cfg.site.heroTitle).toBe("Hola");
    expect(cfg.site.galleryImages).toEqual(["/a.jpg", "/b.jpg"]); // filtra la peligrosa
  });

  it("limpia el teléfono a dígitos y +", () => {
    const cfg = parseTenantPublicConfig(
      { site: { phoneE164: "+57 (300) 123-4567" } },
      "barberia",
      "Demo",
    );
    expect(cfg.site.phoneE164).toBe("+573001234567");
  });
});
