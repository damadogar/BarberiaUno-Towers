import "server-only";

/**
 * Puerto para enviar el código de verificación al cliente. El canal real es WhatsApp (Etapa 3,
 * `packages/integrations`); aquí vive solo el contrato y un emisor de desarrollo.
 */
export interface VerificationSender {
  sendCode(params: { tenantId: string; celular: string; code: string }): Promise<void>;
}

/** Emisor de desarrollo: registra el código en el log del servidor (no envía nada real). */
export const devConsoleSender: VerificationSender = {
  async sendCode({ celular, code }) {
    console.log(`[verificación] código para ${celular}: ${code}`);
  },
};

/** Devuelve el emisor según el entorno. En Etapa 3 se enchufa el de WhatsApp por tenant. */
export function getVerificationSender(): VerificationSender {
  return devConsoleSender;
}

/** ¿Estamos en un entorno donde se puede devolver el código al cliente para pruebas? */
export const exposeDevCode = process.env.NODE_ENV !== "production";
