// MessagingProvider (§8.5): envío de mensajes de WhatsApp detrás de una interfaz, para que el
// resto del sistema (recordatorios, agente, confirmaciones) no dependa de un proveedor concreto y
// sea simulable en desarrollo y en tests. El proveedor real (WhatsApp Cloud API, Twilio, etc.) se
// añade implementando esta misma interfaz, sin tocar a quien la consume.
import { randomUUID } from "node:crypto";

/** Teléfono en formato E.164: "+" seguido de 8 a 15 dígitos, el primero distinto de 0. */
const E164 = /^\+[1-9]\d{7,14}$/;

export class MessagingError extends Error {}

export interface OutboundMessage {
  /** Destinatario en formato E.164, p. ej. "+573001112233". */
  to: string;
  /** Cuerpo del mensaje (texto plano). */
  body: string;
}

export interface SentMessage {
  /** Id del mensaje asignado por el proveedor. */
  id: string;
  to: string;
  body: string;
  /** Marca de tiempo del envío (ISO 8601, UTC). */
  sentAt: string;
  /** Nombre del proveedor que lo envió. */
  provider: string;
}

export interface MessagingProvider {
  readonly name: string;
  /** Envía un mensaje de texto. Lanza MessagingError si el destinatario es inválido. */
  sendText(message: OutboundMessage): Promise<SentMessage>;
}

export function assertE164(to: string): void {
  if (!E164.test(to)) {
    throw new MessagingError(
      `Número de destino inválido: "${to}". Debe estar en formato E.164, p. ej. +573001112233.`,
    );
  }
}

/**
 * Proveedor simulado para desarrollo y tests: valida el número, no envía nada real, registra los
 * mensajes en memoria (consultables con `outbox`) y, en desarrollo, los imprime en consola.
 */
export class SimulatedMessagingProvider implements MessagingProvider {
  readonly name = "simulated";
  private readonly sent: SentMessage[] = [];

  constructor(private readonly options: { log?: boolean } = {}) {}

  async sendText(message: OutboundMessage): Promise<SentMessage> {
    assertE164(message.to);
    if (message.body.trim().length === 0) {
      throw new MessagingError("El cuerpo del mensaje no puede estar vacío.");
    }
    const record: SentMessage = {
      id: `sim_${randomUUID()}`,
      to: message.to,
      body: message.body,
      sentAt: new Date().toISOString(),
      provider: this.name,
    };
    this.sent.push(record);
    if (this.options.log) {
      console.log(`[whatsapp:sim] → ${record.to}: ${record.body}`);
    }
    return record;
  }

  /** Copia de los mensajes enviados en esta instancia (para inspección en tests o en el panel dev). */
  get outbox(): readonly SentMessage[] {
    return [...this.sent];
  }
}

export interface MetaWhatsappConfig {
  /** Token de acceso permanente de la app de WhatsApp. */
  token: string;
  /** Id del número de teléfono emisor (Phone Number ID de la Cloud API). */
  phoneNumberId: string;
  /** Versión del Graph API (por defecto, una reciente). */
  apiVersion?: string;
  /** Inyectable en tests; por defecto, el fetch global. */
  fetchImpl?: typeof fetch;
}

/**
 * Proveedor real sobre la **WhatsApp Cloud API** de Meta (sin SDK: `fetch` al Graph API). Envía un
 * mensaje de texto libre; para plantillas de utilidad (fuera de la ventana de 24 h) se extenderá
 * con un método aparte. Las credenciales llegan por entorno (ver `createIntegrations`).
 */
export class MetaWhatsappProvider implements MessagingProvider {
  readonly name = "meta";
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly config: MetaWhatsappConfig) {
    if (!config.token || !config.phoneNumberId) {
      throw new MessagingError("MetaWhatsappProvider requiere token y phoneNumberId.");
    }
    this.fetchImpl = config.fetchImpl ?? fetch;
  }

  async sendText(message: OutboundMessage): Promise<SentMessage> {
    assertE164(message.to);
    if (message.body.trim().length === 0) {
      throw new MessagingError("El cuerpo del mensaje no puede estar vacío.");
    }
    const version = this.config.apiVersion ?? "v21.0";
    const url = `https://graph.facebook.com/${version}/${this.config.phoneNumberId}/messages`;
    // La Cloud API espera el número SIN el "+" inicial.
    const to = message.to.replace(/^\+/, "");

    let res: Response;
    try {
      res = await this.fetchImpl(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.config.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to,
          type: "text",
          text: { preview_url: false, body: message.body },
        }),
      });
    } catch (e) {
      throw new MessagingError(`No se pudo contactar la WhatsApp Cloud API: ${String(e)}`);
    }

    if (!res.ok) {
      const detalle = await res.text().catch(() => "");
      throw new MessagingError(`WhatsApp Cloud API respondió ${res.status}: ${detalle}`);
    }

    const data = (await res.json().catch(() => ({}))) as {
      messages?: { id?: string }[];
    };
    const id = data.messages?.[0]?.id ?? `meta_${randomUUID()}`;
    return {
      id,
      to: message.to,
      body: message.body,
      sentAt: new Date().toISOString(),
      provider: this.name,
    };
  }
}
