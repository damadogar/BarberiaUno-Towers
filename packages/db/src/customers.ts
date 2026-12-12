import type { CustomerImportRow } from "@barberia/core";

import type { PrismaClient } from "../generated/client/index.js";
import { withTenant } from "./tenant";

export interface NewCustomerInput {
  celular: string; // E.164
  nombre: string;
  apellido: string;
  cumpleanosDia?: number | null;
  cumpleanosMes?: number | null;
  correo?: string | null;
  aceptaDatos: boolean; // Ley 1581: obligatorio
  aceptaMarketing?: boolean;
}

/** Busca un cliente por celular dentro de la barbería (identificador único por tenant). */
export function findCustomerByPhone(base: PrismaClient, tenantId: string, celular: string) {
  return withTenant(base, tenantId, (tx) => tx.customer.findFirst({ where: { celular } }));
}

/**
 * Devuelve el cliente existente por celular o lo crea con los datos del formulario (§4.4).
 * Requiere el consentimiento de tratamiento de datos (Ley 1581) para crear uno nuevo.
 */
export function findOrCreateCustomer(
  base: PrismaClient,
  tenantId: string,
  input: NewCustomerInput,
) {
  return withTenant(base, tenantId, async (tx) => {
    const existing = await tx.customer.findFirst({ where: { celular: input.celular } });
    if (existing) {
      return existing;
    }
    if (!input.aceptaDatos) {
      throw new Error("Se requiere autorizar el tratamiento de datos para registrar al cliente.");
    }
    return tx.customer.create({
      data: {
        tenantId,
        celular: input.celular,
        nombre: input.nombre,
        apellido: input.apellido,
        cumpleanosDia: input.cumpleanosDia ?? null,
        cumpleanosMes: input.cumpleanosMes ?? null,
        correo: input.correo ?? null,
        aceptaDatos: input.aceptaDatos,
        aceptaMarketing: input.aceptaMarketing ?? false,
      },
    });
  });
}

export interface ImportCustomersOptions {
  /** Consentimiento del lote (Ley 1581) para filas que no traen columna `aceptaDatos`. */
  defaultAceptaDatos: boolean;
}

export interface ImportCustomersResult {
  creados: number;
  actualizados: number;
  omitidos: number;
  errores: { celular?: string; mensaje: string }[];
}

/**
 * Importa/actualiza clientes de un CSV ya parseado (§6.4). Upsert por celular (único por tenant).
 * Sin consentimiento de datos (fila o lote) la fila se omite. El marketing es opt-in explícito por
 * fila. No pisa datos existentes con celdas vacías.
 */
export function importCustomers(
  base: PrismaClient,
  tenantId: string,
  rows: readonly CustomerImportRow[],
  opts: ImportCustomersOptions,
): Promise<ImportCustomersResult> {
  return withTenant(base, tenantId, async (tx) => {
    const result: ImportCustomersResult = { creados: 0, actualizados: 0, omitidos: 0, errores: [] };
    const vistos = new Set<string>();

    for (const row of rows) {
      if (vistos.has(row.celular)) {
        result.omitidos++;
        result.errores.push({ celular: row.celular, mensaje: "Celular repetido en el archivo." });
        continue;
      }
      vistos.add(row.celular);

      const aceptaDatos = row.aceptaDatos ?? opts.defaultAceptaDatos;
      if (!aceptaDatos) {
        result.omitidos++;
        result.errores.push({
          celular: row.celular,
          mensaje: "Sin autorización de tratamiento de datos (Ley 1581).",
        });
        continue;
      }

      const clienteDesde = row.clienteDesde ? new Date(row.clienteDesde + "T00:00:00Z") : null;
      const existing = await tx.customer.findFirst({ where: { celular: row.celular } });

      if (existing) {
        await tx.customer.update({
          where: { id: existing.id },
          data: {
            nombre: row.nombre,
            ...(row.apellido !== "" ? { apellido: row.apellido } : {}),
            ...(row.correo ? { correo: row.correo } : {}),
            ...(row.cumpleanosDia !== null ? { cumpleanosDia: row.cumpleanosDia } : {}),
            ...(row.cumpleanosMes !== null ? { cumpleanosMes: row.cumpleanosMes } : {}),
            ...(row.cumpleanosAno !== null ? { cumpleanosAno: row.cumpleanosAno } : {}),
            ...(clienteDesde ? { clienteDesde } : {}),
            aceptaDatos: true,
            aceptaMarketing: row.aceptaMarketing,
            fidelizado: row.fidelizado,
          },
        });
        result.actualizados++;
      } else {
        await tx.customer.create({
          data: {
            tenantId,
            celular: row.celular,
            nombre: row.nombre,
            apellido: row.apellido,
            correo: row.correo,
            cumpleanosDia: row.cumpleanosDia,
            cumpleanosMes: row.cumpleanosMes,
            cumpleanosAno: row.cumpleanosAno,
            clienteDesde,
            aceptaDatos: true,
            aceptaMarketing: row.aceptaMarketing,
            fidelizado: row.fidelizado,
          },
        });
        result.creados++;
      }
    }

    return result;
  });
}
