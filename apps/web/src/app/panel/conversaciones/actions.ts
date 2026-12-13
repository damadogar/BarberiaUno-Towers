"use server";

import { resumeBotConversation } from "@barberia/db";
import { revalidatePath } from "next/cache";

import { prisma } from "@/lib/prisma";
import { getPanelSession } from "@/lib/session";

/**
 * Reanuda el bot en una conversación que estaba atendiendo un asesor (handoff). Solo ADMIN/ASESOR
 * de la propia barbería.
 */
export async function retomarBotAction(
  celular: string,
): Promise<{ ok: boolean; error?: string }> {
  const session = await getPanelSession();
  if (!session?.tenantId || (session.role !== "ADMIN" && session.role !== "ASESOR")) {
    return { ok: false, error: "No autorizado." };
  }
  if (!/^\+[1-9]\d{7,14}$/.test(celular)) {
    return { ok: false, error: "Número inválido." };
  }
  await resumeBotConversation(prisma, session.tenantId, celular);
  revalidatePath("/panel/conversaciones");
  return { ok: true };
}
