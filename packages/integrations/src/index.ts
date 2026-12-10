/**
 * @barberia/integrations — proveedores externos detrás de interfaces (§8.5):
 * MessagingProvider (WhatsApp), MailProvider (correo) y, en etapas siguientes, LlmProvider (Claude),
 * FaceAnalysisProvider, PushProvider, StylePreviewProvider, charts (echarts+resvg), pdf, excel.
 * Cada una intercambiable y simulable en tests.
 */
export * from "./messaging";
export * from "./mail";

import { SimulatedMailProvider, type MailProvider } from "./mail";
import { SimulatedMessagingProvider, type MessagingProvider } from "./messaging";

export interface Integrations {
  messaging: MessagingProvider;
  mail: MailProvider;
}

/**
 * Construye el conjunto de proveedores según el entorno. Hoy no hay credenciales de proveedores
 * reales configuradas, así que siempre devuelve los simuladores (válidos para desarrollo y tests).
 * Cuando se integre un proveedor real, aquí se elige por variable de entorno sin tocar a los
 * consumidores. Si se detectan credenciales de un proveedor aún no implementado, se avisa y se cae
 * al simulador para no romper el arranque.
 */
export function createIntegrations(env: NodeJS.ProcessEnv = process.env): Integrations {
  const log = (env.NODE_ENV ?? "development") !== "production";

  if (env.WHATSAPP_PROVIDER && env.WHATSAPP_PROVIDER !== "simulated") {
    console.warn(
      `[integrations] WHATSAPP_PROVIDER="${env.WHATSAPP_PROVIDER}" aún no está implementado; se usa el simulador.`,
    );
  }
  if (env.MAIL_PROVIDER && env.MAIL_PROVIDER !== "simulated") {
    console.warn(
      `[integrations] MAIL_PROVIDER="${env.MAIL_PROVIDER}" aún no está implementado; se usa el simulador.`,
    );
  }

  return {
    messaging: new SimulatedMessagingProvider({ log }),
    mail: new SimulatedMailProvider({ log }),
  };
}
