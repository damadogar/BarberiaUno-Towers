import { defineConfig } from "vitest/config";

// Pruebas de INTEGRACIÓN contra la BD de desarrollo (requieren Postgres arriba). Aisladas del
// `pnpm test` por defecto; se corren con `pnpm --filter @barberia/db test:int`.
export default defineConfig({
  test: {
    include: ["src/**/*.int.test.ts"],
    testTimeout: 30_000,
    hookTimeout: 30_000,
    fileParallelism: false,
  },
});
