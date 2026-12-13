"use client";

import { useMemo, useState, useTransition } from "react";

import { Button } from "@/components/ui";

import { retomarBotAction } from "../actions";

export interface ConversacionVM {
  id: string;
  celular: string;
  estado: "BOT" | "ASESOR";
  pausadoHasta: string | null;
  ultimoMensajeCliente: string | null;
  enReserva: boolean;
}

type Filtro = "todas" | "esperando";

export function ConversacionesPanel({ conversaciones }: { conversaciones: ConversacionVM[] }) {
  const [filtro, setFiltro] = useState<Filtro>("todas");
  const esperando = useMemo(
    () => conversaciones.filter((c) => c.estado === "ASESOR").length,
    [conversaciones],
  );
  const visibles = useMemo(
    () => (filtro === "esperando" ? conversaciones.filter((c) => c.estado === "ASESOR") : conversaciones),
    [conversaciones, filtro],
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="staff-title" style={{ margin: 0 }}>
          Conversaciones
        </h1>
        <div className="flex items-center gap-2" role="tablist" aria-label="Filtro de conversaciones">
          <Button
            variant={filtro === "todas" ? "primary" : "ghost"}
            onClick={() => setFiltro("todas")}
            aria-pressed={filtro === "todas"}
          >
            Todas
          </Button>
          <Button
            variant={filtro === "esperando" ? "primary" : "ghost"}
            onClick={() => setFiltro("esperando")}
            aria-pressed={filtro === "esperando"}
          >
            Esperando asesor{esperando > 0 ? ` (${esperando})` : ""}
          </Button>
        </div>
      </div>

      <p className="staff-muted" style={{ margin: 0 }}>
        El cliente escribe por WhatsApp; aquí ves quién espera atención. Para responder, abre su chat
        en WhatsApp. Cuando termines de atenderlo, usa <b>Retomar bot</b> para que el agente vuelva a
        encargarse. No se guarda el contenido de los mensajes.
      </p>

      {visibles.length === 0 ? (
        <p className="staff-empty">
          {filtro === "esperando"
            ? "Nadie espera atención ahora mismo."
            : "Aún no hay conversaciones de WhatsApp."}
        </p>
      ) : (
        <div className="staff-card">
          <table className="staff-table">
            <thead>
              <tr>
                <th>Cliente</th>
                <th>Estado</th>
                <th>Última actividad</th>
                <th aria-label="Acciones" />
              </tr>
            </thead>
            <tbody>
              {visibles.map((c) => (
                <Fila key={c.id} c={c} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Fila({ c }: { c: ConversacionVM }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const waNumber = c.celular.replace(/[^\d]/g, "");

  function retomar() {
    setError(null);
    startTransition(async () => {
      const r = await retomarBotAction(c.celular);
      if (!r.ok) setError(r.error ?? "No se pudo retomar.");
    });
  }

  return (
    <tr>
      <td style={{ fontVariantNumeric: "tabular-nums" }}>
        {c.celular}
        {c.enReserva && <span className="staff-chip" style={{ marginLeft: 8 }}>Reservando</span>}
      </td>
      <td>
        {c.estado === "ASESOR" ? (
          <span className="staff-chip" data-estado="alerta">
            Esperando asesor
          </span>
        ) : (
          <span className="staff-muted">Bot</span>
        )}
      </td>
      <td className="staff-muted">{tiempoRelativo(c.ultimoMensajeCliente)}</td>
      <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
        <a
          className="staff-btn staff-btn--ghost"
          href={`https://wa.me/${waNumber}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          Abrir en WhatsApp
        </a>
        {c.estado === "ASESOR" && (
          <Button onClick={retomar} disabled={pending} style={{ marginLeft: 8 }}>
            {pending ? "Retomando…" : "Retomar bot"}
          </Button>
        )}
        {error && (
          <div className="staff-muted" role="alert" style={{ color: "var(--vino)", marginTop: 4 }}>
            {error}
          </div>
        )}
      </td>
    </tr>
  );
}

function tiempoRelativo(iso: string | null): string {
  if (!iso) return "—";
  const then = new Date(iso).getTime();
  const diff = Date.now() - then;
  if (diff < 0) return "ahora";
  const min = Math.floor(diff / 60000);
  if (min < 1) return "hace un momento";
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.floor(h / 24);
  if (d < 30) return `hace ${d} d`;
  return new Date(iso).toLocaleDateString("es-CO", { day: "numeric", month: "short" });
}
