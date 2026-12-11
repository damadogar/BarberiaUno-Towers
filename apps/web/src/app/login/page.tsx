import { currentHost, isPlatformHost } from "@/lib/host";
import { getPublicContext } from "@/lib/public-site";

import { LoginForm } from "./_components/LoginForm";
import "../staff.css";

// El wordmark depende del tenant (host) → render dinámico.
export const dynamic = "force-dynamic";

const AVISOS: Record<string, string> = {
  host: "Tu sesión no corresponde a este acceso. Inicia sesión con una cuenta de esta barbería.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ aviso?: string }>;
}) {
  const [ctx, sp, host] = await Promise.all([getPublicContext(), searchParams, currentHost()]);
  // En el host de plataforma (SUPERADMIN) se muestra la marca del producto; en el host de una
  // barbería, su propio wordmark.
  const brandName = isPlatformHost(host) ? "BarberIA" : (ctx?.config.site.brandName ?? "BarberIA");
  const aviso = sp.aviso ? (AVISOS[sp.aviso] ?? null) : null;
  return <LoginForm brandName={brandName} aviso={aviso} />;
}
