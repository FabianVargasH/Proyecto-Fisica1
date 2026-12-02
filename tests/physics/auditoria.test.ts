import { describe, expect, it } from "vitest";
import { MASA_BOLA } from "../../src/physics/constants";
import { energiaTeorica } from "../../src/physics/balance";
import { guionEntradas, simularPartidaGuionada } from "../../src/physics/auditoria";

describe("ejecución auditada de la partida (la que usa el script headless)", () => {
  const r = simularPartidaGuionada({ duracion: 60 });

  it("es determinista: dos corridas producen exactamente los mismos datos", () => {
    const otra = simularPartidaGuionada({ duracion: 60 });
    expect(otra.filas).toEqual(r.filas);
    expect(otra.colisiones).toEqual(r.colisiones);
    expect(otra.balance).toEqual(r.balance);
  });

  it("el guion recorre la partida completa: lanzamientos, drenajes, los tres tipos de choque y fin de partida", () => {
    const tipos = new Set(r.colisiones.map((c) => c.tipo));
    expect(tipos).toEqual(new Set(["circular", "plano", "flipper"]));
    expect(r.filas.filter((f) => f.intervencion === "lanzamiento").length).toBeGreaterThanOrEqual(3);
    expect(r.filas.filter((f) => f.intervencion === "drenaje").length).toBe(3);
    expect(r.estadoFinal.fase).toBe("fin");
    expect(r.estadoFinal.fisica.vidas).toBe(0);
  });

  it("el balance de energía cierra: |ε| y ε máximo por paso < 1e-4 J", () => {
    const final = r.filas[r.filas.length - 1].e;
    expect(Math.abs(final - energiaTeorica(r.balance))).toBeLessThan(1e-4);
    expect(r.balance.residuoMaximo).toBeLessThan(1e-4);
    expect(r.balance.disipada).toBeGreaterThan(0);
    expect(r.balance.flipper).toBeGreaterThan(0);
  });

  it("la restitución medida en cada choque fijo coincide con la declarada", () => {
    const fijos = r.colisiones.filter((c) => c.eMedida !== null);
    expect(fijos.length).toBeGreaterThan(20);
    for (const c of fijos) expect(c.eMedida as number).toBeCloseTo(c.eDeclarada, 9);
  });

  it("la energía disipada por choque es ½·m·(1 − e²)·vn² en los choques fijos", () => {
    for (const c of r.colisiones.filter((x) => x.tipo !== "flipper")) {
      expect(c.disipada).toBeCloseTo(0.5 * MASA_BOLA * (1 - c.eDeclarada ** 2) * c.vnAntes ** 2, 12);
    }
  });

  it("las normales de contacto son unitarias y el choque la invierte", () => {
    for (const c of r.colisiones) {
      expect(Math.hypot(c.nx, c.ny)).toBeCloseTo(1, 12);
      if (c.tipo !== "flipper") expect(c.vnAntes).toBeLessThan(0); // la bola se acerca a la superficie
    }
  });

  it("el guion comprime el resorte solo mientras la bola espera en el carril", () => {
    expect(guionEntradas(0.5, "espera", 0.5).compresionLanzador).toBeCloseTo(0.02, 12);
    expect(guionEntradas(2, "espera", 1.5).compresionLanzador).toBe(0);
    expect(guionEntradas(2, "juego", 0.5).compresionLanzador).toBe(0);
  });
});