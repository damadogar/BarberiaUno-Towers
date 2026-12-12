import path from "node:path";
import { fileURLToPath } from "node:url";

import dotenv from "dotenv";

// Carga el .env de la raíz del repo (robusto ante el cwd desde el que se ejecute).
const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, "../../../.env"), quiet: true });

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Falta la variable de entorno ${name} (revisa el .env de la raíz).`);
  }
  return value;
}

const nodeEnv = process.env.NODE_ENV ?? "development";

export const env = {
  DATABASE_URL: required("DATABASE_URL"),
  NODE_ENV: nodeEnv,
  // Para firmar enlaces públicos (p. ej. calificación post-servicio).
  BETTER_AUTH_SECRET: required("BETTER_AUTH_SECRET"),
  // Para construir el host público de un tenant sin dominio propio: `<slug>.<root>`.
  PUBLIC_ROOT_DOMAIN: process.env.PUBLIC_ROOT_DOMAIN ?? "localhost:3000",
  PUBLIC_PROTOCOL: process.env.PUBLIC_PROTOCOL ?? (nodeEnv === "production" ? "https" : "http"),
} as const;
