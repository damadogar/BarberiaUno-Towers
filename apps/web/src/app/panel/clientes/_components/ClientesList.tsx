"use client";

import type { CustomerListRow } from "@barberia/db";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";

import { Button, Input, Label } from "@/components/ui";

import { createCustomerAction } from "../actions";

export function ClientesList({
  clientes,
  query,
  canEdit,
}: {
  clientes: CustomerListRow[];
  query: string;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [nuevo, setNuevo] = useState(false);
  const [q, setQ] = useState(query);

  function buscar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const params = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : "";
    router.push(`/panel/clientes${params}`);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="staff-title" style={{ margin: 0 }}>
          Clientes
        </h1>
        {canEdit && <Button onClick={() => setNuevo(true)}>Nuevo cliente</Button>}
      </div>

      <form onSubmit={buscar} className="flex gap-2">
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar por nombre o celular…"
          style={{ maxWidth: 360 }}
          aria-label="Buscar clientes"
        />
        <Button type="submit" variant="ghost">
          Buscar
        </Button>
        {query && (
          <Link href="/panel/clientes" className="staff-switch" style={{ alignSelf: "center" }}>
            Limpiar
          </Link>
        )}
      </form>

      <div className="staff-card">
        {clientes.length === 0 ? (
          <p className="staff-empty">
            {query ? "Ningún cliente coincide con la búsqueda." : "Aún no hay clientes."}
          </p>
        ) : (
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="text-left">
                {["Cliente", "Celular", "Cliente desde", "Citas", "Inasist."].map((h) => (
                  <th
                    key={h}
                    className="px-5 py-3 text-xs font-semibold uppercase tracking-wide text-neutral-500"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {clientes.map((c) => (
                <tr key={c.id} className="border-t border-neutral-100">
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-2">
                      <Link href={`/panel/clientes/${c.id}`} className="staff-link">
                        {c.nombre} {c.apellido}
                      </Link>
                      {c.fidelizado && <span className="staff-chip">Fidelizado</span>}
                    </div>
                  </td>
                  <td className="px-5 py-3 text-neutral-700">{c.celular}</td>
                  <td className="px-5 py-3 text-neutral-700">{c.clienteDesde ?? "—"}</td>
                  <td className="px-5 py-3 text-neutral-700">{c.citasCount}</td>
                  <td className="px-5 py-3">
                    {c.inasistencias > 0 ? (
                      <span style={{ color: "var(--vino)" }}>{c.inasistencias}</span>
                    ) : (
                      <span className="staff-muted">0</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {nuevo && <NuevoClienteDialog onClose={() => setNuevo(false)} />}
    </div>
  );
}

function NuevoClienteDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [f, setF] = useState({
    nombre: "",
    apellido: "",
    celular: "",
    correo: "",
    cumpleanosDia: "",
    cumpleanosMes: "",
    fidelizado: false,
    clienteDesde: "",
    aceptaDatos: false,
    aceptaMarketing: false,
  });
  const [error, setError] = useState<string | null>(null);

  function set<K extends keyof typeof f>(k: K, v: (typeof f)[K]) {
    setF((prev) => ({ ...prev, [k]: v }));
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await createCustomerAction({
        nombre: f.nombre,
        apellido: f.apellido,
        celular: f.celular,
        correo: f.correo || null,
        cumpleanosDia: f.cumpleanosDia ? Number(f.cumpleanosDia) : null,
        cumpleanosMes: f.cumpleanosMes ? Number(f.cumpleanosMes) : null,
        fidelizado: f.fidelizado,
        clienteDesde: f.clienteDesde || null,
        aceptaDatos: f.aceptaDatos,
        aceptaMarketing: f.aceptaMarketing,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      router.push(`/panel/clientes/${res.id}`);
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-md overflow-auto rounded-t-2xl bg-white p-5 sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="staff-card__title">Nuevo cliente</h2>
          <button onClick={onClose} className="text-neutral-400 hover:text-neutral-700" aria-label="Cerrar">
            ✕
          </button>
        </div>
        <form onSubmit={submit} className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="nc-nombre">Nombre</Label>
              <Input id="nc-nombre" required value={f.nombre} onChange={(e) => set("nombre", e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="nc-apellido">Apellido</Label>
              <Input id="nc-apellido" value={f.apellido} onChange={(e) => set("apellido", e.target.value)} />
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="nc-celular">Celular</Label>
            <Input
              id="nc-celular"
              required
              value={f.celular}
              onChange={(e) => set("celular", e.target.value)}
              placeholder="+57…"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="nc-correo">Correo (opcional)</Label>
            <Input id="nc-correo" type="email" value={f.correo} onChange={(e) => set("correo", e.target.value)} />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="nc-dia">Cumple (día)</Label>
              <Input
                id="nc-dia"
                type="number"
                min={1}
                max={31}
                value={f.cumpleanosDia}
                onChange={(e) => set("cumpleanosDia", e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="nc-mes">Mes</Label>
              <Input
                id="nc-mes"
                type="number"
                min={1}
                max={12}
                value={f.cumpleanosMes}
                onChange={(e) => set("cumpleanosMes", e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="nc-desde">Cliente desde</Label>
              <Input
                id="nc-desde"
                type="date"
                value={f.clienteDesde}
                onChange={(e) => set("clienteDesde", e.target.value)}
              />
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm text-neutral-700">
            <input type="checkbox" checked={f.fidelizado} onChange={(e) => set("fidelizado", e.target.checked)} />
            Cliente fidelizado (antiguo)
          </label>
          <label className="flex items-center gap-2 text-sm text-neutral-700">
            <input type="checkbox" checked={f.aceptaDatos} onChange={(e) => set("aceptaDatos", e.target.checked)} />
            Autoriza el tratamiento de sus datos (Ley 1581).
          </label>
          <label className="flex items-center gap-2 text-sm text-neutral-700">
            <input
              type="checkbox"
              checked={f.aceptaMarketing}
              onChange={(e) => set("aceptaMarketing", e.target.checked)}
            />
            Acepta promociones (cumpleaños, ofertas).
          </label>
          {error && <p style={{ color: "var(--vino)", fontSize: 13 }}>{error}</p>}
          <Button type="submit" disabled={pending} style={{ width: "100%", marginTop: 4 }}>
            {pending ? "Creando…" : "Crear cliente"}
          </Button>
        </form>
      </div>
    </div>
  );
}
