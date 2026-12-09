"use server";

import { type LoyaltyConfig, LoyaltyError, setLoyaltyConfig } from "@barberia/db";
import { revalidatePath } from "next/cache";

import { prisma } from "@/lib/prisma";
import { getPanelSession } from "@/lib/session";

export type ActionResult = { ok: true } | { ok: false; error: string };

export async function setLoyaltyConfigAction(cfg: LoyaltyConfig): Promise<ActionResult> {
  const session = await getPanelSession();
  if (!session || !session.tenantId) return { ok: false, error: "Sesión no válida." };
  if (session.role !== "ADMIN" && session.role !== "SUPERADMIN") {
    return { ok: false, error: "No tienes permiso para cambiar la fidelización." };
  }
  try {
    await setLoyaltyConfig(prisma, session.tenantId, cfg);
    revalidatePath("/panel/fidelizacion");
    return { ok: true };
  } catch (e) {
    if (e instanceof LoyaltyError) return { ok: false, error: e.message };
    throw e;
  }
}
