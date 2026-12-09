import { createHash, randomInt } from "node:crypto";

import type { PrismaClient } from "../generated/client/index.js";
import { withTenant } from "./tenant";

/** Minutos de vigencia de un código de verificación. */
export const CODE_TTL_MIN = 10;
/** Intentos máximos antes de invalidar un código. */
export const MAX_ATTEMPTS = 5;

function hashCode(celular: string, code: string): string {
  // El código nunca se guarda en claro; se liga al celular para que un hash no sirva para otro.
  return createHash("sha256").update(`${celular}:${code}`).digest("hex");
}

export interface RequestedVerification {
  /** Código en claro: solo para que el emisor (WhatsApp o stub de dev) lo envíe. No exponer al cliente. */
  code: string;
  expiraEn: Date;
}

/**
 * Genera y guarda un código de verificación de 6 dígitos para un celular, invalidando los
 * anteriores sin consumir. Devuelve el código en claro para que la capa web lo envíe por su canal.
 */
export function requestPhoneVerification(
  base: PrismaClient,
  tenantId: string,
  celular: string,
): Promise<RequestedVerification> {
  return withTenant(base, tenantId, async (tx) => {
    await tx.phoneVerification.deleteMany({ where: { celular, consumido: false } });
    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    const expiraEn = new Date(Date.now() + CODE_TTL_MIN * 60_000);
    await tx.phoneVerification.create({
      data: { tenantId, celular, codigoHash: hashCode(celular, code), expiraEn },
    });
    return { code, expiraEn };
  });
}

/**
 * Verifica un código contra el celular: cuenta intentos, respeta vencimiento y lo marca consumido
 * si acierta. Devuelve `true` solo cuando el código es válido y vigente.
 */
export function verifyPhoneCode(
  base: PrismaClient,
  tenantId: string,
  celular: string,
  code: string,
): Promise<boolean> {
  return withTenant(base, tenantId, async (tx) => {
    const record = await tx.phoneVerification.findFirst({
      where: { celular, consumido: false },
      orderBy: { createdAt: "desc" },
    });
    if (!record || record.expiraEn.getTime() < Date.now()) {
      return false;
    }
    if (record.intentos >= MAX_ATTEMPTS) {
      await tx.phoneVerification.update({ where: { id: record.id }, data: { consumido: true } });
      return false;
    }
    const ok = record.codigoHash === hashCode(celular, code);
    await tx.phoneVerification.update({
      where: { id: record.id },
      data: ok ? { consumido: true } : { intentos: { increment: 1 } },
    });
    return ok;
  });
}
