import "server-only";

import { createPrismaClient, type PrismaClient } from "@barberia/db";

// Cliente BASE de Prisma como singleton. En desarrollo, el HMR de Next re-evalúa módulos: usamos
// un caché global para no abrir una conexión nueva en cada recarga.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma: PrismaClient = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
