import { describe, expect, it } from "vitest";

import { isReservedSlug, normalizeHostname, tenantHostLookup } from "./host";

describe("normalizeHostname", () => {
  it("baja a minúsculas y quita puerto, espacios y punto final", () => {
    expect(normalizeHostname("  Demo.LOCALHOST:3000 ")).toBe("demo.localhost");
    expect(normalizeHostname("midominio.com.")).toBe("midominio.com");
    expect(normalizeHostname(null)).toBe("");
    expect(normalizeHostname(undefined)).toBe("");
  });
});

describe("isReservedSlug", () => {
  it("reconoce reservados sin importar mayúsculas/espacios", () => {
    expect(isReservedSlug("app")).toBe(true);
    expect(isReservedSlug(" WWW ")).toBe(true);
    expect(isReservedSlug("api")).toBe(true);
    expect(isReservedSlug("barberia-demo")).toBe(false);
  });
});

describe("tenantHostLookup", () => {
  const platformHosts = ["app.localhost", "app.midominio.com"];

  it("marca los hosts de plataforma como platform (no tenant)", () => {
    expect(tenantHostLookup("app.localhost:3000", { platformHosts })).toEqual({ kind: "platform" });
    expect(tenantHostLookup("APP.midominio.com", { platformHosts })).toEqual({ kind: "platform" });
    // www delante del host de plataforma también es plataforma
    expect(tenantHostLookup("www.app.midominio.com", { platformHosts })).toEqual({
      kind: "platform",
    });
  });

  it("deriva dominio y slug de un host de tenant", () => {
    expect(tenantHostLookup("barberia-demo.midominio.com", { platformHosts })).toEqual({
      kind: "tenant",
      domain: "barberia-demo.midominio.com",
      slug: "barberia-demo",
    });
    expect(tenantHostLookup("demo.localhost:3000", { platformHosts })).toEqual({
      kind: "tenant",
      domain: "demo.localhost",
      slug: "demo",
    });
  });

  it("trata www. como alias del dominio raíz (no un tenant 'www')", () => {
    expect(tenantHostLookup("www.midominio.com", { platformHosts })).toEqual({
      kind: "tenant",
      domain: "midominio.com",
      slug: "midominio",
    });
    // dominio propio con www: se busca por el dominio sin www
    expect(tenantHostLookup("www.barberia-centro.com", { platformHosts })).toEqual({
      kind: "tenant",
      domain: "barberia-centro.com",
      slug: "barberia-centro",
    });
  });

  it("rechaza host vacío o con slug reservado", () => {
    expect(tenantHostLookup("", { platformHosts })).toEqual({ kind: "invalid" });
    expect(tenantHostLookup("api.midominio.com", { platformHosts })).toEqual({ kind: "invalid" });
    expect(tenantHostLookup("admin.midominio.com", { platformHosts })).toEqual({ kind: "invalid" });
  });

  it("funciona sin lista de hosts de plataforma (todo host válido es tenant)", () => {
    expect(tenantHostLookup("demo.localhost")).toEqual({
      kind: "tenant",
      domain: "demo.localhost",
      slug: "demo",
    });
  });
});
