// Arranque del entorno de desarrollo en un solo comando (E0.9).
// Secuencia: levantar Postgres (Docker) -> aplicar migraciones -> seed de dominio -> seed de
// usuarios -> iniciar web + worker. Requiere Docker Desktop corriendo.
import { spawnSync } from "node:child_process";

function run(label, cmd, args) {
  process.stdout.write(`\n▶ ${label}\n$ ${cmd} ${args.join(" ")}\n`);
  const res = spawnSync(cmd, args, { stdio: "inherit", shell: true });
  if (res.status !== 0) {
    process.stderr.write(`\n✗ Falló: ${label} (código ${res.status ?? "?"}).\n`);
    if (label.includes("Postgres")) {
      process.stderr.write("  ¿Está Docker Desktop corriendo? Inícialo y reintenta.\n");
    }
    process.exit(res.status ?? 1);
  }
}

run("Levantar Postgres (Docker)", "docker", [
  "compose",
  "-f",
  "infra/docker-compose.dev.yml",
  "--env-file",
  ".env",
  "up",
  "-d",
  "--wait",
]);
run("Aplicar migraciones", "pnpm", ["--filter", "@barberia/db", "db:deploy"]);
run("Sembrar datos de demo", "pnpm", ["--filter", "@barberia/db", "db:seed"]);
run("Sembrar usuarios del personal", "pnpm", ["--filter", "@barberia/web", "seed:users"]);

process.stdout.write(
  "\n✔ Entorno listo. Iniciando web (http://localhost:3000) + worker — Ctrl+C para detener.\n",
);
// `turbo run dev` es persistente: queda en primer plano hasta Ctrl+C.
const dev = spawnSync("pnpm", ["dev"], { stdio: "inherit", shell: true });
process.exit(dev.status ?? 0);
