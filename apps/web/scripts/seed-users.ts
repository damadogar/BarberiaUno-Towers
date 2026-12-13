import path from "node:path";
import { fileURLToPath } from "node:url";

import { createAuth } from "@barberia/auth";
import type { StaffRole } from "@barberia/core";
import { createPrismaClient } from "@barberia/db";
import dotenv from "dotenv";

// Carga el .env de la raíz del monorepo.
const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, "../../../.env"), quiet: true });

const TENANT_ID = "tenant_demo";
const PELU_TENANT_ID = "tenant_pelu_demo";
const PASSWORD = "Barberia2026*";

interface StaffSeed {
  email: string;
  name: string;
  role: StaffRole;
  tenantId: string | null;
  barberId: string | null;
}

const STAFF: StaffSeed[] = [
  {
    email: "superadmin@demo.local",
    name: "Super Admin",
    role: "SUPERADMIN",
    tenantId: null,
    barberId: null,
  },
  {
    email: "admin@demo.local",
    name: "Admin Demo",
    role: "ADMIN",
    tenantId: TENANT_ID,
    barberId: null,
  },
  {
    email: "asesor@demo.local",
    name: "Asesor Demo",
    role: "ASESOR",
    tenantId: TENANT_ID,
    barberId: null,
  },
  {
    email: "barbero@demo.local",
    name: "Carlos Mena",
    role: "BARBERO",
    tenantId: TENANT_ID,
    barberId: "barb_demo_1",
  },
  {
    // Admin de la peluquería de ejemplo (segundo vertical), para explorar su panel.
    email: "admin@pelu.local",
    name: "Admin Salón",
    role: "ADMIN",
    tenantId: PELU_TENANT_ID,
    barberId: null,
  },
];

async function main(): Promise<void> {
  const prisma = createPrismaClient();
  const auth = createAuth(prisma);

  try {
    for (const s of STAFF) {
      const existing = await prisma.user.findFirst({ where: { email: s.email } });
      if (existing) {
        console.log(`·  ${s.email} ya existe (${s.role}) — omitido`);
        continue;
      }
      await auth.api.signUpEmail({
        body: {
          email: s.email,
          password: PASSWORD,
          name: s.name,
          role: s.role,
          tenantId: s.tenantId,
          barberId: s.barberId,
        },
      });
      console.log(`✔ creado ${s.email} (${s.role})`);
    }

    // Verificación: iniciar sesión con el admin y confirmar que el rol y el tenant viajan en la sesión.
    const check = await auth.api.signInEmail({
      body: { email: "admin@demo.local", password: PASSWORD },
    });
    const user = check.user as { role?: unknown; tenantId?: unknown };
    if (user.role !== "ADMIN" || user.tenantId !== TENANT_ID) {
      throw new Error(
        `La sesión del admin no trae role/tenantId esperados: ${JSON.stringify(user)}`,
      );
    }
    console.log("\n✔ Usuarios del personal sembrados. Contraseña de todos:", PASSWORD);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
