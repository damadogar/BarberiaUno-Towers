import { getPublicContext } from "@/lib/public-site";

import { LoginForm } from "./_components/LoginForm";
import "../staff.css";

// El wordmark depende del tenant (host) → render dinámico.
export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const ctx = await getPublicContext();
  // Marca del tenant si el host resuelve a uno servible; si no (p. ej. host de plataforma), el
  // nombre del producto.
  const brandName = ctx?.config.site.brandName ?? "BarberIA";
  return <LoginForm brandName={brandName} />;
}
