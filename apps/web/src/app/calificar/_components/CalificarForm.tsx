"use client";

import { useState } from "react";

import { submitRatingAction } from "../actions";

interface Props {
  token: string;
  barberoNombre: string;
  servicioNombre: string;
  googleReviewUrl: string | null;
}

const CRITERIOS = [
  { key: "barbero", label: "Tu barbero" },
  { key: "servicio", label: "El servicio" },
  { key: "herramientas", label: "Las herramientas" },
  { key: "higiene", label: "La higiene" },
] as const;

type CriterioKey = (typeof CRITERIOS)[number]["key"];

function Estrellas({
  valor,
  onChange,
  label,
}: {
  valor: number;
  onChange: (n: number) => void;
  label: string;
}) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
      <span style={{ color: "var(--ink-2)", fontSize: 14 }}>{label}</span>
      <div role="radiogroup" aria-label={label} style={{ display: "flex", gap: 4 }}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={valor === n}
            aria-label={`${n} de 5`}
            onClick={() => onChange(n)}
            style={{
              background: "none",
              border: "none",
              cursor: "pointer",
              fontSize: 26,
              lineHeight: 1,
              padding: 2,
              color: n <= valor ? "var(--acero)" : "var(--line)",
            }}
          >
            ★
          </button>
        ))}
      </div>
    </div>
  );
}

export function CalificarForm({ token, barberoNombre, servicioNombre, googleReviewUrl }: Props) {
  const [scores, setScores] = useState<Record<CriterioKey, number>>({
    barbero: 0,
    servicio: 0,
    herramientas: 0,
    higiene: 0,
  });
  const [comentario, setComentario] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listo, setListo] = useState(false);

  const promedio =
    (scores.barbero + scores.servicio + scores.herramientas + scores.higiene) / 4;
  const completo = CRITERIOS.every((c) => scores[c.key] >= 1);

  async function enviar() {
    setError(null);
    if (!completo) {
      setError("Danos una puntuación en los cuatro puntos.");
      return;
    }
    setEnviando(true);
    const res = await submitRatingAction(token, scores, comentario);
    setEnviando(false);
    if (res.ok || res.yaCalificada) {
      setListo(true);
    } else {
      setError(res.error ?? "No se pudo guardar. Intenta de nuevo.");
    }
  }

  if (listo) {
    const recomienda = promedio >= 4 && googleReviewUrl;
    return (
      <div>
        <h1 className="staff-title" style={{ margin: "0 0 6px" }}>
          ¡Gracias por tu calificación!
        </h1>
        <p style={{ color: "var(--ink-2)", fontSize: 14, margin: "0 0 20px" }}>
          Tu opinión nos ayuda a mejorar.
        </p>
        {recomienda ? (
          <>
            <p style={{ color: "var(--ink-2)", fontSize: 14, margin: "0 0 12px" }}>
              ¿Nos dejarías una reseña pública? Toma menos de un minuto.
            </p>
            <a
              className="staff-btn staff-btn--primary"
              href={googleReviewUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{ display: "inline-block", textDecoration: "none" }}
            >
              Dejar una reseña
            </a>
          </>
        ) : null}
      </div>
    );
  }

  return (
    <div>
      <h1 className="staff-title" style={{ margin: "0 0 6px" }}>
        ¿Cómo estuvo tu visita?
      </h1>
      <p style={{ color: "var(--ink-2)", fontSize: 14, margin: "0 0 20px" }}>
        {servicioNombre} con {barberoNombre}. Califica de 1 a 5 estrellas.
      </p>

      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {CRITERIOS.map((c) => (
          <Estrellas
            key={c.key}
            label={c.label}
            valor={scores[c.key]}
            onChange={(n) => setScores((s) => ({ ...s, [c.key]: n }))}
          />
        ))}
      </div>

      <label className="staff-label" style={{ display: "block", marginTop: 18 }}>
        Comentario (opcional)
        <textarea
          className="staff-input"
          value={comentario}
          onChange={(e) => setComentario(e.target.value)}
          rows={3}
          maxLength={1000}
          style={{ marginTop: 6, resize: "vertical" }}
          placeholder="Cuéntanos qué tal estuvo"
        />
      </label>

      {error ? (
        <p style={{ color: "var(--vino)", fontSize: 13, marginTop: 12 }}>{error}</p>
      ) : null}

      <button
        type="button"
        className="staff-btn staff-btn--primary"
        onClick={enviar}
        disabled={enviando}
        style={{ marginTop: 18, width: "100%" }}
      >
        {enviando ? "Enviando…" : "Enviar calificación"}
      </button>
    </div>
  );
}
