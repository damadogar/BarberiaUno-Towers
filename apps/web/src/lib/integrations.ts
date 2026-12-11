import "server-only";

import { createIntegrations, type Integrations } from "@barberia/integrations";

// Proveedores externos (correo, WhatsApp, IA) como singleton. En desarrollo caen al simulador si
// faltan credenciales (ver createIntegrations). Mismo patrón de caché de HMR que prisma.ts.
const globalForIntegrations = globalThis as unknown as { integrations?: Integrations };

export const integrations: Integrations =
  globalForIntegrations.integrations ?? createIntegrations();

if (process.env.NODE_ENV !== "production") {
  globalForIntegrations.integrations = integrations;
}

/** ¿El correo se está simulando (sin SMTP real)? Para avisar al operador y mostrar el enlace. */
export function mailIsSimulated(): boolean {
  return integrations.mail.name === "simulated";
}
