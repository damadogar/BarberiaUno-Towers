/**
 * Catálogo de ejemplo por vertical (MT-2): servicios y profesionales de arranque que el
 * administrador luego edita o reemplaza. Datos puros; `packages/db` los materializa en filas al
 * crear una barbería nueva.
 */
import type { Vertical } from "./config";

export interface ServicePreset {
  nombre: string;
  duracionMin: number;
  /** Precio como string decimal (coincide con `Service.precio` Decimal). */
  precio: string;
  descripcionCorta: string;
}

export interface StaffPreset {
  nombre: string;
  rolPublico: string;
  /** Comisión como string decimal (coincide con `Barber.comisionPct` Decimal). */
  comisionPct: string;
}

export interface CatalogPreset {
  services: ServicePreset[];
  staff: StaffPreset[];
  /** Horario por defecto de cada profesional de ejemplo (minutos desde medianoche, días 0=dom..6=sáb). */
  horario: { horaInicioMin: number; horaFinMin: number; dias: number[] };
}

const L_A_S = [1, 2, 3, 4, 5, 6];

const BARBERIA: CatalogPreset = {
  services: [
    { nombre: "Corte", duracionMin: 30, precio: "25000", descripcionCorta: "tijera y máquina" },
    { nombre: "Barba", duracionMin: 20, precio: "18000", descripcionCorta: "navaja y perfilado" },
    {
      nombre: "Corte + Barba",
      duracionMin: 45,
      precio: "38000",
      descripcionCorta: "el ritual completo",
    },
  ],
  staff: [
    { nombre: "Barbero 1", rolPublico: "Fades y diseños", comisionPct: "50" },
    { nombre: "Barbero 2", rolPublico: "Clásicos y barba", comisionPct: "50" },
  ],
  horario: { horaInicioMin: 540, horaFinMin: 1200, dias: L_A_S }, // 9:00–20:00
};

const PELUQUERIA: CatalogPreset = {
  services: [
    {
      nombre: "Corte dama",
      duracionMin: 45,
      precio: "35000",
      descripcionCorta: "lavado, corte y peinado",
    },
    { nombre: "Color", duracionMin: 90, precio: "90000", descripcionCorta: "tinte de raíz a puntas" },
    {
      nombre: "Mechas / Balayage",
      duracionMin: 150,
      precio: "180000",
      descripcionCorta: "iluminación a medida",
    },
    {
      nombre: "Tratamiento",
      duracionMin: 60,
      precio: "60000",
      descripcionCorta: "hidratación profunda",
    },
  ],
  staff: [
    { nombre: "Estilista 1", rolPublico: "Color y mechas", comisionPct: "50" },
    { nombre: "Estilista 2", rolPublico: "Corte y peinado", comisionPct: "50" },
  ],
  horario: { horaInicioMin: 540, horaFinMin: 1140, dias: L_A_S }, // 9:00–19:00
};

export function catalogDefaults(vertical: Vertical): CatalogPreset {
  return vertical === "peluqueria" ? PELUQUERIA : BARBERIA;
}
