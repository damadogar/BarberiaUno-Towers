import type { Metadata } from "next";
import { Fraunces, Hanken_Grotesk, Inter, Marcellus } from "next/font/google";
import type { ReactNode } from "react";

import "./globals.css";

// Fuentes del sitio público (allowlist de marca por tenant); se exponen como variables CSS. El
// navegador solo descarga los archivos cuando una regla las usa (el panel no las usa → no pesa).
const marcellus = Marcellus({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-marcellus",
  display: "swap",
});
const hanken = Hanken_Grotesk({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-hanken",
  display: "swap",
});
const fraunces = Fraunces({
  subsets: ["latin"],
  weight: ["400"],
  variable: "--font-fraunces",
  display: "swap",
});
const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "BarberIA — Panel",
  description: "Panel de gestión de la barbería.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="es-CO"
      className={`${marcellus.variable} ${hanken.variable} ${fraunces.variable} ${inter.variable}`}
    >
      <body>{children}</body>
    </html>
  );
}
