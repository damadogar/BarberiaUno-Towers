import { describe, expect, it } from "vitest";

import { normalizePhoneCo, parseCsv, parseCustomersCsv } from "./customers-csv";

describe("parseCsv", () => {
  it("respeta comillas, comas y saltos dentro de comillas", () => {
    const grid = parseCsv('a,b\n"x,y","línea1\nlínea2"\n');
    expect(grid).toEqual([
      ["a", "b"],
      ["x,y", "línea1\nlínea2"],
    ]);
  });

  it("maneja comillas escapadas", () => {
    expect(parseCsv('n\n"dice ""hola"""')).toEqual([["n"], ['dice "hola"']]);
  });
});

describe("normalizePhoneCo", () => {
  it("acepta E.164 y móvil local de 10 dígitos", () => {
    expect(normalizePhoneCo("3001234567")).toBe("+573001234567");
    expect(normalizePhoneCo("+57 300 123 4567")).toBe("+573001234567");
    expect(normalizePhoneCo("57 300 123 4567")).toBe("+573001234567");
    expect(normalizePhoneCo("0057 3001234567")).toBe("+573001234567");
  });
  it("rechaza basura", () => {
    expect(normalizePhoneCo("123")).toBeNull();
    expect(normalizePhoneCo("abc")).toBeNull();
  });
});

describe("parseCustomersCsv", () => {
  it("mapea encabezados en español con acentos/variantes", () => {
    const csv = [
      "Nombre,Apellido,Teléfono,Correo,Cumpleaños,Promos",
      "Ana,García,3001234567,ana@x.com,15/03/1990,si",
      "Luis,,300 765 4321,,,no",
    ].join("\n");
    const res = parseCustomersCsv(csv);
    expect(res.errors).toHaveLength(0);
    expect(res.rows).toHaveLength(2);
    expect(res.rows[0]).toMatchObject({
      nombre: "Ana",
      apellido: "García",
      celular: "+573001234567",
      correo: "ana@x.com",
      cumpleanosDia: 15,
      cumpleanosMes: 3,
      cumpleanosAno: 1990,
      aceptaMarketing: true,
    });
    expect(res.rows[1]).toMatchObject({ nombre: "Luis", apellido: "", aceptaMarketing: false });
  });

  it("reporta celular inválido y nombre faltante con número de línea", () => {
    const csv = ["nombre,celular", "Ana,123", ",3001234567"].join("\n");
    const res = parseCustomersCsv(csv);
    expect(res.rows).toHaveLength(0);
    expect(res.errors).toEqual([
      { linea: 2, mensaje: 'Celular inválido: "123".' },
      { linea: 3, mensaje: "Falta el nombre." },
    ]);
  });

  it("exige columnas mínimas en el encabezado", () => {
    const res = parseCustomersCsv("foo,bar\n1,2");
    expect(res.rows).toHaveLength(0);
    expect(res.errors[0]!.mensaje).toContain("nombre");
  });

  it("deja aceptaDatos en null cuando no se especifica", () => {
    const res = parseCustomersCsv("nombre,celular\nAna,3001234567");
    expect(res.rows[0]!.aceptaDatos).toBeNull();
  });
});
