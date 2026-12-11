"use server";

import { isStaffRole, type StaffRole } from "@barberia/core";
import { createTenantClient, isStaffEmailTaken, newTempPassword } from "@barberia/db";
import { revalidatePath } from "next/cache";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getPanelSession } from "@/lib/session";

const PATH = "/panel/usuarios";

export type CreateUserResult =
  | { ok: true; tempPassword: string; email: string }
  | { ok: false; error: string };

async function requireAdmin() {
  const session = await getPanelSession();
  if (!session || session.role !== "ADMIN" || !session.tenantId) return null;
  return session as typeof session & { tenantId: string };
}

/**
 * El ADMIN da de alta personal (asesor/barbero) de SU barbería con una contraseña temporal que
 * genera el sistema y se muestra UNA vez. El usuario debe cambiarla en el primer ingreso.
 * El ADMIN no puede crear administradores (eso lo hace el SUPERADMIN por invitación).
 */
export async function createStaffUserAction(input: {
  name: string;
  email: string;
  role: string;
  barberId?: string | null;
}): Promise<CreateUserResult> {
  const session = await requireAdmin();
  if (!session) return { ok: false, error: "No autorizado." };

  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  if (name.length < 2) return { ok: false, error: "El nombre es obligatorio." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "El correo no es válido." };
  if (!isStaffRole(input.role) || (input.role !== "ASESOR" && input.role !== "BARBERO")) {
    return { ok: false, error: "Rol inválido: solo puedes crear asesores o barberos." };
  }
  const role: StaffRole = input.role;

  let barberId: string | null = null;
  if (role === "BARBERO" && input.barberId) {
    // El barbero debe pertenecer a esta barbería (vista restringida por tenant).
    const tenantDb = createTenantClient(prisma, session.tenantId);
    const barber = await tenantDb.barber.findFirst({
      where: { id: input.barberId },
      select: { id: true },
    });
    if (!barber) return { ok: false, error: "El barbero seleccionado no existe en tu barbería." };
    barberId = barber.id;
  }

  if (await isStaffEmailTaken(prisma, email)) {
    return { ok: false, error: "Ya existe un usuario con ese correo." };
  }

  const tempPassword = newTempPassword();
  try {
    await auth.api.signUpEmail({
      body: {
        email,
        password: tempPassword,
        name,
        role,
        tenantId: session.tenantId,
        barberId,
        mustChangePassword: true,
      },
    });
  } catch {
    return { ok: false, error: "No se pudo crear el usuario (¿el barbero ya tiene cuenta?)." };
  }

  revalidatePath(PATH);
  return { ok: true, tempPassword, email };
}
