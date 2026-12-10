// LlmProvider (§8.5): generación de texto con un modelo de lenguaje detrás de una interfaz, para el
// asesor de estilo (§7) y el párrafo de lectura de los reportes de crecimiento (§6.6). El proveedor
// real (Anthropic Claude) se habla por `fetch` (sin SDK); en desarrollo/tests corre el simulador.

export class LlmError extends Error {}

export interface LlmCompletion {
  /** Instrucción de sistema (opcional). */
  system?: string;
  /** Texto del usuario. */
  prompt: string;
  /** Máximo de tokens de salida. */
  maxTokens?: number;
  /** Modelo a usar; por defecto el del proveedor. */
  model?: string;
}

export interface LlmResult {
  text: string;
  model: string;
  provider: string;
}

export interface LlmProvider {
  readonly name: string;
  complete(input: LlmCompletion): Promise<LlmResult>;
}

/** Simulador para desarrollo y tests: no llama a ninguna API; devuelve un texto determinista. */
export class SimulatedLlmProvider implements LlmProvider {
  readonly name = "simulated";

  constructor(private readonly options: { log?: boolean } = {}) {}

  async complete(input: LlmCompletion): Promise<LlmResult> {
    if (input.prompt.trim().length === 0) {
      throw new LlmError("El prompt no puede estar vacío.");
    }
    const text = `[simulado] ${input.prompt.trim().slice(0, 160)}`;
    if (this.options.log) {
      console.log(`[llm:sim] ${text}`);
    }
    return { text, model: input.model ?? "simulado", provider: this.name };
  }
}

export interface AnthropicConfig {
  apiKey: string;
  /** Modelo por defecto (p. ej. "claude-sonnet-5-5"); configurable por entorno. */
  model: string;
  /** Versión del API de Anthropic. */
  apiVersion?: string;
  /** Inyectable en tests; por defecto, el fetch global. */
  fetchImpl?: typeof fetch;
}

/** Proveedor real sobre la API de Anthropic (Claude), por `fetch` (sin SDK). */
export class AnthropicLlmProvider implements LlmProvider {
  readonly name = "anthropic";
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly config: AnthropicConfig) {
    if (!config.apiKey || !config.model) {
      throw new LlmError("AnthropicLlmProvider requiere apiKey y model.");
    }
    this.fetchImpl = config.fetchImpl ?? fetch;
  }

  async complete(input: LlmCompletion): Promise<LlmResult> {
    if (input.prompt.trim().length === 0) {
      throw new LlmError("El prompt no puede estar vacío.");
    }
    const model = input.model ?? this.config.model;
    let res: Response;
    try {
      res = await this.fetchImpl("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "x-api-key": this.config.apiKey,
          "anthropic-version": this.config.apiVersion ?? "2023-06-01",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          max_tokens: input.maxTokens ?? 512,
          ...(input.system ? { system: input.system } : {}),
          messages: [{ role: "user", content: input.prompt }],
        }),
      });
    } catch (e) {
      throw new LlmError(`No se pudo contactar la API de Anthropic: ${String(e)}`);
    }

    if (!res.ok) {
      const detalle = await res.text().catch(() => "");
      throw new LlmError(`La API de Anthropic respondió ${res.status}: ${detalle}`);
    }

    const data = (await res.json().catch(() => ({}))) as {
      content?: { type?: string; text?: string }[];
    };
    const text = (data.content ?? [])
      .filter((b) => b.type === "text" && typeof b.text === "string")
      .map((b) => b.text)
      .join("")
      .trim();
    return { text, model, provider: this.name };
  }
}
