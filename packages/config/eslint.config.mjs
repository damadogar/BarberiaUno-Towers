import js from "@eslint/js";
import tseslint from "typescript-eslint";

/** Configuración ESLint compartida (flat config). La consumen la raíz y cada paquete. */
export default tseslint.config(
  {
    ignores: [
      "**/dist/**",
      "**/.next/**",
      "**/.turbo/**",
      "**/node_modules/**",
      "**/generated/**",
      "**/next-env.d.ts",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
);
