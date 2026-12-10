import { describe, expect, it, vi } from "vitest";

import { createIntegrations } from "./index";
import { AnthropicLlmProvider } from "./llm";
import { SmtpMailProvider, type MailTransport } from "./mail";
import { MessagingError, MetaWhatsappProvider } from "./messaging";

describe("createIntegrations (selección por entorno)", () => {
  it("sin variables, todo cae al simulador", () => {
    const i = createIntegrations({ NODE_ENV: "test" });
    expect(i.messaging.name).toBe("simulated");
    expect(i.mail.name).toBe("simulated");
    expect(i.llm.name).toBe("simulated");
  });

  it("con credenciales completas, usa los proveedores reales", () => {
    const i = createIntegrations({
      NODE_ENV: "test",
      WHATSAPP_PROVIDER: "meta",
      WHATSAPP_TOKEN: "t",
      WHATSAPP_PHONE_NUMBER_ID: "123",
      MAIL_PROVIDER: "smtp",
      SMTP_HOST: "smtp.x.com",
      SMTP_USER: "u@x.com",
      SMTP_PASS: "p",
      SMTP_FROM: "BarberIA <no-reply@x.com>",
      LLM_PROVIDER: "anthropic",
      ANTHROPIC_API_KEY: "k",
    });
    expect(i.messaging.name).toBe("meta");
    expect(i.mail.name).toBe("smtp");
    expect(i.llm.name).toBe("anthropic");
  });

  it("proveedor pedido pero sin credenciales → simulador (no rompe)", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const i = createIntegrations({ NODE_ENV: "test", MAIL_PROVIDER: "smtp" });
    expect(i.mail.name).toBe("simulated");
    warn.mockRestore();
  });
});

describe("MetaWhatsappProvider", () => {
  it("hace POST al Graph API y devuelve el id del mensaje", async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify({ messages: [{ id: "wamid.ABC" }] }), { status: 200 }),
    ) as unknown as typeof fetch;
    const wa = new MetaWhatsappProvider({ token: "T", phoneNumberId: "999", fetchImpl });
    const sent = await wa.sendText({ to: "+573001112233", body: "hola" });

    expect(sent.id).toBe("wamid.ABC");
    expect(sent.provider).toBe("meta");
    const call = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0]!;
    expect(String(call[0])).toContain("/999/messages");
    const body = JSON.parse((call[1] as RequestInit).body as string);
    expect(body.to).toBe("573001112233"); // sin el "+"
    expect(body.text.body).toBe("hola");
  });

  it("lanza si el API responde con error", async () => {
    const fetchImpl = vi.fn(async () => new Response("nope", { status: 401 })) as unknown as typeof fetch;
    const wa = new MetaWhatsappProvider({ token: "T", phoneNumberId: "999", fetchImpl });
    await expect(wa.sendText({ to: "+573001112233", body: "hola" })).rejects.toBeInstanceOf(
      MessagingError,
    );
  });

  it("valida E.164 antes de llamar", async () => {
    const fetchImpl = vi.fn() as unknown as typeof fetch;
    const wa = new MetaWhatsappProvider({ token: "T", phoneNumberId: "999", fetchImpl });
    await expect(wa.sendText({ to: "3001112233", body: "x" })).rejects.toBeInstanceOf(MessagingError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("SmtpMailProvider", () => {
  it("usa el transporte y devuelve el messageId", async () => {
    const transport: MailTransport = {
      sendMail: vi.fn(async () => ({ messageId: "<abc@x.com>" })),
    };
    const mail = new SmtpMailProvider({
      host: "smtp.x.com",
      port: 587,
      secure: false,
      user: "u@x.com",
      pass: "p",
      from: "BarberIA <no-reply@x.com>",
      transport,
    });
    const sent = await mail.send({ to: "dueno@barberia.co", subject: "Reporte", html: "<p>x</p>" });
    expect(sent.id).toBe("<abc@x.com>");
    expect(sent.provider).toBe("smtp");
    expect(transport.sendMail).toHaveBeenCalledOnce();
  });
});

describe("AnthropicLlmProvider", () => {
  it("hace POST a /v1/messages y concatena el texto", async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(
        JSON.stringify({ content: [{ type: "text", text: "Este mes crecieron los servicios." }] }),
        { status: 200 },
      ),
    ) as unknown as typeof fetch;
    const llm = new AnthropicLlmProvider({ apiKey: "K", model: "claude-sonnet-5-5", fetchImpl });
    const r = await llm.complete({ prompt: "resume" });
    expect(r.text).toContain("crecieron");
    expect(r.provider).toBe("anthropic");
    const call = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0]!;
    expect(String(call[0])).toContain("api.anthropic.com/v1/messages");
    expect((call[1] as RequestInit).headers).toMatchObject({ "x-api-key": "K" });
  });
});
