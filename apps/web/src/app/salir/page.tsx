"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useEffect } from "react";

import { signOut } from "@/lib/auth-client";

import "../staff.css";

/**
 * Cierra la sesión del personal y redirige al login. La usa el guard del panel (MT-4) cuando la
 * sesión no corresponde al host. Es una página cliente (no un route handler) para que funcione
 * también con la navegación suave del enrutador: el cierre de sesión limpia la cookie en el
 * navegador y luego redirige al login con el aviso.
 */
function SalirInner() {
  const sp = useSearchParams();

  useEffect(() => {
    void (async () => {
      try {
        await signOut();
      } catch {
        // Si el cierre falla, igual vamos al login (el guard volverá a actuar).
      }
      const aviso = sp.get("aviso");
      // Navegación dura: garantiza URL + query (el aviso) y un estado limpio tras el cierre.
      window.location.replace(`/login${aviso ? `?aviso=${encodeURIComponent(aviso)}` : ""}`);
    })();
  }, [sp]);

  return (
    <main className="staff" style={{ display: "grid", placeItems: "center", minHeight: "100svh" }}>
      <p style={{ color: "var(--ink-2)", fontSize: 14 }}>Cerrando sesión…</p>
    </main>
  );
}

export default function SalirPage() {
  return (
    <Suspense fallback={null}>
      <SalirInner />
    </Suspense>
  );
}
