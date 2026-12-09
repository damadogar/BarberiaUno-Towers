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
