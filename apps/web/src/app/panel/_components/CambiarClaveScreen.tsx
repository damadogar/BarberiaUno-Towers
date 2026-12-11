"use client";

import { useState } from "react";

import { changePasswordAction } from "../account.actions";

/**
 * Muro de cambio de contraseña temporal (MT-SA.2). Se muestra en lugar del panel cuando el usuario
 * entró con una contraseña temporal; al terminar, recarga el panel (ya sin la bandera).
 */
export function CambiarClaveScreen({ email, forced }: { email: string; forced: boolean }) {
  const [actual, setActual] = useState("");
  const [nueva, setNueva] = useState("");
  const [repetir, setRepetir] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (nueva !== repetir) {
      setError("La nueva contraseña y su confirmación no coinciden.");
      return;
    }
    setCargando(true);
    const r = await changePasswordAction(actual, nueva);
    if (r.ok) {
      window.location.replace("/panel");
      return;
    }
    setError(r.error);
    setCargando(false);
  }

  return (
    <div className="staff" style={{ display: "grid", placeItems: "center", minHeight: "100svh", padding: 24 }}>
      <form className="staff-card" style={{ width: "min(420px, 100%)", padding: 28 }} onSubmit={onSubmit}>
        <h1 className="staff-title" style={{ margin: "0 0 6px" }}>
          {forced ? "Crea tu contraseña" : "Cambiar contraseña"}
        </h1>
        <p style={{ color: "var(--ink-2)", fontSize: 14, margin: "0 0 20px" }}>
          {forced
            ? "Ingresaste con una contraseña temporal. Define una propia para continuar."
            : "Actualiza tu contraseña de acceso."}
          <br />
          <span style={{ opacity: 0.8 }}>{email}</span>
        </p>

        <label className="staff-label">
          Contraseña {forced ? "temporal" : "actual"}
          <input
            className="staff-input"
            type="password"
            autoComplete="current-password"
            value={actual}
            onChange={(e) => setActual(e.target.value)}
            required
          />
        </label>
        <label className="staff-label" style={{ marginTop: 12 }}>
          Nueva contraseña
          <input
            className="staff-input"
            type="password"
            autoComplete="new-password"
            minLength={8}
            value={nueva}
            onChange={(e) => setNueva(e.target.value)}
            required
          />
        </label>
        <label className="staff-label" style={{ marginTop: 12 }}>
          Repite la nueva contraseña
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

        <button className="staff-btn staff-btn--primary" style={{ marginTop: 20, width: "100%" }} disabled={cargando}>
          {cargando ? "Guardando…" : "Guardar contraseña"}
        </button>
      </form>
    </div>
  );
}
