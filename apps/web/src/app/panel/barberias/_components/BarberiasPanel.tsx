"use client";

import {
  PLAN_IDS,
  VERTICALS,
  type PlanId,
  type SubscriptionStatusId,
  type Vertical,
} from "@barberia/core";
import type { TenantListRow } from "@barberia/db";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Button, Card, CardContent, CardHeader, CardTitle, Input } from "@/components/ui";

import { createTenantAction } from "../actions";

export const PLAN_LABEL: Record<PlanId, string> = {
  BASICO: "Básico",
  PRO: "Pro",
  PREMIUM: "Premium",
};

export const VERTICAL_LABEL: Record<Vertical, string> = {
  barberia: "Barbería",
  peluqueria: "Peluquería",
};

export const ESTADO_LABEL: Record<SubscriptionStatusId, string> = {
  ACTIVA: "Activa",
  EN_MORA: "En mora",
  SUSPENDIDA: "Suspendida",
};

const ESTADO_COLOR: Record<SubscriptionStatusId, string> = {
  ACTIVA: "#3f9d6b",
  EN_MORA: "var(--acero)",
  SUSPENDIDA: "var(--vino)",
};

export function EstadoBadge({ estado }: { estado: SubscriptionStatusId }) {
  return (
    <span className="staff-chip" style={{ color: ESTADO_COLOR[estado] }}>
      {ESTADO_LABEL[estado]}
    </span>
  );
}

export function BarberiasPanel({ tenants }: { tenants: TenantListRow[] }) {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="staff-title" style={{ margin: 0 }}>
        Barberías de la red
      </h1>
      <p className="staff-muted" style={{ marginTop: -12 }}>
        Da de alta barberías y entra a cada una para fijar su plan, estado de suscripción y módulos.
      </p>

      <NuevaBarberiaCard />
      <ListaCard tenants={tenants} />
    </div>
  );
}

function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function NuevaBarberiaCard() {
  const router = useRouter();
  const [nombre, setNombre] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTocado, setSlugTocado] = useState(false);
  const [plan, setPlan] = useState<PlanId>("PRO");
  const [vertical, setVertical] = useState<Vertical>("barberia");
  const [valorMensual, setValorMensual] = useState("80000");
  const [diaCorte, setDiaCorte] = useState("1");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const slugEfectivo = slugTocado ? slug : slugify(nombre);

  function crear() {
    setError(null);
    start(async () => {
      const r = await createTenantAction({
        nombre,
        slug: slugEfectivo,
        plan,
        vertical,
        valorMensual: Number(valorMensual) || 0,
        diaCorte: Number(diaCorte) || 1,
      });
      if (r.ok) router.push(`/panel/barberias/${r.id}`);
      else setError(r.error);
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Nueva barbería</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex flex-wrap items-end gap-3">
          <label className="staff-field" style={{ minWidth: 220 }}>
            <span className="staff-label">Nombre</span>
            <Input
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              placeholder="Barbería Centro"
            />
          </label>
          <label className="staff-field" style={{ minWidth: 200 }}>
            <span className="staff-label">Identificador (slug)</span>
            <Input
              value={slugEfectivo}
              onChange={(e) => {
                setSlugTocado(true);
                setSlug(e.target.value);
              }}
              placeholder="barberia-centro"
            />
          </label>
          <label className="staff-field" style={{ minWidth: 140 }}>
            <span className="staff-label">Tipo de negocio</span>
            <select
              className="staff-input"
              value={vertical}
              onChange={(e) => setVertical(e.target.value as Vertical)}
            >
              {VERTICALS.map((v) => (
                <option key={v} value={v}>
                  {VERTICAL_LABEL[v]}
                </option>
              ))}
            </select>
          </label>
          <label className="staff-field" style={{ minWidth: 140 }}>
            <span className="staff-label">Plan</span>
            <select
              className="staff-input"
              value={plan}
              onChange={(e) => setPlan(e.target.value as PlanId)}
            >
              {PLAN_IDS.map((p) => (
                <option key={p} value={p}>
                  {PLAN_LABEL[p]}
                </option>
              ))}
            </select>
          </label>
          <label className="staff-field" style={{ minWidth: 140 }}>
            <span className="staff-label">Valor mensual</span>
            <Input
              type="number"
              min={0}
              value={valorMensual}
              onChange={(e) => setValorMensual(e.target.value)}
            />
          </label>
          <label className="staff-field" style={{ minWidth: 110 }}>
            <span className="staff-label">Día de corte</span>
            <Input
              type="number"
              min={1}
              max={28}
              value={diaCorte}
              onChange={(e) => setDiaCorte(e.target.value)}
            />
          </label>
          <Button onClick={crear} disabled={pending || nombre.trim().length < 2}>
            {pending ? "Creando…" : "Crear barbería"}
          </Button>
          {error && <span style={{ color: "var(--vino)", fontSize: 13 }}>{error}</span>}
        </div>
        <p className="staff-muted" style={{ marginTop: 12, fontSize: 12 }}>
          Se crea con suscripción activa y una plantilla base según el tipo de negocio: marca,
          textos y un catálogo de ejemplo (servicios y profesionales) listos para editar. Para que
          alguien pueda entrar a administrarla, crea luego su usuario ADMIN (login del personal).
        </p>
      </CardContent>
    </Card>
  );
}

function ListaCard({ tenants }: { tenants: TenantListRow[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Barberías</CardTitle>
        <span className="staff-muted">{tenants.length} en total</span>
      </CardHeader>
      {tenants.length === 0 ? (
        <CardContent>
          <p className="staff-empty">Aún no hay barberías. Crea la primera arriba.</p>
        </CardContent>
      ) : (
        <table className="staff-table">
          <thead>
            <tr>
              <th>Barbería</th>
              <th>Plan</th>
              <th>Suscripción</th>
              <th style={{ textAlign: "right" }}>Barberos</th>
              <th style={{ textAlign: "right" }}>Clientes</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {tenants.map((t) => (
              <tr key={t.id}>
                <td>
                  <Link className="staff-link" href={`/panel/barberias/${t.id}`}>
                    {t.nombre}
                  </Link>
                  <div className="staff-muted" style={{ fontSize: 12 }}>
                    {t.slug}
                  </div>
                </td>
                <td>{PLAN_LABEL[t.plan]}</td>
                <td>
                  <EstadoBadge estado={t.estadoSuscripcion} />
                </td>
                <td style={{ textAlign: "right" }}>{t.barberos}</td>
                <td style={{ textAlign: "right" }}>{t.clientes}</td>
                <td style={{ textAlign: "right" }}>
                  <Link className="staff-link" href={`/panel/barberias/${t.id}`}>
                    Configurar
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}
