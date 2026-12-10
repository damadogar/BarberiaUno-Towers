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
