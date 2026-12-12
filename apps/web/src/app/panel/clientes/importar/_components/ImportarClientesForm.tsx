"use client";

import { useRef, useState, useTransition } from "react";

import { Button } from "@/components/ui";

import { type ImportActionResult, importCustomersAction } from "../actions";

const PLANTILLA =
  "nombre,apellido,celular,correo,cumpleanos,acepta_marketing,fidelizado,cliente_desde\n" +
  "Ana,García,3001234567,ana@correo.com,15/03/1990,si,no,2024-01-10\n" +
  "Luis,Pérez,3017654321,,,no,no,\n";

function descargarPlantilla() {
  const blob = new Blob([PLANTILLA], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "plantilla-clientes.csv";
  a.click();
  URL.revokeObjectURL(url);
}

export function ImportarClientesForm() {
  const [pending, startTransition] = useTransition();
  const [consent, setConsent] = useState(false);
  const [nombreArchivo, setNombreArchivo] = useState<string | null>(null);
  const [texto, setTexto] = useState<string | null>(null);
  const [res, setRes] = useState<ImportActionResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    setError(null);
    setRes(null);
    const file = e.target.files?.[0];
    if (!file) {
      setTexto(null);
      setNombreArchivo(null);
      return;
    }
    setNombreArchivo(file.name);
    setTexto(await file.text());
  }

  function importar() {
    setError(null);
    setRes(null);
    if (!texto) {
      setError("Elige un archivo CSV primero.");
      return;
    }
    if (!consent) {
      setError("Debes confirmar la autorización de tratamiento de datos (Ley 1581).");
      return;
    }
    startTransition(async () => {
      const r = await importCustomersAction(texto, consent);
      if (!r.ok) {
        setError(r.error ?? "No se pudo importar.");
        setRes(r);
      } else {
        setRes(r);
        if (fileRef.current) fileRef.current.value = "";
        setTexto(null);
        setNombreArchivo(null);
      }
    });
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="staff-card">
        <div className="staff-card__head">
          <h2 className="staff-card__title">Importar clientes desde CSV</h2>
          <span className="staff-muted">
            El archivo debe tener encabezado. Columnas: <b>nombre</b> y <b>celular</b> (obligatorias);
            opcionales: apellido, correo, cumpleanos (DD/MM o DD/MM/AAAA), acepta_marketing,
            fidelizado, cliente_desde (AAAA-MM-DD). Los celulares se normalizan a formato
            internacional.
          </span>
        </div>
        <div className="staff-card__body flex flex-col gap-4">
          <button type="button" className="staff-switch" onClick={descargarPlantilla} style={{ alignSelf: "flex-start" }}>
            Descargar plantilla
          </button>

          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            onChange={onFile}
            className="staff-input"
          />
          {nombreArchivo && <span className="staff-muted">Archivo: {nombreArchivo}</span>}

          <label className="staff-check-row">
            <input
              type="checkbox"
              className="staff-check"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
            />
            <span className="staff-check-row__text">
              <b>Confirmo la autorización de tratamiento de datos (Ley 1581)</b>
              <span>
                Declaro que los titulares autorizaron el tratamiento de sus datos. El envío de
                promociones solo se activa para quien lo marque en la columna de marketing.
              </span>
            </span>
          </label>

          <div className="flex items-center gap-3">
            <Button onClick={importar} disabled={pending}>
              {pending ? "Importando…" : "Importar"}
            </Button>
            {error && <span style={{ fontSize: 13, color: "var(--vino)" }}>{error}</span>}
          </div>
        </div>
      </div>

      {res?.resultado && (
        <div className="staff-card">
          <div className="staff-card__head">
            <h2 className="staff-card__title">Resultado</h2>
            <span className="staff-muted">{res.total ?? 0} filas de datos leídas.</span>
          </div>
          <div className="staff-card__body flex flex-col gap-3">
            <div className="flex flex-wrap gap-6">
              <Metrica label="Creados" valor={res.resultado.creados} />
              <Metrica label="Actualizados" valor={res.resultado.actualizados} />
              <Metrica label="Omitidos" valor={res.resultado.omitidos} />
            </div>
            <Errores
              parseo={res.erroresParseo ?? []}
              importacion={res.resultado.errores}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function Metrica({ label, valor }: { label: string; valor: number }) {
  return (
    <div>
      <div style={{ fontSize: 28, fontFamily: "var(--font-display, inherit)" }}>{valor}</div>
      <div className="staff-muted">{label}</div>
    </div>
  );
}

function Errores({
  parseo,
  importacion,
}: {
  parseo: { linea: number; mensaje: string }[];
  importacion: { celular?: string; mensaje: string }[];
}) {
  const total = parseo.length + importacion.length;
  if (total === 0) {
    return <p className="staff-muted">Sin errores.</p>;
  }
  const items = [
    ...parseo.map((e) => `Línea ${e.linea}: ${e.mensaje}`),
    ...importacion.map((e) => `${e.celular ? e.celular + ": " : ""}${e.mensaje}`),
  ];
  return (
    <div>
      <p style={{ color: "var(--vino)", fontSize: 13, marginBottom: 6 }}>
        {total} fila{total === 1 ? "" : "s"} con aviso:
      </p>
      <ul style={{ fontSize: 13, color: "var(--ink-2)", maxHeight: 220, overflow: "auto", paddingLeft: 18 }}>
        {items.slice(0, 50).map((t, i) => (
          <li key={i}>{t}</li>
        ))}
        {items.length > 50 && <li>… y {items.length - 50} más.</li>}
      </ul>
    </div>
  );
}
