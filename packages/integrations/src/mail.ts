// MailProvider (§8.5): envío de correo detrás de una interfaz (reportes programados, avisos). El
// proveedor real (SMTP, Resend, SES, etc.) se añade implementando esta misma interfaz.
import { randomUUID } from "node:crypto";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export class MailError extends Error {}

export interface OutboundEmail {
  to: string;
  subject: string;
  /** Cuerpo en HTML. */
  html: string;
  /** Alternativa en texto plano (opcional). */
  text?: string;
}

export interface SentEmail {
  id: string;
  to: string;
  subject: string;
  sentAt: string;
  provider: string;
}

export interface MailProvider {
  readonly name: string;
  send(email: OutboundEmail): Promise<SentEmail>;
}

export function assertEmail(to: string): void {
  if (!EMAIL.test(to)) {
    throw new MailError(`Correo de destino inválido: "${to}".`);
  }
}

/** Proveedor simulado para desarrollo y tests: valida, no envía, registra en memoria y puede loguear. */
export class SimulatedMailProvider implements MailProvider {
  readonly name = "simulated";
  private readonly sent: SentEmail[] = [];

  constructor(private readonly options: { log?: boolean } = {}) {}

  async send(email: OutboundEmail): Promise<SentEmail> {
    assertEmail(email.to);
    if (email.subject.trim().length === 0) {
      throw new MailError("El asunto no puede estar vacío.");
    }
    const record: SentEmail = {
      id: `sim_${randomUUID()}`,
      to: email.to,
      subject: email.subject,
      sentAt: new Date().toISOString(),
      provider: this.name,
    };
    this.sent.push(record);
    if (this.options.log) {
      console.log(`[mail:sim] → ${record.to}: ${record.subject}`);
    }
    return record;
  }

  get outbox(): readonly SentEmail[] {
    return [...this.sent];
  }
}
