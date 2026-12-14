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
  {
    // Convención: un argumento o variable con prefijo `_` es intencionalmente no usado (p. ej. un
    // parámetro exigido por una interfaz que una implementación concreta ignora).
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
      ],
    },
  },
  {
    // Scripts de Node en JS plano (.mjs): declara los globals del runtime para `no-undef`.
    files: ["**/*.mjs"],
    languageOptions: {
      globals: {
        process: "readonly",
        console: "readonly",
        Buffer: "readonly",
        URL: "readonly",
      },
    },
  },
);
