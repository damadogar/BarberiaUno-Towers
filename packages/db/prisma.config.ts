import path from "node:path";
import { fileURLToPath } from "node:url";

import { PrismaPg } from "@prisma/adapter-pg";
import dotenv from "dotenv";
import { defineConfig } from "prisma/config";

// Prisma 7 ya no carga .env automáticamente: lo hacemos nosotros desde la raíz del repo.
const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, "../../.env") });

export default defineConfig({
  schema: path.join("prisma", "schema.prisma"),
  migrations: {
    path: path.join("prisma", "migrations"),
    seed: "tsx prisma/seed.ts",
  },
  // La CLI de Migrate se conecta por el driver adapter (no por url en el schema).
  adapter: () => {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error("DATABASE_URL no está definida (revisa el .env en la raíz).");
    }
    return new PrismaPg({ connectionString });
  },
});
