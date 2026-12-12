"use server";

import { parseCustomersCsv } from "@barberia/core";
import { type ImportCustomersResult, importCustomers } from "@barberia/db";
import { revalidatePath } from "next/cache";

import { prisma } from "@/lib/prisma";
import { getPanelSession } from "@/lib/session";

export interface ImportActionResult {
  ok: boolean;
  error?: string;
  total?: number;
  erroresParseo?: { linea: number; mensaje: string }[];
  resultado?: ImportCustomersResult;
}

/** Importa clientes desde el texto de un CSV. ADMIN/SUPERADMIN. `consent` = autorización del lote. */
export async function importCustomersAction(
  csvText: string,
  consent: boolean,
): Promise<ImportActionResult> {
  const session = await getPanelSession();
  if (!session || !session.tenantId) {
    return { ok: false, error: "Sesión no válida." };
  }
  if (session.role !== "ADMIN" && session.role !== "SUPERADMIN") {
    return { ok: false, error: "No tienes permiso para importar clientes." };
  }
  if (typeof csvText !== "string" || csvText.trim() === "") {
    return { ok: false, error: "El archivo está vacío." };
  }
  if (csvText.length > 2_000_000) {
    return { ok: false, error: "El archivo es demasiado grande (máximo ~2 MB)." };
  }

  const parsed = parseCustomersCsv(csvText);
  if (parsed.rows.length === 0 && parsed.errors.length > 0 && parsed.total === 0) {
    // Error estructural (encabezado o archivo vacío).
    return { ok: false, error: parsed.errors[0]!.mensaje, erroresParseo: parsed.errors };
  }

  const resultado = await importCustomers(prisma, session.tenantId, parsed.rows, {
    defaultAceptaDatos: consent === true,
  });
  revalidatePath("/panel/clientes");

  return { ok: true, total: parsed.total, erroresParseo: parsed.errors, resultado };
}
