import { describe, expect, it } from "vitest";

import {
  INVITE_TTL_HOURS,
  hashInviteToken,
  inviteExpiry,
  newInviteToken,
  newTempPassword,
} from "./staff-invites";

describe("hashInviteToken", () => {
  it("es determinista y produce 64 hex (SHA-256)", () => {
    const raw = "un-token-cualquiera";
    expect(hashInviteToken(raw)).toBe(hashInviteToken(raw));
    expect(hashInviteToken(raw)).toMatch(/^[0-9a-f]{64}$/);
  });

  it("ignora espacios alrededor (trim) pero distingue tokens distintos", () => {
    expect(hashInviteToken("  abc  ")).toBe(hashInviteToken("abc"));
    expect(hashInviteToken("abc")).not.toBe(hashInviteToken("abd"));
  });
});

describe("newInviteToken", () => {
  it("es url-safe, largo y único entre llamadas", () => {
    const a = newInviteToken();
    const b = newInviteToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(a.length).toBeGreaterThanOrEqual(32);
    expect(a).not.toBe(b);
  });
});

describe("newTempPassword", () => {
  it("tiene 15 caracteres, incluye un símbolo y evita caracteres ambiguos", () => {
    for (let i = 0; i < 50; i++) {
      const p = newTempPassword();
      expect(p).toHaveLength(15);
      expect(p).toMatch(/[#$%&*?]/); // al menos un símbolo
      expect(p).not.toMatch(/[0O1lI]/); // sin ambiguos
    }
  });
});

describe("inviteExpiry", () => {
  it("vence 72 h después del instante dado", () => {
    const from = new Date("2026-01-01T00:00:00.000Z");
    const exp = inviteExpiry(from);
    expect(exp.getTime() - from.getTime()).toBe(INVITE_TTL_HOURS * 3_600_000);
    expect(INVITE_TTL_HOURS).toBe(72);
  });
});
