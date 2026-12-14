import { describe, expect, it } from "vitest";
import { createIntegrations } from "./index";
import { SimulatedLlmProvider } from "./llm";
import {
  NullStylePreviewProvider,
  SimulatedStylePreviewProvider,
  StylePreviewError,
} from "./style-preview";

const FOTO = { base64: "QUJD", mediaType: "image/jpeg" };

describe("SimulatedLlmProvider.completeWithImages", () => {
  it("devuelve una clasificación de rostro JSON parseable", async () => {
    const llm = new SimulatedLlmProvider();
    const r = await llm.completeWithImages({ prompt: "clasifica", images: [FOTO] });
    const json = JSON.parse(r.text) as { formaRostro: string };
    expect(json.formaRostro).toBe("ovalado");
  });

  it("exige al menos una imagen", async () => {
    const llm = new SimulatedLlmProvider();
    await expect(llm.completeWithImages({ prompt: "x", images: [] })).rejects.toThrow();
  });
});

describe("StylePreviewProvider", () => {
  it("el nulo no está activo y no devuelve imagen", async () => {
    const p = new NullStylePreviewProvider();
    expect(p.enabled).toBe(false);
    expect((await p.preview({ faceImage: FOTO, styleName: "Fade" })).imageUrl).toBeNull();
  });

  it("el simulado está activo y devuelve la referencia del estilo", async () => {
    const p = new SimulatedStylePreviewProvider();
    expect(p.enabled).toBe(true);
    const r = await p.preview({ faceImage: FOTO, styleName: "Fade", styleRef: "/img/fade.jpg" });
    expect(r.imageUrl).toBe("/img/fade.jpg");
  });

  it("el simulado exige la foto del cliente", async () => {
    const p = new SimulatedStylePreviewProvider();
    await expect(p.preview({ faceImage: { base64: "", mediaType: "image/jpeg" }, styleName: "X" })).rejects.toBeInstanceOf(
      StylePreviewError,
    );
  });
});

describe("createIntegrations", () => {
  it("por defecto la prueba virtual queda desactivada", () => {
    const { stylePreview } = createIntegrations({});
    expect(stylePreview.enabled).toBe(false);
  });

  it("se puede activar el simulador por variable de entorno", () => {
    const { stylePreview } = createIntegrations({ STYLE_PREVIEW_PROVIDER: "simulated" });
    expect(stylePreview.enabled).toBe(true);
  });
});
