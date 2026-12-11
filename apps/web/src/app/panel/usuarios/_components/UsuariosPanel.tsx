"use client";

import { useState } from "react";

import type { StaffUserRow } from "@barberia/db";

import { createStaffUserAction } from "../actions";

const ROLE_LABEL: Record<string, string> = {
  SUPERADMIN: "Superadmin",
  ADMIN: "Administrador",
  ASESOR: "Asesor",
  BARBERO: "Barbero",
};

export function UsuariosPanel({
  usuarios,
  barberosLibres,
}: {
  usuarios: StaffUserRow[];
  barberosLibres: { id: string; nombre: string }[];
}) {
  const [abierto, setAbierto] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"ASESOR" | "BARBERO">("ASESOR");
  const [barberId, setBarberId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [creado, setCreado] = useState<{ email: string; tempPassword: string } | null>(null);

  async function crear(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setCreado(null);
    setEnviando(true);
    const r = await createStaffUserAction({
      name,
      email,
      role,
      barberId: role === "BARBERO" && barberId ? barberId : null,
    });
    setEnviando(false);
    if (r.ok) {
      setCreado({ email: r.email, tempPassword: r.tempPassword });
      setName("");
      setEmail("");
      setRole("ASESOR");
      setBarberId("");
      setAbierto(false);
    } else {
      setError(r.error);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <h1 className="staff-title" style={{ margin: 0 }}>
          Usuarios
        </h1>
        <button
          className="staff-btn staff-btn--primary"
          onClick={() => {
            setAbierto((v) => !v);
            setError(null);
          }}
        >
          + Nuevo usuario
        </button>
      </div>

      <p style={{ color: "var(--ink-2)", fontSize: 13, margin: 0 }}>
        Da de alta a tu equipo (asesores y barberos). El sistema genera una contraseña temporal que
        debes entregarle; esa persona la cambia al entrar por primera vez.
      </p>

      {creado && (
        <div className="staff-card" style={{ padding: 16, background: "var(--card-head-bg)" }}>
          <p style={{ fontSize: 14, margin: "0 0 8px" }}>
            Usuario creado: <b>{creado.email}</b>. Entrégale esta contraseña temporal (se muestra una
            sola vez):
          </p>
          <input
            className="staff-input"
            readOnly
            value={creado.tempPassword}
            onFocus={(e) => e.currentTarget.select()}
            style={{ fontFamily: "monospace", letterSpacing: ".04em" }}
          />
        </div>
      )}

      {abierto && (
        <form onSubmit={crear} className="staff-card" style={{ padding: 20, display: "grid", gap: 12, maxWidth: 460 }}>
          <label className="staff-label">
            Nombre
            <input className="staff-input" value={name} onChange={(e) => setName(e.target.value)} required />
          </label>
          <label className="staff-label">
            Correo
            <input
              className="staff-input"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </label>
          <label className="staff-label">
            Rol
            <select className="staff-input" value={role} onChange={(e) => setRole(e.target.value as "ASESOR" | "BARBERO")}>
              <option value="ASESOR">Asesor</option>
              <option value="BARBERO">Barbero</option>
            </select>
          </label>
          {role === "BARBERO" && (
            <label className="staff-label">
              Vincular a un barbero (opcional)
              <select className="staff-input" value={barberId} onChange={(e) => setBarberId(e.target.value)}>
                <option value="">Sin vincular</option>
                {barberosLibres.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.nombre}
                  </option>
                ))}
              </select>
            </label>
          )}
          {error && (
            <p role="alert" style={{ color: "var(--vino)", fontSize: 13 }}>
              {error}
            </p>
          )}
          <button className="staff-btn staff-btn--primary" disabled={enviando} style={{ justifySelf: "start" }}>
            {enviando ? "Creando…" : "Crear usuario"}
          </button>
        </form>
      )}

      {usuarios.length === 0 ? (
        <p className="staff-empty">Aún no hay usuarios.</p>
      ) : (
        <table className="staff-table">
          <thead>
            <tr>
              <th>Nombre</th>
              <th>Correo</th>
              <th>Rol</th>
              <th>Estado</th>
            </tr>
          </thead>
          <tbody>
            {usuarios.map((u) => (
              <tr key={u.id}>
                <td>{u.name}</td>
                <td style={{ color: "var(--ink-2)" }}>{u.email}</td>
                <td>{ROLE_LABEL[u.role] ?? u.role}</td>
                <td>
                  {u.mustChangePassword ? (
                    <span className="staff-chip">Contraseña temporal</span>
                  ) : (
                    <span style={{ color: "var(--ink-3)" }}>Activo</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
