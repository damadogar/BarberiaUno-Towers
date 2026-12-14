// StylePreviewProvider (§4.6, paso 6): prueba virtual OPCIONAL del corte sobre la foto del cliente.
// La API real de generación de imágenes tiene costo por uso y su proveedor está pendiente (§14), así
// que por defecto va desactivado (NullStylePreviewProvider) y en desarrollo se puede exercitar con el
// simulador. La interfaz es intercambiable: el flujo del asesor funciona con o sin prueba virtual.

import type { LlmImage } from "./llm";

export class StylePreviewError extends Error {}

export interface StylePreviewRequest {
  /** Selfie del cliente (dato sensible; no se persiste). */
  faceImage: LlmImage;
  /** Nombre del estilo a previsualizar. */
  styleName: string;
  /** Imagen de referencia del estilo del catálogo, si la hay. */
  styleRef?: string | null;
}

export interface StylePreviewResult {
  /** URL de la imagen generada, o null si la prueba virtual no está disponible. */
  imageUrl: string | null;
  provider: string;
}

export interface StylePreviewProvider {
  readonly name: string;
  /** Si está activa. El asesor solo ofrece la prueba virtual cuando esto es true. */
  readonly enabled: boolean;
  preview(req: StylePreviewRequest): Promise<StylePreviewResult>;
}

/** Proveedor nulo: la prueba virtual no está disponible (por defecto, sin proveedor configurado). */
export class NullStylePreviewProvider implements StylePreviewProvider {
  readonly name = "null";
  readonly enabled = false;

  async preview(_req: StylePreviewRequest): Promise<StylePreviewResult> {
    return { imageUrl: null, provider: this.name };
  }
}

/**
 * Simulador para desarrollo/tests: no genera imágenes reales; devuelve la referencia del estilo (o
 * una marca) como "previsualización", de modo que el flujo completo del asesor se pueda recorrer.
 */
export class SimulatedStylePreviewProvider implements StylePreviewProvider {
  readonly name = "simulated";
  readonly enabled = true;

  constructor(private readonly options: { log?: boolean } = {}) {}

  async preview(req: StylePreviewRequest): Promise<StylePreviewResult> {
    if (req.faceImage.base64.length === 0) {
      throw new StylePreviewError("Se requiere la foto del cliente.");
    }
    const imageUrl = req.styleRef ?? `sim://preview/${encodeURIComponent(req.styleName)}`;
    if (this.options.log) {
      console.log(`[style-preview:sim] ${req.styleName} → ${imageUrl}`);
    }
    return { imageUrl, provider: this.name };
  }
}
