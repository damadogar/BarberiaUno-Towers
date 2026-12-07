import path from "node:path";
import { fileURLToPath } from "node:url";

import dotenv from "dotenv";
import { defineConfig } from "prisma/config";

// Prisma 7 ya no carga .env automáticamente: lo hacemos nosotros desde la raíz del repo.
const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, "../../.env"), quiet: true });

export default defineConfig({
  schema: path.join("prisma", "schema.prisma"),
  migrations: {
    path: path.join("prisma", "migrations"),
    seed: "tsx prisma/seed.ts",
  },
  // Migrate (schema engine) se conecta por la URL directa.
  datasource: {
    url: process.env.DATABASE_URL,
  },
});
