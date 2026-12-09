"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";

import { Button, Input, Label } from "@/components/ui";
import { signIn } from "@/lib/auth-client";

import "../staff.css";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    const { error: signInError } = await signIn.email({ email, password });
    setLoading(false);
    if (signInError) {
      setError("Correo o contraseña incorrectos.");
      return;
    }
    router.push("/panel");
    router.refresh();
  }

  return (
    <main className="staff staff-login">
      <div className="staff-login__photo" aria-hidden="true">
        <div className="staff-login__brand">BARBERDEMO</div>
        <p className="staff-login__tag">
          El oficio del buen corte.
          <br />
          Acceso exclusivo del equipo.
        </p>
      </div>

      <div className="staff-login__panel">
        <span className="staff-login__eyebrow">Acceso del equipo</span>
        <h1 className="staff-login__title">Ingresa a tu barbería</h1>
        <p className="staff-login__sub">Administradores y barberos. Usa tu cuenta del personal.</p>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="email">Correo</Label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="tucorreo@barberia.co"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="password">Contraseña</Label>
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
            />
          </div>
          {error ? (
            <p role="alert" style={{ color: "var(--vino)", fontSize: 13 }}>
              {error}
            </p>
          ) : null}
          <Button type="submit" disabled={loading} style={{ width: "100%", marginTop: 4 }}>
            {loading ? "Ingresando…" : "Ingresar"}
          </Button>
        </form>
      </div>
    </main>
  );
}
