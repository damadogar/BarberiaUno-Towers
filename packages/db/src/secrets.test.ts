import { describe, expect, it } from "vitest";

import { decryptSecret, encryptSecret, SecretError } from "./secrets";

describe("cifrado de secretos (AES-256-GCM)", () => {
  it("cifra y descifra de ida y vuelta", () => {
    const plano = "EAAG...token-de-whatsapp-123";
    const payload = encryptSecret(plano);
    expect(payload).not.toContain(plano);
    expect(decryptSecret(payload)).toBe(plano);
  });

  it("produce payloads distintos por IV aleatorio", () => {
    expect(encryptSecret("abc")).not.toBe(encryptSecret("abc"));
  });

  it("rechaza un payload manipulado (GCM detecta alteración)", () => {
    const payload = encryptSecret("secreto");
    const buf = Buffer.from(payload, "base64");
    buf[buf.length - 1] = buf[buf.length - 1]! ^ 0xff; // altera el último byte del ciphertext
    const alterado = buf.toString("base64");
    expect(() => decryptSecret(alterado)).toThrow();
  });

  it("rechaza un payload demasiado corto", () => {
    expect(() => decryptSecret(Buffer.from("x").toString("base64"))).toThrow(SecretError);
  });
});
