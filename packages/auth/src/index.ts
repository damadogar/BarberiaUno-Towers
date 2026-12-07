import type { PrismaClient } from "@barberia/db";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";

export * from "./guards.js";

export interface CreateAuthOptions {
  /** Secreto de firma; por defecto `process.env.BETTER_AUTH_SECRET`. */
  secret?: string;
  /** URL base de la app; por defecto `process.env.BETTER_AUTH_URL`. */
  baseURL?: string;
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

  return betterAuth({
    secret,
    baseURL,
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
      },
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;
