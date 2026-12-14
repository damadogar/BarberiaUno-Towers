/**
 * @barberia/integrations — proveedores externos detrás de interfaces (§8.5):
 * MessagingProvider (WhatsApp), MailProvider (correo) y, en etapas siguientes, LlmProvider (Claude),
 * FaceAnalysisProvider, PushProvider, StylePreviewProvider, charts (echarts+resvg), pdf, excel.
 * Cada una intercambiable y simulable en tests.
 */
export * from "./messaging";
export * from "./mail";
export * from "./llm";
export * from "./style-preview";

import { AnthropicLlmProvider, SimulatedLlmProvider, type LlmProvider } from "./llm";
import { SimulatedMailProvider, SmtpMailProvider, type MailProvider } from "./mail";
import {
  MetaWhatsappProvider,
  SimulatedMessagingProvider,
  type MessagingProvider,
} from "./messaging";
import {
  NullStylePreviewProvider,
  SimulatedStylePreviewProvider,
  type StylePreviewProvider,
} from "./style-preview";

export interface Integrations {
  messaging: MessagingProvider;
  mail: MailProvider;
  llm: LlmProvider;
  stylePreview: StylePreviewProvider;
}

/**
 * Construye el conjunto de proveedores según el entorno. Cada proveedor se activa con su variable
 * `*_PROVIDER` y sus credenciales; si faltan (o están incompletas) cae al simulador, de modo que
 * desarrollo y tests funcionan sin credenciales y producción usa el real al configurarlo. Nunca se
 * rompe el arranque por falta de credenciales: se avisa y se simula.
 */
export function createIntegrations(env: NodeJS.ProcessEnv = process.env): Integrations {
  const log = (env.NODE_ENV ?? "development") !== "production";
  return {
    messaging: buildMessaging(env, log),
    mail: buildMail(env, log),
    llm: buildLlm(env, log),
    stylePreview: buildStylePreview(env, log),
  };
}

function buildStylePreview(env: NodeJS.ProcessEnv, log: boolean): StylePreviewProvider {
  const provider = env.STYLE_PREVIEW_PROVIDER;
  // Por defecto la prueba virtual está desactivada (proveedor pendiente, §14 — tiene costo por uso).
  if (!provider || provider === "null") return new NullStylePreviewProvider();
  if (provider === "simulated") return new SimulatedStylePreviewProvider({ log });
  console.warn(
    `[integrations] STYLE_PREVIEW_PROVIDER="${provider}" no reconocido; la prueba virtual queda desactivada.`,
  );
  return new NullStylePreviewProvider();
}

function buildMessaging(env: NodeJS.ProcessEnv, log: boolean): MessagingProvider {
  const provider = env.WHATSAPP_PROVIDER;
  if (!provider || provider === "simulated") return new SimulatedMessagingProvider({ log });
  if (provider === "meta") {
    const token = env.WHATSAPP_TOKEN;
    const phoneNumberId = env.WHATSAPP_PHONE_NUMBER_ID;
    if (token && phoneNumberId) {
      return new MetaWhatsappProvider({
        token,
        phoneNumberId,
        ...(env.WHATSAPP_API_VERSION ? { apiVersion: env.WHATSAPP_API_VERSION } : {}),
      });
    }
    console.warn(
      '[integrations] WHATSAPP_PROVIDER="meta" sin WHATSAPP_TOKEN/WHATSAPP_PHONE_NUMBER_ID; se usa el simulador.',
    );
    return new SimulatedMessagingProvider({ log });
  }
  console.warn(`[integrations] WHATSAPP_PROVIDER="${provider}" no reconocido; se usa el simulador.`);
  return new SimulatedMessagingProvider({ log });
}

function buildMail(env: NodeJS.ProcessEnv, log: boolean): MailProvider {
  const provider = env.MAIL_PROVIDER;
  if (!provider || provider === "simulated") return new SimulatedMailProvider({ log });
  if (provider === "smtp") {
    const host = env.SMTP_HOST;
    const user = env.SMTP_USER;
    const pass = env.SMTP_PASS;
    const from = env.SMTP_FROM;
    if (host && user && pass && from) {
      return new SmtpMailProvider({
        host,
        port: env.SMTP_PORT ? Number(env.SMTP_PORT) : 587,
        secure: env.SMTP_SECURE === "true" || env.SMTP_PORT === "465",
        user,
        pass,
        from,
      });
    }
    console.warn(
      "[integrations] MAIL_PROVIDER=\"smtp\" sin SMTP_HOST/SMTP_USER/SMTP_PASS/SMTP_FROM; se usa el simulador.",
    );
    return new SimulatedMailProvider({ log });
  }
  console.warn(`[integrations] MAIL_PROVIDER="${provider}" no reconocido; se usa el simulador.`);
  return new SimulatedMailProvider({ log });
}

function buildLlm(env: NodeJS.ProcessEnv, log: boolean): LlmProvider {
  const provider = env.LLM_PROVIDER;
  if (!provider || provider === "simulated") return new SimulatedLlmProvider({ log });
  if (provider === "anthropic") {
    const apiKey = env.ANTHROPIC_API_KEY;
    const model = env.ANTHROPIC_MODEL ?? "claude-sonnet-5-5";
    if (apiKey) {
      return new AnthropicLlmProvider({ apiKey, model });
    }
    console.warn('[integrations] LLM_PROVIDER="anthropic" sin ANTHROPIC_API_KEY; se usa el simulador.');
    return new SimulatedLlmProvider({ log });
  }
  console.warn(`[integrations] LLM_PROVIDER="${provider}" no reconocido; se usa el simulador.`);
  return new SimulatedLlmProvider({ log });
}
