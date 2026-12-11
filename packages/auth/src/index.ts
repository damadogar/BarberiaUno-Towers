import type { PrismaClient } from "@barberia/db";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";

export * from "./guards";

export interface CreateAuthOptions {
  /** Secreto de firma; por defecto `process.env.BETTER_AUTH_SECRET`. */
  secret?: string;
  /** URL base de la app; por defecto `process.env.BETTER_AUTH_URL`. */
  baseURL?: string;
  /** Orígenes de confianza (CSRF). Por defecto, desde `BETTER_AUTH_TRUSTED_ORIGINS`. */
  trustedOrigins?: string[];
}

/**
 * Orígenes de confianza para el login multi-host (cada barbería en su host + host de plataforma).
 * Se leen de `BETTER_AUTH_TRUSTED_ORIGINS` (coma-separado, con protocolo). En desarrollo, si no se
 * define, se asume la lista de hosts locales habituales para no romper el flujo. En producción, sin
 * configurar, Better Auth solo confía en el origen de `BETTER_AUTH_URL`.
 */
function resolveTrustedOrigins(explicit?: string[]): string[] | undefined {
  if (explicit && explicit.length > 0) {
    return explicit;
  }
  const raw = process.env.BETTER_AUTH_TRUSTED_ORIGINS;
  if (raw) {
    const list = raw
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    return list.length > 0 ? list : undefined;
  }
  if (process.env.NODE_ENV !== "production") {
    return [
      "http://localhost:3000",
      "http://app.localhost:3000",
      "http://demo.localhost:3000",
      "http://pelu.localhost:3000",
    ];
  }
  return undefined;
}

/**
 * Construye la instancia de Better Auth para el personal (login por email + contraseña).
 *
 * Usa el cliente BASE de Prisma (sin restringir por tenant): el login resuelve por email global
 * y las tablas de auth (Session/Account/Verification) no llevan tenantId. El `tenantId`, el `role`
 * (StaffRole) y el `barberId` del usuario viajan en la sesión como campos adicionales, de modo que
 * el panel pueda resolver tenant y permisos a partir de la sesión.
 */
export function createAuth(prisma: PrismaClient, options: CreateAuthOptions = {}) {
  const secret = options.secret ?? process.env.BETTER_AUTH_SECRET;
  if (!secret) {
    throw new Error("BETTER_AUTH_SECRET no está definido: no se puede crear la autenticación.");
  }
  const baseURL = options.baseURL ?? process.env.BETTER_AUTH_URL;
  const trustedOrigins = resolveTrustedOrigins(options.trustedOrigins);

  return betterAuth({
    secret,
    baseURL,
    ...(trustedOrigins ? { trustedOrigins } : {}),
    // Cookies host-only (sin Domain compartido): cada host —cada barbería y la plataforma—
    // tiene su propia sesión, sin fuga de cookie entre tenants (decisión MT-4).
    database: prismaAdapter(prisma, { provider: "postgresql" }),
    emailAndPassword: { enabled: true },
    user: {
      additionalFields: {
        // El tenant del usuario (null solo para SUPERADMIN de plataforma).
        tenantId: { type: "string", required: false, input: true },
        // Rol del personal; debe ser un valor del enum StaffRole (p. ej. "ADMIN").
        role: { type: "string", required: true, input: true },
        // Barbero vinculado (solo cuando el usuario ES un barbero).
        barberId: { type: "string", required: false, input: true },
        // Contraseña temporal: true obliga a cambiarla en el primer ingreso (MT-SA.2).
        mustChangePassword: {
          type: "boolean",
          required: false,
          input: true,
          defaultValue: false,
        },
      },
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;
