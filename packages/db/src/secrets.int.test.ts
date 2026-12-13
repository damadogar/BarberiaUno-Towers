import path from "node:path";
import { fileURLToPath } from "node:url";

import dotenv from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  createPrismaClient,
  deleteTenantSecret,
  getTenantIntegrationSecrets,
  getTenantSecret,
  getTenantSecretStatus,
  SECRET_KEYS,
  setTenantSecret,
} from "./index";
import type { PrismaClient } from "../generated/client/index.js";

const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, "../../../.env"), quiet: true });

const suffix = Date.now().toString();
let base: PrismaClient;
let tenantA: string;
let tenantB: string;

beforeAll(async () => {
  base = createPrismaClient();
  const a = await base.tenant.create({ data: { nombre: "Sec A", slug: `sec-a-${suffix}` } });
  const b = await base.tenant.create({ data: { nombre: "Sec B", slug: `sec-b-${suffix}` } });
  tenantA = a.id;
  tenantB = b.id;
});

afterAll(async () => {
  if (base) {
    await base.tenant.deleteMany({ where: { id: { in: [tenantA, tenantB] } } });
    await base.$disconnect();
  }
});

describe("secretos por tenant", () => {
  it("guarda cifrado, lee en claro y reporta estado sin exponer el valor", async () => {
    await setTenantSecret(base, tenantA, SECRET_KEYS.WHATSAPP_TOKEN, "token-A-secreto");
    await setTenantSecret(base, tenantA, SECRET_KEYS.WHATSAPP_APP_SECRET, "app-secret-A");

    // En la BD el valor está cifrado (no aparece en claro).
    const raw = await base.tenantSecret.findFirst({
      where: { tenantId: tenantA, clave: SECRET_KEYS.WHATSAPP_TOKEN },
      select: { payload: true },
    });
    expect(raw?.payload).toBeTruthy();
    expect(raw?.payload).not.toContain("token-A-secreto");

    expect(await getTenantSecret(base, tenantA, SECRET_KEYS.WHATSAPP_TOKEN)).toBe("token-A-secreto");

    const status = await getTenantSecretStatus(base, tenantA);
    expect(status[SECRET_KEYS.WHATSAPP_TOKEN]).toBe(true);
    expect(status[SECRET_KEYS.WHATSAPP_APP_SECRET]).toBe(true);
    expect(status[SECRET_KEYS.CLAUDE_API_KEY]).toBe(false);

    const resolved = await getTenantIntegrationSecrets(base, tenantA);
    expect(resolved.whatsappToken).toBe("token-A-secreto");
    expect(resolved.whatsappAppSecret).toBe("app-secret-A");
    expect(resolved.claudeApiKey).toBeNull();
  });

  it("aísla por tenant: B no ve los secretos de A", async () => {
    const bSecrets = await getTenantIntegrationSecrets(base, tenantB);
    expect(bSecrets.whatsappToken).toBeNull();
    expect(await getTenantSecret(base, tenantB, SECRET_KEYS.WHATSAPP_TOKEN)).toBeNull();
  });

  it("reemplaza y elimina", async () => {
    await setTenantSecret(base, tenantA, SECRET_KEYS.WHATSAPP_TOKEN, "token-A-nuevo");
    expect(await getTenantSecret(base, tenantA, SECRET_KEYS.WHATSAPP_TOKEN)).toBe("token-A-nuevo");
    await deleteTenantSecret(base, tenantA, SECRET_KEYS.WHATSAPP_TOKEN);
    expect(await getTenantSecret(base, tenantA, SECRET_KEYS.WHATSAPP_TOKEN)).toBeNull();
  });
});
