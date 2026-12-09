import type { Metadata } from "next";
import type { ReactNode } from "react";

import SiteEffects from "./_components/SiteEffects";
import "./sitio.css";

export const metadata: Metadata = {
  title: "BarberDemo · Barbería en Bogotá",
  description:
    "Barbería moderna en Chapinero, Bogotá. Fades de precisión, barba a navaja y ritual de toalla caliente. Reserva tu cita en línea en un minuto.",
};

// Imágenes del fondo cinematográfico (crossfade al hacer scroll). Se cargan diferidas.
const CINE = [
  "/images/hero-16x9.jpg",
  "/images/interior-01.jpg",
  "/images/servicio-afeitado.jpg",
  "/images/producto-flatlay.jpg",
  "/images/fachada.jpg",
];

// Número de WhatsApp (demo). A futuro: por tenant.
const WHATSAPP = "573000000000";

export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <div className="site">
      <a className="skip" href="#top">
        Saltar al contenido
      </a>

      {/* Fondo cinematográfico */}
      <div className="site-cinebg" aria-hidden="true">
        {CINE.map((src, i) => (
          <div
            key={src}
            className={`cimg ${i === 0 ? "on" : ""}`}
            data-bg={src}
            // La primera se pinta de una (sin esperar al JS); el resto se difieren.
            style={i === 0 ? { backgroundImage: `url("${src}")` } : undefined}
          />
        ))}
      </div>

      {/* Barra superior */}
      <nav className="nav" id="site-nav">
        <a className="brand" href="#top">
          Barber<b>Demo</b>
        </a>
        <div className="nav-links">
          <a href="#servicios">Servicios</a>
          <a href="#equipo">Equipo</a>
          <a href="#local">El local</a>
          <a href="#ubicacion">Ubicación</a>
          <a href="#reserva" className="btn btn-primary">
            Reservar
          </a>
        </div>
      </nav>

      {children}

      {/* Footer fijo */}
      <footer className="site-footer">
        <div className="foot">
          <a className="brand" href="#top">
            Barber<b>Demo</b>
          </a>
          <nav className="foot-nav" aria-label="Pie de página">
            <a className="wa" href={`https://wa.me/${WHATSAPP}`} target="_blank" rel="noopener">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M19.05 4.91A9.82 9.82 0 0 0 12.04 2C6.58 2 2.13 6.45 2.13 11.9c0 1.76.46 3.48 1.34 5L2 22l5.25-1.38a9.9 9.9 0 0 0 4.79 1.22h.01c5.46 0 9.9-4.45 9.9-9.9 0-2.65-1.03-5.14-2.9-7.03zm-7 15.19a8.2 8.2 0 0 1-4.19-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.2 8.2 0 0 1-1.26-4.36c0-4.54 3.7-8.23 8.25-8.23 2.2 0 4.27.86 5.82 2.42a8.18 8.18 0 0 1 2.41 5.82c0 4.54-3.7 8.23-8.24 8.23zm4.52-6.16c-.25-.12-1.47-.72-1.69-.81-.23-.08-.39-.12-.56.12-.17.25-.64.81-.79.98-.14.17-.29.19-.54.06-.25-.12-1.05-.39-1.99-1.23-.74-.66-1.23-1.47-1.38-1.72-.14-.25-.02-.38.11-.5.11-.11.25-.29.37-.43.12-.14.17-.25.25-.41.08-.17.04-.31-.02-.43-.06-.12-.56-1.34-.76-1.84-.2-.48-.4-.42-.56-.43h-.48c-.17 0-.43.06-.66.31-.23.25-.86.85-.86 2.07 0 1.22.89 2.4 1.01 2.56.12.17 1.75 2.67 4.23 3.74.59.26 1.05.41 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.47-.6 1.68-1.18.21-.58.21-1.07.14-1.18-.06-.1-.22-.16-.47-.28z" />
              </svg>
              WhatsApp
            </a>
            <a className="staff" href="/login" title="Ingreso para administradores y barberos">
              Acceso equipo
            </a>
            <a href="#reserva" className="btn">
              Reservar
            </a>
          </nav>
        </div>
      </footer>

      <SiteEffects />
    </div>
  );
}
