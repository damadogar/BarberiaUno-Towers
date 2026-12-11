"use client";

import { useState } from "react";

import { acceptInviteAction } from "../actions";

export function AceptarInvitacionForm({
  token,
  email,
  defaultName,
}: {
  token: string;
  email: string;
  defaultName: string;
}) {
  const [name, setName] = useState(defaultName);
  const [password, setPassword] = useState("");
  const [repetir, setRepetir] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [estado, setEstado] = useState<"idle" | "enviando" | "ok">("idle");

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password !== repetir) {
      setError("La contraseña y su confirmación no coinciden.");
      return;
    }
    setEstado("enviando");
    const r = await acceptInviteAction(token, name, password);
    if (r.ok) {
      setEstado("ok");
      setTimeout(() => window.location.assign("/login"), 1400);
      return;
    }
    setError(r.error);
    setEstado("idle");
  }

  if (estado === "ok") {
    return (
      <p role="status" style={{ color: "var(--ink-2)", fontSize: 14 }}>
        ¡Cuenta creada! Te llevamos al inicio de sesión…
      </p>
    );
  }

  return (
    <form onSubmit={onSubmit}>
      <label className="staff-label">
        Tu nombre
        <input className="staff-input" value={name} onChange={(e) => setName(e.target.value)} required />
      </label>
      <label className="staff-label" style={{ marginTop: 12 }}>
        Correo
        <input className="staff-input" type="email" value={email} readOnly disabled />
      </label>
      <label className="staff-label" style={{ marginTop: 12 }}>
        Crea tu contraseña
        <input
          className="staff-input"
          type="password"
          autoComplete="new-password"
          minLength={8}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
      </label>
      <label className="staff-label" style={{ marginTop: 12 }}>
        Repite la contraseña
        <input
          className="staff-input"
          type="password"
          autoComplete="new-password"
          minLength={8}
          value={repetir}
          onChange={(e) => setRepetir(e.target.value)}
          required
        />
      </label>

      {error && (
        <p role="alert" style={{ color: "var(--vino)", fontSize: 13, marginTop: 14 }}>
          {error}
        </p>
      )}

      <button
        className="staff-btn staff-btn--primary"
        style={{ marginTop: 20, width: "100%" }}
        disabled={estado === "enviando"}
      >
        {estado === "enviando" ? "Creando…" : "Crear mi cuenta"}
      </button>
    </form>
  );
}
