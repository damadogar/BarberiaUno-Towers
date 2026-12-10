// MailProvider (§8.5): envío de correo detrás de una interfaz (reportes programados, avisos). El
// proveedor real (SMTP, Resend, SES, etc.) se añade implementando esta misma interfaz.
import { randomUUID } from "node:crypto";

import nodemailer from "nodemailer";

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

/** Transporte mínimo que necesita el proveedor SMTP (lo cumple nodemailer; inyectable en tests). */
export interface MailTransport {
  sendMail(opts: {
    from: string;
    to: string;
    subject: string;
    html: string;
    text?: string;
  }): Promise<{ messageId?: string }>;
}

export interface SmtpMailConfig {
  host: string;
  port: number;
  /** true para 465 (TLS directo); false para 587 (STARTTLS). */
  secure: boolean;
  user: string;
  pass: string;
  /** Remitente por defecto, p. ej. "BarberIA <no-reply@tudominio.com>". */
  from: string;
  /** Inyectable en tests; por defecto, se crea un transporte de nodemailer. */
  transport?: MailTransport;
}

/** Proveedor real de correo por SMTP (nodemailer). Las credenciales llegan por entorno. */
export class SmtpMailProvider implements MailProvider {
  readonly name = "smtp";
  private readonly transport: MailTransport;

  constructor(private readonly config: SmtpMailConfig) {
    if (!config.host || !config.user || !config.pass || !config.from) {
      throw new MailError("SmtpMailProvider requiere host, user, pass y from.");
    }
    this.transport =
      config.transport ??
      nodemailer.createTransport({
        host: config.host,
        port: config.port,
        secure: config.secure,
        auth: { user: config.user, pass: config.pass },
      });
  }

  async send(email: OutboundEmail): Promise<SentEmail> {
    assertEmail(email.to);
    if (email.subject.trim().length === 0) {
      throw new MailError("El asunto no puede estar vacío.");
    }
    let info: { messageId?: string };
    try {
      info = await this.transport.sendMail({
        from: this.config.from,
        to: email.to,
        subject: email.subject,
        html: email.html,
        text: email.text,
      });
    } catch (e) {
      throw new MailError(`No se pudo enviar el correo por SMTP: ${String(e)}`);
    }
    return {
      id: info.messageId ?? `smtp_${randomUUID()}`,
      to: email.to,
      subject: email.subject,
      sentAt: new Date().toISOString(),
      provider: this.name,
    };
  }
}
