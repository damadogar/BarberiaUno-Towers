"use server";

import {
  type ManualCustomerInput,
  type UpdateCustomerInput,
  CustomerError,
  createCustomer,
  updateCustomer,
} from "@barberia/db";
import { revalidatePath } from "next/cache";

import { prisma } from "@/lib/prisma";
import { getPanelSession } from "@/lib/session";

export type ActionResult = { ok: true } | { ok: false; error: string };

/** Mutar clientes: ADMIN o ASESOR, con tenant. El BARBERO solo consulta. */
async function requireEditContext(): Promise<
  { ok: true; tenantId: string } | { ok: false; error: string }
> {
  const session = await getPanelSession();
  if (!session || !session.tenantId) return { ok: false, error: "Sesión no válida." };
  if (session.role !== "ADMIN" && session.role !== "SUPERADMIN" && session.role !== "ASESOR") {
    return { ok: false, error: "No tienes permiso para editar clientes." };
  }
  return { ok: true, tenantId: session.tenantId };
}

function toError(e: unknown): { ok: false; error: string } {
  if (e instanceof CustomerError) return { ok: false, error: e.message };
  throw e;
}

export async function createCustomerAction(
  input: ManualCustomerInput,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const ctx = await requireEditContext();
  if (!ctx.ok) return ctx;
  try {
    const { id } = await createCustomer(prisma, ctx.tenantId, input);
    revalidatePath("/panel/clientes");
    return { ok: true, id };
  } catch (e) {
    return toError(e);
  }
}

export async function updateCustomerAction(
  customerId: string,
  input: UpdateCustomerInput,
): Promise<ActionResult> {
  const ctx = await requireEditContext();
  if (!ctx.ok) return ctx;
  try {
    await updateCustomer(prisma, ctx.tenantId, customerId, input);
    revalidatePath("/panel/clientes");
    revalidatePath(`/panel/clientes/${customerId}`);
    return { ok: true };
  } catch (e) {
    return toError(e);
  }
}
