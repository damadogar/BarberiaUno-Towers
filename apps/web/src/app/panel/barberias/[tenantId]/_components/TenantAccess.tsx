"use client";

import { useState } from "react";

import type { PendingInvite, StaffUserRow } from "@barberia/db";

import { inviteTenantAdminAction, revokeTenantInviteAction } from "../../actions";

const ROLE_LABEL: Record<string, string> = {
  SUPERADMIN: "Superadmin",
  ADMIN: "Administrador",
  ASESOR: "Asesor",
  BARBERO: "Barbero",
};

export function TenantAccess({
  tenantId,
  usuarios,
  invitaciones,
}: {
  tenantId: string;
  usuarios: StaffUserRow[];
  invitaciones: PendingInvite[];
}) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [link, setLink] = useState<{ url: string; email: string; simulated: boolean } | null>(null);

  async function invitar(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLink(null);
    setEnviando(true);
    const r = await inviteTenantAdminAction(tenantId, { email, name });
    setEnviando(false);
    if (r.ok) {
      setLink({ url: r.url, email: r.email, simulated: r.simulated });
      setEmail("");
      setName("");
    } else {
      setError(r.error);
    }
  }

  async function revocar(inviteId: string) {
    await revokeTenantInviteAction(tenantId, inviteId);
  }

  return (
    <section className="staff-card" style={{ padding: 24 }}>
      <h2 className="staff-title" style={{ fontSize: 18, margin: "0 0 4px" }}>
        Acceso y usuarios
      </h2>
      <p style={{ color: "var(--ink-2)", fontSize: 13, margin: "0 0 18px" }}>
        Invita por correo al administrador de esta barbería. Él crea su propia contraseña; el resto
        del personal lo da de alta el administrador desde su panel.
      </p>

      <h3 style={{ fontSize: 13, textTransform: "uppercase", letterSpacing: ".04em", color: "var(--ink-3)", margin: "0 0 8px" }}>
        Usuarios
      </h3>
      {usuarios.length === 0 ? (
        <p className="staff-empty" style={{ margin: "0 0 16px" }}>Aún no hay usuarios.</p>
      ) : (
        <table className="staff-table" style={{ marginBottom: 16 }}>
          <tbody>
            {usuarios.map((u) => (
              <tr key={u.id}>
                <td>{u.name}</td>
                <td style={{ color: "var(--ink-2)" }}>{u.email}</td>
                <td>{ROLE_LABEL[u.role] ?? u.role}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {invitaciones.length > 0 && (
        <>
          <h3 style={{ fontSize: 13, textTransform: "uppercase", letterSpacing: ".04em", color: "var(--ink-3)", margin: "0 0 8px" }}>
            Invitaciones pendientes
          </h3>
          <table className="staff-table" style={{ marginBottom: 16 }}>
            <tbody>
              {invitaciones.map((inv) => (
                <tr key={inv.id}>
                  <td>{inv.name}</td>
                  <td style={{ color: "var(--ink-2)" }}>{inv.email}</td>
                  <td>
                    {inv.expirada ? (
                      <span style={{ color: "var(--vino)" }}>Vencida</span>
                    ) : (
                      `Vence ${inv.expiresAt.toLocaleDateString("es-CO")}`
                    )}
                  </td>
                  <td style={{ textAlign: "right" }}>
                    <button className="staff-btn staff-btn--ghost" onClick={() => void revocar(inv.id)}>
                      Revocar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      <form onSubmit={invitar} style={{ display: "grid", gap: 12, maxWidth: 420 }}>
        <h3 style={{ fontSize: 13, textTransform: "uppercase", letterSpacing: ".04em", color: "var(--ink-3)", margin: "8px 0 0" }}>
          Invitar administrador
        </h3>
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
        {error && (
          <p role="alert" style={{ color: "var(--vino)", fontSize: 13 }}>
            {error}
          </p>
        )}
        <button className="staff-btn staff-btn--primary" disabled={enviando} style={{ justifySelf: "start" }}>
          {enviando ? "Enviando…" : "Enviar invitación"}
        </button>
      </form>

      {link && (
        <div
          className="staff-card"
          style={{ marginTop: 16, padding: 14, background: "var(--card-head-bg)" }}
        >
          <p style={{ fontSize: 13, margin: "0 0 8px" }}>
            {link.simulated
              ? `Correo simulado (sin SMTP real). Comparte este enlace con ${link.email}:`
              : `Invitación enviada a ${link.email}. También puedes compartir el enlace:`}
          </p>
          <input className="staff-input" readOnly value={link.url} onFocus={(e) => e.currentTarget.select()} />
        </div>
      )}
    </section>
  );
}
