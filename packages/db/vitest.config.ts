import { defineConfig } from "vitest/config";

// Pruebas unitarias (puras, sin BD). Las de integración (*.int.test.ts) se excluyen aquí y se
// corren aparte con `pnpm test:int`, para que el `pnpm test` del monorepo no requiera Postgres.
export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    exclude: ["src/**/*.int.test.ts", "**/node_modules/**", "**/generated/**"],
  },
});
