"use client";

import { FORMAS_ROSTRO, TIPOS_CABELLO } from "@barberia/core";
import type { StyleRow } from "@barberia/db";
import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";

import { Button, Input, Label } from "@/components/ui";

import { createStyleAction, setStyleActiveAction, updateStyleAction } from "../actions";

export function EstiloCatalogo({ estilos }: { estilos: StyleRow[] }) {
  const [editando, setEditando] = useState<StyleRow | null>(null);
  const [creando, setCreando] = useState(false);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="staff-title" style={{ margin: 0 }}>
          Asesor de estilo · catálogo
        </h1>
        <Button onClick={() => setCreando(true)}>Nuevo estilo</Button>
      </div>

      <p className="staff-muted" style={{ marginTop: -4, maxWidth: 680 }}>
        Etiqueta cada estilo con las formas de rostro y los tipos de cabello a los que le va bien. El
        asesor cruza esas etiquetas con el análisis del rostro para recomendarle 3 al cliente.
      </p>

      <div className="staff-card">
        {estilos.length === 0 ? (
          <p className="staff-empty">Aún no hay estilos. Crea el primero con “Nuevo estilo”.</p>
        ) : (
          <table className="staff-table">
            <thead>
              <tr>
                <th>Estilo</th>
                <th>Formas de rostro</th>
                <th>Cabello</th>
                <th>Barba</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {estilos.map((s) => (
                <EstiloRow key={s.id} estilo={s} onEdit={() => setEditando(s)} />
              ))}
            </tbody>
          </table>
        )}
      </div>

      {creando && <EstiloDialog onClose={() => setCreando(false)} />}
      {editando && <EstiloDialog estilo={editando} onClose={() => setEditando(null)} />}
    </div>
  );
}

function EstiloRow({ estilo, onEdit }: { estilo: StyleRow; onEdit: () => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function toggle() {
    setError(null);
    startTransition(async () => {
      const res = await setStyleActiveAction(estilo.id, !estilo.activo);
      if (!res.ok) setError(res.error);
      else router.refresh();
    });
  }

  return (
    <tr>
      <td>
        <div className="flex items-center gap-3">
          <span
            className={`staff-avatar${estilo.imagen ? "" : " mono"}`}
            style={estilo.imagen ? { backgroundImage: `url("${estilo.imagen}")` } : undefined}
            aria-hidden="true"
          >
            {estilo.imagen ? "" : "✂"}
          </span>
          <button className="staff-link" onClick={onEdit} style={{ background: "none", border: 0, cursor: "pointer" }}>
            {estilo.nombre}
          </button>
        </div>
      </td>
      <td>
        <Etiquetas valores={estilo.formasRostro} />
      </td>
      <td>
        <Etiquetas valores={estilo.tiposCabello} />
      </td>
      <td>{estilo.incluyeBarba ? <span className="staff-muted">Incluye</span> : <span className="staff-muted">—</span>}</td>
      <td>
        <button
          className="staff-switch"
          data-on={estilo.activo}
          onClick={toggle}
          disabled={pending}
          title={estilo.activo ? "Desactivar" : "Activar"}
        >
          <span className="staff-switch__dot" />
          {estilo.activo ? "Activo" : "Inactivo"}
        </button>
        {error && <p style={{ color: "var(--vino)", fontSize: 12, marginTop: 4 }}>{error}</p>}
      </td>
    </tr>
  );
}

function Etiquetas({ valores }: { valores: string[] }) {
  if (valores.length === 0) return <span className="staff-muted">—</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {valores.map((v) => (
        <span key={v} className="staff-chip" style={{ textTransform: "capitalize" }}>
          {v}
        </span>
      ))}
    </div>
  );
}

function EstiloDialog({ estilo, onClose }: { estilo?: StyleRow; onClose: () => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [nombre, setNombre] = useState(estilo?.nombre ?? "");
  const [imagen, setImagen] = useState(estilo?.imagen ?? "");
  const [formas, setFormas] = useState<string[]>(estilo?.formasRostro ?? []);
  const [cabellos, setCabellos] = useState<string[]>(estilo?.tiposCabello ?? []);
  const [barba, setBarba] = useState(estilo?.incluyeBarba ?? false);
  const [error, setError] = useState<string | null>(null);

  const esEdicion = !!estilo;

  function toggleEn(lista: string[], set: (v: string[]) => void, valor: string) {
    set(lista.includes(valor) ? lista.filter((v) => v !== valor) : [...lista, valor]);
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const payload = {
      nombre,
      imagen: imagen.trim() || null,
      formasRostro: formas,
      tiposCabello: cabellos,
      incluyeBarba: barba,
    };
    startTransition(async () => {
      const res = esEdicion
        ? await updateStyleAction(estilo.id, payload)
        : await createStyleAction(payload);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      router.refresh();
      onClose();
    });
  }

  return (
    <div className="staff-dialog-overlay" onClick={onClose}>
      <div className="staff-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="staff-dialog__head">
          <h2 className="staff-dialog__title">{esEdicion ? "Editar estilo" : "Nuevo estilo"}</h2>
          <button onClick={onClose} className="staff-dialog__close" aria-label="Cerrar">
            ✕
          </button>
        </div>
        <form onSubmit={submit} className="staff-dialog__body flex flex-col gap-4">
          <div className="staff-field">
            <Label htmlFor="es-nombre">Nombre</Label>
            <Input
              id="es-nombre"
              required
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              placeholder="p. ej. Fade medio con barba"
            />
          </div>
          <div className="staff-field">
            <Label htmlFor="es-imagen">Imagen de referencia (URL)</Label>
            <Input
              id="es-imagen"
              value={imagen}
              onChange={(e) => setImagen(e.target.value)}
              placeholder="https://… (opcional)"
            />
          </div>

          <div className="staff-field">
            <Label>Formas de rostro</Label>
            <div className="flex flex-wrap gap-2">
              {FORMAS_ROSTRO.map((f) => (
                <button
                  type="button"
                  key={f}
                  className="staff-chip staff-chip--sel"
                  data-on={formas.includes(f)}
                  onClick={() => toggleEn(formas, setFormas, f)}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          <div className="staff-field">
            <Label>Tipos de cabello</Label>
            <div className="flex flex-wrap gap-2">
              {TIPOS_CABELLO.map((c) => (
                <button
                  type="button"
                  key={c}
                  className="staff-chip staff-chip--sel"
                  data-on={cabellos.includes(c)}
                  onClick={() => toggleEn(cabellos, setCabellos, c)}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          <label className="staff-check-row">
            <input
              type="checkbox"
              className="staff-check"
              checked={barba}
              onChange={(e) => setBarba(e.target.checked)}
            />
            <span>Incluye diseño de barba</span>
          </label>

          {error && <p style={{ color: "var(--vino)", fontSize: 13 }}>{error}</p>}
          <Button type="submit" disabled={pending} style={{ width: "100%" }}>
            {pending ? "Guardando…" : esEdicion ? "Guardar cambios" : "Crear estilo"}
          </Button>
        </form>
      </div>
    </div>
  );
}
