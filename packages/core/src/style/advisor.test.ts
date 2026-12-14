import { describe, expect, it } from "vitest";
import {
  buildVisionSystemPrompt,
  matchStyles,
  parseFaceAnalysis,
  type AdvisorStyle,
  type FaceAnalysis,
} from "./advisor";

const BASE: FaceAnalysis = {
  formaRostro: "ovalado",
  tipoCabello: "ondulado",
  densidad: "media",
  barba: "poblada",
  entradas: "leves",
  frente: "media",
};

function estilo(p: Partial<AdvisorStyle> & { id: string; nombre: string }): AdvisorStyle {
  return {
    imagen: null,
    formasRostro: [],
    tiposCabello: [],
    incluyeBarba: false,
    activo: true,
    ...p,
  };
}

describe("buildVisionSystemPrompt", () => {
  it("lista los valores permitidos y prohíbe medidas", () => {
    const p = buildVisionSystemPrompt();
    expect(p).toContain("ovalado");
    expect(p).toContain("formaRostro");
    expect(p.toLowerCase()).toContain("milímetros");
  });
});

describe("parseFaceAnalysis", () => {
  it("parsea JSON válido con cercos de código", () => {
    const r = parseFaceAnalysis('```json\n{"formaRostro":"cuadrado","tipoCabello":"liso"}\n```');
    expect(r?.formaRostro).toBe("cuadrado");
    expect(r?.tipoCabello).toBe("liso");
    // campos secundarios caen a neutro
    expect(r?.densidad).toBe("media");
    expect(r?.barba).toBe("rala");
  });

  it("normaliza mayúsculas y toma el JSON entre texto", () => {
    const r = parseFaceAnalysis('Resultado: {"formaRostro":"REDONDO","tipoCabello":"Rizado","barba":"lampino"} listo');
    expect(r?.formaRostro).toBe("redondo");
    expect(r?.tipoCabello).toBe("rizado");
    expect(r?.barba).toBe("lampino");
  });

  it("devuelve null si falta un campo requerido o el valor no es válido", () => {
    expect(parseFaceAnalysis('{"formaRostro":"ovalado"}')).toBeNull();
    expect(parseFaceAnalysis('{"formaRostro":"marciano","tipoCabello":"liso"}')).toBeNull();
    expect(parseFaceAnalysis("sin json")).toBeNull();
    expect(parseFaceAnalysis("")).toBeNull();
  });
});

describe("matchStyles", () => {
  const catalogo: AdvisorStyle[] = [
    estilo({ id: "a", nombre: "Pompadour", formasRostro: ["ovalado"], tiposCabello: ["ondulado"], incluyeBarba: true }),
    estilo({ id: "b", nombre: "Fade clásico", formasRostro: ["ovalado"], tiposCabello: ["liso"] }),
    estilo({ id: "c", nombre: "Texturizado", formasRostro: ["cuadrado"], tiposCabello: ["ondulado"] }),
    estilo({ id: "d", nombre: "No aplica", formasRostro: ["alargado"], tiposCabello: ["crespo"] }),
    estilo({ id: "e", nombre: "Inactivo", formasRostro: ["ovalado"], tiposCabello: ["ondulado"], activo: false }),
  ];

  it("ordena por puntaje: rostro+cabello+barba gana", () => {
    const r = matchStyles(BASE, catalogo);
    expect(r.map((s) => s.id)).toEqual(["a", "b", "c"]);
    expect(r[0]?.puntaje).toBe(3 + 2 + 1); // rostro + cabello + barba
    expect(r[0]?.razon.toLowerCase()).toContain("barba");
  });

  it("descarta inactivos y los que no coinciden en nada", () => {
    const r = matchStyles(BASE, catalogo);
    expect(r.map((s) => s.id)).not.toContain("d");
    expect(r.map((s) => s.id)).not.toContain("e");
  });

  it("no suma barba si el cliente es lampiño", () => {
    const r = matchStyles({ ...BASE, barba: "lampino" }, catalogo);
    const pompadour = r.find((s) => s.id === "a");
    expect(pompadour?.puntaje).toBe(3 + 2); // sin el +1 de barba
  });

  it("respeta el máximo y es determinista a igualdad de puntaje", () => {
    const empate: AdvisorStyle[] = [
      estilo({ id: "z", nombre: "Zeta", formasRostro: ["ovalado"] }),
      estilo({ id: "a", nombre: "Alfa", formasRostro: ["ovalado"] }),
    ];
    const r = matchStyles(BASE, empate, { max: 1 });
    expect(r).toHaveLength(1);
    expect(r[0]?.id).toBe("a"); // mismo puntaje → por nombre
  });

  it("devuelve vacío si el catálogo no tiene nada compatible", () => {
    expect(matchStyles(BASE, [estilo({ id: "x", nombre: "X", formasRostro: ["diamante"], tiposCabello: ["crespo"] })])).toEqual([]);
  });
});
