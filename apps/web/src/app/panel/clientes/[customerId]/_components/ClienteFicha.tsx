"use client";

import type { CustomerDetail, CustomerLoyalty } from "@barberia/db";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";

import { Button, Input, Label } from "@/components/ui";

import { updateCustomerAction } from "../../actions";

const COP = new Intl.NumberFormat("es-CO", {
  style: "currency",
  currency: "COP",
  maximumFractionDigits: 0,
});

const ESTADO_LABEL: Record<string, string> = {
  PENDIENTE: "Pendiente",
  CONFIRMADA: "Confirmada",
  ATENDIDA: "Atendida",
  NO_LLEGO: "No llegó",
  CANCELADA: "Cancelada",
};
const ESTADO_BADGE: Record<string, string> = {
  PENDIENTE: "bg-amber-100 text-amber-800",
  CONFIRMADA: "bg-sky-100 text-sky-800",
  ATENDIDA: "bg-emerald-100 text-emerald-800",
  NO_LLEGO: "bg-rose-100 text-rose-800",
  CANCELADA: "bg-neutral-200 text-neutral-500",
};

function waLink(celular: string): string {
  return `https://wa.me/${celular.replace(/[^0-9]/g, "")}`;
}

export function ClienteFicha({
  detail,
  loyalty,
  tz,
  canEdit,
}: {
  detail: CustomerDetail;
  loyalty: CustomerLoyalty;
  tz: string;
  canEdit: boolean;
}) {
  const fmtFecha = new Intl.DateTimeFormat("es-CO", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: tz,
  });

  return (
    <div className="flex flex-col gap-6">
      <Link href="/panel/clientes" className="staff-link" style={{ fontWeight: 500 }}>
        ← Clientes
      </Link>

      <Cabecera detail={detail} canEdit={canEdit} />

      {(loyalty.disponibles > 0 || loyalty.faltan != null) && (
        <div
          className="staff-card"
          style={{ padding: "12px 16px", display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}
        >
          {loyalty.disponibles > 0 && (
            <span className="staff-chip" style={{ borderColor: "var(--cobre)", color: "var(--cobre)" }}>
              {loyalty.disponibles} corte{loyalty.disponibles > 1 ? "s" : ""} gratis disponible
              {loyalty.disponibles > 1 ? "s" : ""}
            </span>
          )}
          <span className="staff-muted">
            {loyalty.atendidas} atendidos
            {loyalty.faltan != null
              ? ` · faltan ${loyalty.faltan} para el próximo corte gratis`
              : ""}
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat k="Gasto total" v={COP.format(detail.gastoTotal)} sub="servicios atendidos" />
        <Stat k="Citas" v={String(detail.citasCount)} sub={`${detail.citasAtendidas} atendidas`} />
        <Stat
          k="Inasistencias"
          v={String(detail.inasistencias)}
          sub={detail.inasistencias > 0 ? "revisar" : "al día"}
          alert={detail.inasistencias > 0}
        />
        <Stat k="Barbero preferido" v={detail.barberoPreferido ?? "—"} sub="por frecuencia" small />
      </div>

      <Datos detail={detail} />

      <div className="staff-card">
        <div className="staff-card__head">
          <h2 className="staff-card__title">Historial de citas</h2>
          <span className="staff-muted">Las más recientes primero.</span>
        </div>
        <div className="staff-card__body">
          {detail.historial.length === 0 ? (
            <p className="staff-empty">Este cliente aún no tiene citas.</p>
          ) : (
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="text-left">
                  {["Fecha", "Servicio", "Barbero", "Estado", "Cobrado"].map((h) => (
                    <th
                      key={h}
                      className="px-3 py-2 text-xs font-semibold uppercase tracking-wide text-neutral-500"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {detail.historial.map((h) => (
                  <tr key={h.id} className="border-t border-neutral-100">
                    <td className="px-3 py-2 text-neutral-700">{fmtFecha.format(new Date(h.inicio))}</td>
                    <td className="px-3 py-2">{h.servicio}</td>
                    <td className="px-3 py-2 text-neutral-700">{h.barbero}</td>
                    <td className="px-3 py-2">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${ESTADO_BADGE[h.estado] ?? ""}`}
                      >
                        {ESTADO_LABEL[h.estado] ?? h.estado}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-neutral-700">
                      {h.valorCobrado != null ? COP.format(h.valorCobrado) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

function Stat({
  k,
  v,
  sub,
  alert,
  small,
}: {
  k: string;
  v: string;
  sub: string;
  alert?: boolean;
  small?: boolean;
}) {
  return (
    <div className="staff-card" style={{ padding: 18 }}>
      <div style={{ fontSize: 12, letterSpacing: ".1em", textTransform: "uppercase", color: "var(--ink-3)" }}>
        {k}
      </div>
      <p
        className="staff-metric"
        style={{ fontSize: small ? 20 : 30, color: alert ? "var(--vino)" : undefined, fontFamily: small ? "var(--font-ui)" : undefined, fontWeight: small ? 600 : undefined }}
      >
        {v}
      </p>
      <div className="staff-muted" style={{ marginTop: 6 }}>
        {sub}
      </div>
    </div>
  );
}

function Cabecera({ detail, canEdit }: { detail: CustomerDetail; canEdit: boolean }) {
  const [editar, setEditar] = useState(false);
  return (
    <div className="staff-card" style={{ padding: 20 }}>
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex-1">
          <h1 className="staff-title" style={{ margin: 0 }}>
            {detail.nombre} {detail.apellido}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <span className="staff-muted">{detail.celular}</span>
            {detail.fidelizado && <span className="staff-chip">Fidelizado</span>}
            {detail.aceptaMarketing && <span className="staff-chip">Acepta promociones</span>}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <a className="staff-btn staff-btn--ghost" href={waLink(detail.celular)} target="_blank" rel="noopener">
            WhatsApp
          </a>
          {canEdit && (
            <Button variant="ghost" onClick={() => setEditar(true)}>
              Editar
            </Button>
          )}
        </div>
      </div>
      {editar && <EditarDialog detail={detail} onClose={() => setEditar(false)} />}
    </div>
  );
}

function Datos({ detail }: { detail: CustomerDetail }) {
  const cumple =
    detail.cumpleanosDia && detail.cumpleanosMes
      ? `${String(detail.cumpleanosDia).padStart(2, "0")}/${String(detail.cumpleanosMes).padStart(2, "0")}${detail.cumpleanosAno ? `/${detail.cumpleanosAno}` : ""}`
      : "—";
  const items: { k: string; v: string }[] = [
    { k: "Correo", v: detail.correo ?? "—" },
    { k: "Cumpleaños", v: cumple },
    { k: "Cliente desde", v: detail.clienteDesde ?? "—" },
    { k: "Estilos elegidos", v: detail.estilos.length ? detail.estilos.join(", ") : "—" },
  ];
  return (
    <div className="staff-card">
      <div className="staff-card__head">
        <h2 className="staff-card__title">Datos</h2>
      </div>
      <div className="staff-card__body">
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {items.map((it) => (
            <div key={it.k}>
              <dt className="staff-muted">{it.k}</dt>
              <dd className="text-sm text-neutral-800">{it.v}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}

function EditarDialog({ detail, onClose }: { detail: CustomerDetail; onClose: () => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [f, setF] = useState({
    nombre: detail.nombre,
    apellido: detail.apellido,
    correo: detail.correo ?? "",
    cumpleanosDia: detail.cumpleanosDia?.toString() ?? "",
    cumpleanosMes: detail.cumpleanosMes?.toString() ?? "",
    cumpleanosAno: detail.cumpleanosAno?.toString() ?? "",
    clienteDesde: detail.clienteDesde ?? "",
    fidelizado: detail.fidelizado,
    aceptaMarketing: detail.aceptaMarketing,
  });
  const [error, setError] = useState<string | null>(null);

  function set<K extends keyof typeof f>(k: K, v: (typeof f)[K]) {
    setF((prev) => ({ ...prev, [k]: v }));
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await updateCustomerAction(detail.id, {
        nombre: f.nombre,
        apellido: f.apellido,
        correo: f.correo || null,
        cumpleanosDia: f.cumpleanosDia ? Number(f.cumpleanosDia) : null,
        cumpleanosMes: f.cumpleanosMes ? Number(f.cumpleanosMes) : null,
        cumpleanosAno: f.cumpleanosAno ? Number(f.cumpleanosAno) : null,
        clienteDesde: f.clienteDesde || null,
        fidelizado: f.fidelizado,
        aceptaMarketing: f.aceptaMarketing,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      onClose();
      router.refresh();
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
          <h2 className="staff-card__title">Editar cliente</h2>
          <button onClick={onClose} className="text-neutral-400 hover:text-neutral-700" aria-label="Cerrar">
            ✕
          </button>
        </div>
        <form onSubmit={submit} className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ec-nombre">Nombre</Label>
              <Input id="ec-nombre" required value={f.nombre} onChange={(e) => set("nombre", e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ec-apellido">Apellido</Label>
              <Input id="ec-apellido" value={f.apellido} onChange={(e) => set("apellido", e.target.value)} />
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ec-correo">Correo</Label>
            <Input id="ec-correo" type="email" value={f.correo} onChange={(e) => set("correo", e.target.value)} />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ec-dia">Cumple (día)</Label>
              <Input
                id="ec-dia"
                type="number"
                min={1}
                max={31}
                value={f.cumpleanosDia}
                onChange={(e) => set("cumpleanosDia", e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ec-mes">Mes</Label>
              <Input
                id="ec-mes"
                type="number"
                min={1}
                max={12}
                value={f.cumpleanosMes}
                onChange={(e) => set("cumpleanosMes", e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ec-ano">Año</Label>
              <Input
                id="ec-ano"
                type="number"
                value={f.cumpleanosAno}
                onChange={(e) => set("cumpleanosAno", e.target.value)}
              />
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ec-desde">Cliente desde</Label>
            <Input
              id="ec-desde"
              type="date"
              value={f.clienteDesde}
              onChange={(e) => set("clienteDesde", e.target.value)}
            />
          </div>
          <label className="flex items-center gap-2 text-sm text-neutral-700">
            <input type="checkbox" checked={f.fidelizado} onChange={(e) => set("fidelizado", e.target.checked)} />
            Cliente fidelizado
          </label>
          <label className="flex items-center gap-2 text-sm text-neutral-700">
            <input
              type="checkbox"
              checked={f.aceptaMarketing}
              onChange={(e) => set("aceptaMarketing", e.target.checked)}
            />
            Acepta promociones
          </label>
          {error && <p style={{ color: "var(--vino)", fontSize: 13 }}>{error}</p>}
          <Button type="submit" disabled={pending} style={{ width: "100%", marginTop: 4 }}>
            {pending ? "Guardando…" : "Guardar cambios"}
          </Button>
        </form>
      </div>
    </div>
  );
}
