import path from "node:path";
import { fileURLToPath } from "node:url";

import dotenv from "dotenv";
import type { NextConfig } from "next";

// El .env vive en la raíz del monorepo; Next no lo lee por defecto, así que lo cargamos aquí
// para que el proceso del servidor (route handlers, server components) vea DATABASE_URL y los
// secretos de Better Auth.
const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, "../../.env"), quiet: true });

const nextConfig: NextConfig = {
  // Los paquetes internos se publican como fuente TS (exports -> ./src/index.ts): hay que transpilarlos.
  transpilePackages: ["@barberia/core", "@barberia/db", "@barberia/auth"],
  // pg y el adapter usan APIs de Node: no deben empaquetarse para el cliente.
  serverExternalPackages: ["pg", "@prisma/adapter-pg"],
  // White-label: cada barbería puede traer sus imágenes desde su propio CDN (https). Las rutas
  // locales (/images/...) no necesitan patrón. Solo imágenes; no expone datos.
  images: { remotePatterns: [{ protocol: "https", hostname: "**" }] },
  // El lint del monorepo lo corre la config raíz (eslint .), no el plugin de Next.
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
