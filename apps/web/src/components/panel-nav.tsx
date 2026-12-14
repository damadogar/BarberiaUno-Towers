"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type NavItem = { href: string; label: string; badge?: number };

// Navegación del panel con marcado de la sección activa (acento acero).
// Activo = la ruta actual es el enlace o cuelga de él (p. ej. /panel/agenda/…).
export function PanelNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();

  function isActive(href: string): boolean {
    if (href === "/panel") return pathname === "/panel";
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  return (
    <nav className="staff-nav" aria-label="Secciones del panel">
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          className="staff-nav__link"
          aria-current={isActive(item.href) ? "page" : undefined}
        >
          <span>{item.label}</span>
          {item.badge && item.badge > 0 ? (
            <span
              className="staff-nav__badge"
              aria-label={`${item.badge} esperando atención`}
            >
              {item.badge > 99 ? "99+" : item.badge}
            </span>
          ) : null}
        </Link>
      ))}
    </nav>
  );
}
