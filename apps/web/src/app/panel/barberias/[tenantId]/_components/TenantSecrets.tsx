"use client";

import { useState, useTransition } from "react";

import { Button, Input } from "@/components/ui";

import { deleteTenantSecretAction, setTenantSecretAction } from "../../actions";

// Literales de clave (no se importa el módulo de cifrado del servidor en el cliente).
const CAMPOS = [
  {
    clave: "whatsapp_token",
    label: "WhatsApp · Token permanente",
    help: "Token de la app de WhatsApp (Meta). Se guarda cifrado. El Phone Number ID se configura arriba, en los datos de la barbería.",
  },
  {
    clave: "whatsapp_app_secret",
    label: "WhatsApp · App Secret (opcional)",
    help: "Para verificar la firma de los webhooks entrantes de Meta.",
  },
  { clave: "claude_api_key", label: "Claude · API Key", help: "Para el asesor de estilo con IA." },
] as const;

type Clave = (typeof CAMPOS)[number]["clave"];

export function TenantSecrets({
  tenantId,
  status,
}: {
  tenantId: string;
  status: Record<string, boolean>;
}) {
  return (
    <div className="staff-card">
      <div className="staff-card__head">
        <h2 className="staff-card__title">Credenciales de integraciones</h2>
        <span className="staff-muted">
          Por barbería y cifradas en reposo. Una vez guardadas no se muestran de nuevo; para cambiarlas
          pega un valor nuevo. Nada se envía sin estas credenciales.
        </span>
      </div>
      <div className="staff-card__body flex flex-col gap-5">
        {CAMPOS.map((c) => (
          <CampoSecreto
            key={c.clave}
            tenantId={tenantId}
            clave={c.clave}
            label={c.label}
            help={c.help}
            configurado={status[c.clave] === true}
          />
        ))}
      </div>
    </div>
  );
}

function CampoSecreto({
  tenantId,
  clave,
  label,
  help,
  configurado,
}: {
  tenantId: string;
  clave: Clave;
  label: string;
  help: string;
  configurado: boolean;
}) {
  const [valor, setValor] = useState("");
  const [pending, startTransition] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  function guardar() {
    setMsg(null);
    if (valor.trim() === "") {
      setMsg({ ok: false, text: "Escribe un valor." });
      return;
    }
    startTransition(async () => {
      const r = await setTenantSecretAction(tenantId, clave, valor.trim());
      setMsg(r.ok ? { ok: true, text: "Guardado." } : { ok: false, text: r.error });
      if (r.ok) setValor("");
    });
  }

  function quitar() {
    setMsg(null);
    startTransition(async () => {
      const r = await deleteTenantSecretAction(tenantId, clave);
      setMsg(r.ok ? { ok: true, text: "Eliminado." } : { ok: false, text: r.error });
    });
  }

  return (
    <div className="flex flex-col gap-1" style={{ borderTop: "1px solid var(--card-line)", paddingTop: 14 }}>
      <div className="flex items-center gap-2">
        <span className="staff-label">{label}</span>
        {configurado ? (
          <span className="staff-chip">Configurado</span>
        ) : (
          <span className="staff-muted" style={{ fontSize: 12 }}>
            No configurado
          </span>
        )}
      </div>
      <span className="staff-muted" style={{ fontSize: 12 }}>
        {help}
      </span>
      <div className="flex items-center gap-2" style={{ marginTop: 6 }}>
        <Input
          type="password"
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          placeholder={configurado ? "Pega un valor nuevo para reemplazar" : "Pega el valor"}
          autoComplete="off"
          style={{ maxWidth: 420 }}
        />
        <Button onClick={guardar} disabled={pending}>
          {pending ? "…" : "Guardar"}
        </Button>
        {configurado && (
          <Button variant="ghost" onClick={quitar} disabled={pending}>
            Quitar
          </Button>
        )}
      </div>
      {msg && (
        <span style={{ fontSize: 13, color: msg.ok ? "#3f9d6b" : "var(--vino)", marginTop: 4 }}>
          {msg.text}
        </span>
      )}
    </div>
  );
}
