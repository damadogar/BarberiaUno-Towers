// MT-5 — Guardia anti-fuga multi-tenant (ADR-0002).
//
// Falla si el código de aplicación (apps/web, apps/worker) usa el cliente BASE de Prisma
// (identificadores `prisma` o `base`) sobre un modelo tenant-scoped. Esos accesos OMITEN RLS.
//
// Patrón correcto en apps:
//   - Llamar funciones de @barberia/db que reciben `tenantId` y hacen el scoping adentro
//     (p. ej. getDashboard(prisma, tenantId, …), getBookingCatalog(prisma, tenantId)), o
//   - withTenant(prisma, tenantId, (tx) => tx.modelo…)  /  createTenantClient(prisma, tenantId).
// El cliente base solo para plataforma/resolución/auth: prisma.tenant.*, prisma.$transaction, etc.
//
// Defensa en profundidad: aunque este guardia se evada (p. ej. aliasando el cliente a otro nombre),
// la RLS de Postgres (rol `barberia_app`, deny-by-default, WITH CHECK) sigue negando el acceso
// cruzado. Esto es un guardarraíl de tiempo de desarrollo, no la única línea de defensa.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// 1) Modelos tenant-scoped derivados del schema (fail-safe: una tabla nueva queda vigilada sola).
//    Solo estos modelos pueden tocarse con el cliente base en apps (plataforma/auth).
const ALLOWED_ON_BASE = new Set(["Tenant", "User", "Session", "Account", "Verification"]);
const schema = readFileSync(join(root, "packages/db/prisma/schema.prisma"), "utf8");
const scopedDelegates = [...schema.matchAll(/^model\s+(\w+)\s*\{/gm)]
  .map((m) => m[1])
  .filter((name) => !ALLOWED_ON_BASE.has(name))
  // Nombre del delegado de Prisma = modelo con la primera letra en minúscula.
  .map((name) => name[0].toLowerCase() + name.slice(1));

if (scopedDelegates.length === 0) {
  console.error("✖ No se detectaron modelos en el schema; ¿ruta incorrecta?");
  process.exit(2);
}

const BANNED = new RegExp(`\\b(prisma|base)\\s*\\.\\s*(${scopedDelegates.join("|")})\\b`);

// 2) Raíces de código de aplicación en ejecución (no scripts de semilla ni infra).
const ROOTS = ["apps/web/src", "apps/worker/src"];

// 3) Quita comentarios para no marcar menciones en docs/comentarios (conserva el número de línea).
function stripComments(src) {
  const noBlock = src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
  return noBlock
    .split("\n")
    .map((line) => line.replace(/(^|\s)\/\/.*$/, "$1")) // // de línea; preserva "://" de las URLs
    .join("\n");
}

const offenders = [];
function walk(dir) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return;
  }
  for (const name of entries) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      walk(full);
      continue;
    }
    if (!/\.(ts|tsx)$/.test(name)) continue;
    const code = stripComments(readFileSync(full, "utf8"));
    code.split("\n").forEach((line, i) => {
      const m = BANNED.exec(line);
      if (m) {
        offenders.push({
          file: relative(root, full).split(sep).join("/"),
          line: i + 1,
          match: `${m[1]}.${m[2]}`,
        });
      }
    });
  }
}
for (const r of ROOTS) walk(join(root, r));

if (offenders.length > 0) {
  console.error("✖ Acceso multi-tenant inseguro: cliente base de Prisma sobre modelo scoped en apps.\n");
  for (const o of offenders) console.error(`  ${o.file}:${o.line}  →  ${o.match}.*`);
  console.error(
    `\n${offenders.length} hallazgo(s). Usa una función de @barberia/db (que reciba tenantId) o ` +
      `withTenant(…)/createTenantClient(…). El cliente base solo para tenant/plataforma/auth.`,
  );
  process.exit(1);
}

console.log(
  `✓ Acceso multi-tenant OK: 0 usos del cliente base sobre modelos scoped en ${ROOTS.join(", ")} ` +
    `(${scopedDelegates.length} modelos vigilados).`,
);
