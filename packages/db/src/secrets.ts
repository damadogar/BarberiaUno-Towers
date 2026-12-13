import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

import type { PrismaClient } from "../generated/client/index.js";
import { withTenant } from "./tenant";

/**
 * Secretos por barbería (E3.0 / decisión 7.4): credenciales de integraciones (WhatsApp, Claude)
 * cifradas en reposo con **AES-256-GCM de sobre**. La llave maestra vive en `APP_ENCRYPTION_KEY`
 * (32 bytes, base64 o hex). El valor en claro nunca se almacena. La tabla es tenant-scoped (RLS).
 */

export class SecretError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SecretError";
  }
}

/**
 * Claves de secreto admitidas. El **Phone Number ID** NO va aquí: es un identificador de enrutado
 * (no secreto) y vive en `Tenant.whatsappPhoneId` (columna única, consultable por el webhook).
 */
export const SECRET_KEYS = {
  WHATSAPP_TOKEN: "whatsapp_token",
  WHATSAPP_APP_SECRET: "whatsapp_app_secret",
  CLAUDE_API_KEY: "claude_api_key",
} as const;

export type SecretKey = (typeof SECRET_KEYS)[keyof typeof SECRET_KEYS];

const ALL_KEYS: SecretKey[] = Object.values(SECRET_KEYS);

function isSecretKey(s: string): s is SecretKey {
  return (ALL_KEYS as string[]).includes(s);
}

// --- Llave maestra + cifrado -----------------------------------------------------------------

function decodeKey(raw: string): Buffer {
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, "hex");
  }
  return Buffer.from(raw, "base64");
}

let warnedDevKey = false;

function masterKey(): Buffer {
  const raw = process.env.APP_ENCRYPTION_KEY;
  if (raw && raw.trim() !== "") {
    const buf = decodeKey(raw.trim());
    if (buf.length !== 32) {
      throw new SecretError("APP_ENCRYPTION_KEY debe ser de 32 bytes (base64 o hex de 64 caracteres).");
    }
    return buf;
  }
  if ((process.env.NODE_ENV ?? "development") === "production") {
    throw new SecretError("Falta APP_ENCRYPTION_KEY en producción (no hay respaldo en prod).");
  }
  // Respaldo SOLO para desarrollo: llave derivada de BETTER_AUTH_SECRET (estable por entorno).
  if (!warnedDevKey) {
    console.warn(
      "[secrets] APP_ENCRYPTION_KEY no definida: usando llave derivada de BETTER_AUTH_SECRET (solo desarrollo).",
    );
    warnedDevKey = true;
  }
  const seed = process.env.BETTER_AUTH_SECRET ?? "dev-insecure-seed";
  return createHash("sha256").update("barberia-tenant-secret:" + seed).digest();
}

/** Cifra un valor en claro → base64( iv(12) || authTag(16) || ciphertext ). */
export function encryptSecret(plain: string): string {
  const key = masterKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, ct]).toString("base64");
}

/** Descifra un payload producido por `encryptSecret`. Lanza si está corrupto o con otra llave. */
export function decryptSecret(payload: string): string {
  const key = masterKey();
  const buf = Buffer.from(payload, "base64");
  if (buf.length < 12 + 16 + 1) {
    throw new SecretError("Secreto cifrado inválido.");
  }
  const iv = buf.subarray(0, 12);
  const tag = buf.subarray(12, 28);
  const ct = buf.subarray(28);
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]).toString("utf8");
}

// --- CRUD por tenant (RLS) -------------------------------------------------------------------

/** Guarda (o reemplaza) un secreto del tenant. El valor se cifra antes de persistir. */
export function setTenantSecret(
  base: PrismaClient,
  tenantId: string,
  clave: SecretKey,
  valorPlano: string,
): Promise<{ ok: true }> {
  if (!isSecretKey(clave)) {
    throw new SecretError(`Clave de secreto no admitida: ${clave}`);
  }
  const valor = valorPlano.trim();
  if (valor === "") {
    throw new SecretError("El valor del secreto no puede estar vacío.");
  }
  const payload = encryptSecret(valor);
  return withTenant(base, tenantId, async (tx) => {
    const existing = await tx.tenantSecret.findFirst({ where: { tenantId, clave } });
    if (existing) {
      await tx.tenantSecret.update({ where: { id: existing.id }, data: { payload } });
    } else {
      await tx.tenantSecret.create({ data: { tenantId, clave, payload } });
    }
    return { ok: true as const };
  });
}

/** Elimina un secreto del tenant (idempotente). */
export function deleteTenantSecret(
  base: PrismaClient,
  tenantId: string,
  clave: SecretKey,
): Promise<{ ok: true }> {
  return withTenant(base, tenantId, async (tx) => {
    await tx.tenantSecret.deleteMany({ where: { tenantId, clave } });
    return { ok: true as const };
  });
}

/** Devuelve el valor en claro de un secreto, o null si no está configurado. */
export function getTenantSecret(
  base: PrismaClient,
  tenantId: string,
  clave: SecretKey,
): Promise<string | null> {
  return withTenant(base, tenantId, async (tx) => {
    const row = await tx.tenantSecret.findFirst({ where: { tenantId, clave } });
    return row ? decryptSecret(row.payload) : null;
  });
}

/** Qué claves están configuradas (para la UI). NUNCA devuelve los valores. */
export function getTenantSecretStatus(
  base: PrismaClient,
  tenantId: string,
): Promise<Record<SecretKey, boolean>> {
  return withTenant(base, tenantId, async (tx) => {
    const rows = await tx.tenantSecret.findMany({ where: { tenantId }, select: { clave: true } });
    const set = new Set(rows.map((r) => r.clave));
    const status = {} as Record<SecretKey, boolean>;
    for (const k of ALL_KEYS) status[k] = set.has(k);
    return status;
  });
}

export interface TenantIntegrationSecrets {
  whatsappToken: string | null;
  whatsappAppSecret: string | null;
  claudeApiKey: string | null;
}

/** Resuelve los secretos de integración del tenant (descifrados) para construir proveedores. */
export function getTenantIntegrationSecrets(
  base: PrismaClient,
  tenantId: string,
): Promise<TenantIntegrationSecrets> {
  return withTenant(base, tenantId, async (tx) => {
    const rows = await tx.tenantSecret.findMany({ where: { tenantId } });
    const map = new Map(rows.map((r) => [r.clave, r.payload]));
    const get = (k: SecretKey): string | null => {
      const p = map.get(k);
      return p ? decryptSecret(p) : null;
    };
    return {
      whatsappToken: get(SECRET_KEYS.WHATSAPP_TOKEN),
      whatsappAppSecret: get(SECRET_KEYS.WHATSAPP_APP_SECRET),
      claudeApiKey: get(SECRET_KEYS.CLAUDE_API_KEY),
    };
  });
}
