import { describe, expect, it } from "vitest";
import { ALFA_FLIPPER, MASA_BOLA, OMEGA_MAX } from "../../src/physics/constants";
import { avanzarFlipper, crearFlipper, segmentoFlipper, velocidadContactoFlipper, velocidadPuntoFlipper } from "../../src/physics/flipper";
import { respuestaChoque } from "../../src/physics/response";
import { norma, punto } from "../../src/physics/vec2";

const DT = 1 / 240;
const izq = crearFlipper({ x: 0.2, y: 0.9 }, "izquierdo");

function simular(f: typeof izq, activo: boolean, pasos: number) {
  let actual = f;
  for (let i = 0; i < pasos; i++) actual = avanzarFlipper(actual, activo, DT);
  return actual;
}

describe("cinemática del flipper", () => {
  it("el derecho es el espejo del izquierdo", () => {
    const der = crearFlipper({ x: 0.36, y: 0.9 }, "derecho");
    expect(der.anguloReposo).toBeCloseTo(Math.PI - izq.anguloReposo, 12);
    expect(der.anguloActivo).toBeCloseTo(Math.PI - izq.anguloActivo, 12);
  });

  it("acelera con ALFA durante el primer paso", () => {
    expect(avanzarFlipper(izq, true, DT).velocidadAngular).toBeCloseTo(-ALFA_FLIPPER * DT, 12);
  });

  it("nunca supera OMEGA_MAX y se detiene en el tope activo", () => {
    let f = izq;
    let wMax = 0;
    for (let i = 0; i < 240; i++) {
      f = avanzarFlipper(f, true, DT);
      wMax = Math.max(wMax, Math.abs(f.velocidadAngular));
    }
    expect(wMax).toBeLessThanOrEqual(OMEGA_MAX + 1e-12);
    expect(f.angulo).toBe(f.anguloActivo);
    expect(f.velocidadAngular).toBe(0);
  });

  it("regresa al reposo al soltar el control", () => {
    const f = simular(simular(izq, true, 240), false, 240);
    expect(f.angulo).toBe(f.anguloReposo);
  });

  it("es determinista", () => {
    expect(simular(izq, true, 7)).toEqual(simular(izq, true, 7));
  });
});

describe("velocidad de contacto vc = ω × r", () => {
  const f = { ...izq, angulo: 0, velocidadAngular: 10 };

  it("es cero en el pivote", () => {
    expect(norma(velocidadPuntoFlipper(f, f.pivote))).toBe(0);
  });

  it("tiene módulo |ω|·r y es perpendicular a r", () => {
    const p = { x: f.pivote.x + 0.06, y: f.pivote.y };
    const v = velocidadPuntoFlipper(f, p);
    expect(norma(v)).toBeCloseTo(10 * 0.06, 12);
    expect(punto(v, { x: 1, y: 0 })).toBeCloseTo(0, 12);
  });

  it("proyecta la bola sobre el segmento (limita a la punta)", () => {
    const lejos = { x: f.pivote.x + 1, y: f.pivote.y };
    expect(norma(velocidadContactoFlipper(f, lejos))).toBeCloseTo(10 * f.longitud, 12);
  });
});

describe("impacto bola–flipper en movimiento", () => {
  // Flipper horizontal; el golpe es hacia arriba (normal de la cara superior = (0, −1)).
  const base = { ...izq, angulo: 0 };
  const n = { x: 0, y: -1 };
  const bolaQuieta = { x: 0, y: 0 };

  function salida(w: number, r: number) {
    const f = { ...base, velocidadAngular: w };
    const vs = velocidadPuntoFlipper(f, { x: f.pivote.x + r, y: f.pivote.y });
    return respuestaChoque(bolaQuieta, n, f.restitucion, MASA_BOLA, vs);
  }

  it("con ω = 0 se comporta como superficie fija: ΔE = ½m(1−e²)vn²", () => {
    const v = { x: 0.3, y: 2 };
    const r = respuestaChoque(v, n, base.restitucion, MASA_BOLA, velocidadPuntoFlipper(base, base.pivote));
    expect(r.energiaDisipada).toBeCloseTo(0.5 * MASA_BOLA * (1 - base.restitucion ** 2) * 4, 12);
  });

  it("bola en reposo: rapidez de salida = (1 + e)·|ω|·r", () => {
    const r = 0.06;
    const w = 20;
    expect(norma(salida(-w, r).velocidad)).toBeCloseTo((1 + base.restitucion) * w * r, 12);
  });

  it("la salida crece linealmente con ω y con el punto de golpe", () => {
    const v = (w: number, r: number) => norma(salida(-w, r).velocidad);
    expect(v(20, 0.06)).toBeCloseTo(2 * v(10, 0.06), 12);
    expect(v(20, 0.06)).toBeCloseTo(2 * v(20, 0.03), 12);
  });

  it("el flipper aporta energía (energía disipada negativa)", () => {
    expect(salida(-20, 0.06).energiaDisipada).toBeLessThan(0);
  });

  it("el segmento sigue al ángulo y tiene la longitud del flipper", () => {
    const s = segmentoFlipper(izq);
    expect(norma({ x: s.p2.x - s.p1.x, y: s.p2.y - s.p1.y })).toBeCloseTo(izq.longitud, 12);
  });
});