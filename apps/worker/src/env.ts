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

export const env = {
  DATABASE_URL: required("DATABASE_URL"),
  NODE_ENV: process.env.NODE_ENV ?? "development",
} as const;
