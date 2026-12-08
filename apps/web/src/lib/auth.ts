import "server-only";

import { createAuth, type Auth } from "@barberia/auth";

import { prisma } from "./prisma";

// Instancia de Better Auth como singleton (ver nota de HMR en prisma.ts).
const globalForAuth = globalThis as unknown as { auth?: Auth };

export const auth: Auth = globalForAuth.auth ?? createAuth(prisma);

if (process.env.NODE_ENV !== "production") {
  globalForAuth.auth = auth;
}
