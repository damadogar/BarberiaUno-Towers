import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "../generated/client/index.js";

// Re-exporta el cliente generado y todos sus tipos (modelos y enums).
export * from "../generated/client/index.js";

export interface CreatePrismaClientOptions {
  /** Cadena de conexión; por defecto toma process.env.DATABASE_URL. */
  connectionString?: string;
}

/**
 * Crea un PrismaClient con el driver adapter de node-postgres (Prisma 7).
 * Nota: el cliente que EXIGE tenant_id (ADR-0002) se construye encima de este en E0.4 (motor).
 */
export function createPrismaClient(options: CreatePrismaClientOptions = {}): PrismaClient {
  const connectionString = options.connectionString ?? process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL no está definida: no se puede crear el cliente de Prisma.");
  }
  const adapter = new PrismaPg({ connectionString });
  return new PrismaClient({ adapter });
}
