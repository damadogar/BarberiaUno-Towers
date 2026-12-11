import path from "node:path";
import { fileURLToPath } from "node:url";

import dotenv from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  createPrismaClient,
  createStaffInvite,
  findValidInvite,
  isStaffEmailTaken,
  listPendingInvites,
  listStaffUsers,
  markInviteAccepted,
  StaffInviteError,
} from "./index";
import type { PrismaClient } from "../generated/client/index.js";

// Pruebas de INTEGRACIÓN (MT-SA.2): ciclo de vida de la invitación de ADMIN y aislamiento por
// tenant de StaffInvite. Requieren Postgres (`pnpm dev:up`).
const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, "../../../.env"), quiet: true });

const suffix = Date.now().toString();
let base: PrismaClient;
let tenantA: string;
let tenantB: string;

beforeAll(async () => {
  base = createPrismaClient();
  const a = await base.tenant.create({ data: { nombre: "Invite A", slug: `inv-a-${suffix}` } });
  const b = await base.tenant.create({ data: { nombre: "Invite B", slug: `inv-b-${suffix}` } });
  tenantA = a.id;
  tenantB = b.id;
});

afterAll(async () => {
  if (base) {
    await base.tenant.deleteMany({ where: { id: { in: [tenantA, tenantB] } } });
    await base.$disconnect();
  }
});

describe("ciclo de vida de la invitación de ADMIN", () => {
  it("crear → buscar por token → aceptar (el token deja de valer)", async () => {
    const email = `admin-${suffix}@demo.test`;
    const { rawToken } = await createStaffInvite(base, {
      tenantId: tenantA,
      email,
      name: "Admin Nuevo",
      role: "ADMIN",
    });

    const found = await findValidInvite(base, rawToken);
    expect(found).not.toBeNull();
    expect(found?.tenantId).toBe(tenantA);
    expect(found?.email).toBe(email);
    expect(found?.role).toBe("ADMIN");
    expect(found?.tenantNombre).toBe("Invite A");

    // Token equivocado → null.
    expect(await findValidInvite(base, "token-que-no-existe-xxxxxxxx")).toBeNull();

    expect(await listPendingInvites(base, tenantA)).toHaveLength(1);

    await markInviteAccepted(base, found!.id);
    expect(await findValidInvite(base, rawToken)).toBeNull(); // ya aceptada
    expect(await listPendingInvites(base, tenantA)).toHaveLength(0);
  });

  it("una invitación vencida no es válida y se marca como expirada en el listado", async () => {
    const email = `vence-${suffix}@demo.test`;
    const { rawToken, id } = await createStaffInvite(base, {
      tenantId: tenantA,
      email,
      name: "Por Vencer",
      role: "ADMIN",
    });
    await base.staffInvite.update({
      where: { id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    expect(await findValidInvite(base, rawToken)).toBeNull();
    const pend = await listPendingInvites(base, tenantA);
    expect(pend.find((p) => p.id === id)?.expirada).toBe(true);
  });

  it("re-invitar el mismo correo reemplaza la invitación pendiente (no se acumulan)", async () => {
    const email = `reinv-${suffix}@demo.test`;
    await createStaffInvite(base, { tenantId: tenantB, email, name: "Uno", role: "ADMIN" });
    const segunda = await createStaffInvite(base, { tenantId: tenantB, email, name: "Dos", role: "ADMIN" });

    const pend = await listPendingInvites(base, tenantB);
    const mismoCorreo = pend.filter((p) => p.email === email);
    expect(mismoCorreo).toHaveLength(1);
    expect(await findValidInvite(base, segunda.rawToken)).not.toBeNull();
  });

  it("no se puede invitar a un correo que ya es usuario", async () => {
    const email = `existe-${suffix}@demo.test`;
    await base.user.create({
      data: { name: "Ya Existe", email, role: "ADMIN", tenantId: tenantA },
    });
    expect(await isStaffEmailTaken(base, email)).toBe(true);
    await expect(
      createStaffInvite(base, { tenantId: tenantA, email, name: "Dup", role: "ADMIN" }),
    ).rejects.toBeInstanceOf(StaffInviteError);
  });

  it("listStaffUsers solo trae los usuarios de su propia barbería", async () => {
    const usersA = await listStaffUsers(base, tenantA);
    expect(usersA.every((u) => u.email.endsWith("@demo.test"))).toBe(true);
    // El usuario creado arriba pertenece a A, no debe aparecer en B.
    const usersB = await listStaffUsers(base, tenantB);
    expect(usersB.some((u) => u.email === `existe-${suffix}@demo.test`)).toBe(false);
  });
});
