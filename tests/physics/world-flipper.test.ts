import { describe, expect, it } from "vitest";
import {
  COMPRESION_MAXIMA, DT, GRAVEDAD, INCLINACION_INICIAL, K_LANZADOR, MASA_BOLA, RADIO_BOLA,
} from "../../src/physics/constants";
import { crearFlipper } from "../../src/physics/flipper";
import { avanzarSimulacion } from "../../src/physics/world";
import type { EntradasUsuario, EstadoGlobal, EventoColision } from "../../src/physics/types";

const SIN_ENTRADAS: EntradasUsuario = { flipperIzquierdo: false, flipperDerecho: false, compresionLanzador: 0 };
const PIVOTE_IZQ = { x: 0.2, y: 0.9 };
const PIVOTE_DER = { x: 0.36, y: 0.9 };

function crearEstado(bola: { x: number; y: number }, v = { x: 0, y: 0 }): EstadoGlobal {
  return {
    bola: { posicion: bola, velocidad: v, radio: RADIO_BOLA, masa: MASA_BOLA },
    obstaculosCirculares: [],
    obstaculosPlanos: [],
    flippers: [crearFlipper(PIVOTE_IZQ, "izquierdo"), crearFlipper(PIVOTE_DER, "derecho")],
    lanzador: { constanteElastica: K_LANZADOR, compresion: 0, direccion: { x: 0, y: -1 }, compresionMaxima: COMPRESION_MAXIMA },
    mesa: { inclinacion: INCLINACION_INICIAL, gravedad: GRAVEDAD },
    marcador: 0,
    vidas: 3,
    tiempo: 0,
  };
}

const energia = (e: EstadoGlobal): number => {
  const v2 = e.bola.velocidad.x ** 2 + e.bola.velocidad.y ** 2;
  return 0.5 * e.bola.masa * v2 + e.bola.masa * e.mesa.gravedad * (1.05 - e.bola.posicion.y) * Math.sin(e.mesa.inclinacion);
};

/** Bola sobre la cara superior del flipper izquierdo en reposo, a distancia d (m) del pivote, separada 1 mm. */
function bolaSobreFlipperIzq(d: number): { x: number; y: number } {
  const a = (30 * Math.PI) / 180;
  const sep = RADIO_BOLA + 0.001;
  return { x: PIVOTE_IZQ.x + d * Math.cos(a) + sep * Math.sin(a), y: PIVOTE_IZQ.y + d * Math.sin(a) - sep * Math.cos(a) };
}

function correr(estado: EstadoGlobal, entradas: EntradasUsuario, pasos: number) {
  let actual = estado;
  const eventos: EventoColision[] = [];
  let balanceMax = 0;
  for (let i = 0; i < pasos; i++) {
    const antes = energia(actual);
    const r = avanzarSimulacion(actual, DT, entradas);
    const aporte = r.eventos.reduce((s, e) => s + e.trabajoFlipper - e.energiaDisipada, 0) + r.trabajoContactoFlipper;
    balanceMax = Math.max(balanceMax, Math.abs(energia(r.estado) - antes - aporte));
    eventos.push(...r.eventos);
    actual = r.estado;
  }
  return { estado: actual, eventos, balanceMax };
}

describe("flippers dentro de avanzarSimulacion", () => {
  it("los flippers se mueven con las entradas y vuelven al reposo", () => {
    const sube = correr(crearEstado({ x: 0.28, y: 0.3 }), { ...SIN_ENTRADAS, flipperIzquierdo: true }, 60);
    expect(sube.estado.flippers[0].angulo).toBe(sube.estado.flippers[0].anguloActivo);
    expect(sube.estado.flippers[1].angulo).toBe(sube.estado.flippers[1].anguloReposo);
    const baja = correr(sube.estado, SIN_ENTRADAS, 60);
    expect(baja.estado.flippers[0].angulo).toBe(baja.estado.flippers[0].anguloReposo);
  });

  it("una bola que cae sobre el flipper en reposo rebota como superficie fija (sin aporte)", () => {
    const r = correr(crearEstado({ x: 0.235, y: 0.7 }), SIN_ENTRADAS, 240);
    const golpes = r.eventos.filter((e) => e.tipo === "flipper");
    expect(golpes.length).toBeGreaterThan(0);
    expect(golpes.every((e) => Math.abs(e.trabajoFlipper) < 1e-12)).toBe(true);
    expect(r.balanceMax).toBeLessThan(1e-5);
  });

  it("flipper en reposo: el trabajo por contacto sostenido es nulo (no inventa energía)", () => {
    let estado = crearEstado(bolaSobreFlipperIzq(0.06));
    let total = 0;
    for (let i = 0; i < 480; i++) {
      const r = avanzarSimulacion(estado, DT, SIN_ENTRADAS);
      total += Math.abs(r.trabajoContactoFlipper);
      estado = r.estado;
    }
    expect(total).toBe(0);
  });

  it("al activar el flipper, la bola recibe energía y el balance cierra con el aporte", () => {
    const r = correr(crearEstado(bolaSobreFlipperIzq(0.06)), { ...SIN_ENTRADAS, flipperIzquierdo: true }, 60);
    const golpes = r.eventos.filter((e) => e.tipo === "flipper");
    expect(golpes.length).toBeGreaterThan(0);
    expect(golpes.reduce((s, e) => s + e.trabajoFlipper, 0)).toBeGreaterThan(0);
    expect(r.estado.bola.velocidad.y).toBeLessThan(0);
    expect(r.balanceMax).toBeLessThan(1e-5);
  });

  it("la rapidez de salida crece al golpear más lejos del pivote (vc = ω·r)", () => {
    const salida = (d: number): number => {
      const r = correr(crearEstado(bolaSobreFlipperIzq(d)), { ...SIN_ENTRADAS, flipperIzquierdo: true }, 60);
      return Math.hypot(r.estado.bola.velocidad.x, r.estado.bola.velocidad.y);
    };
    expect(salida(0.07)).toBeGreaterThan(salida(0.03));
  });

  it("el flipper derecho es el espejo del izquierdo", () => {
    const izq = correr(crearEstado(bolaSobreFlipperIzq(0.06)), { ...SIN_ENTRADAS, flipperIzquierdo: true }, 60).estado.bola;
    const b = bolaSobreFlipperIzq(0.06);
    const espejo = { x: PIVOTE_DER.x - (b.x - PIVOTE_IZQ.x), y: b.y };
    const der = correr(crearEstado(espejo), { ...SIN_ENTRADAS, flipperDerecho: true }, 60).estado.bola;
    // Varios contactos dentro de un mismo paso amplifican diferencias de redondeo: tolerancia de 5 mm/s.
    expect(der.velocidad.x).toBeCloseTo(-izq.velocidad.x, 2);
    expect(der.velocidad.y).toBeCloseTo(izq.velocidad.y, 2);
  });

  it("sin efecto túnel: una bola rápida no atraviesa el flipper en reposo ni activo", () => {
    for (const activo of [false, true]) {
      let estado = crearEstado({ x: 0.235, y: 0.6 }, { x: 0, y: 12 });
      for (let i = 0; i < 120; i++) {
        estado = avanzarSimulacion(estado, DT, { ...SIN_ENTRADAS, flipperIzquierdo: activo }).estado;
      }
      expect(estado.bola.posicion.y).toBeLessThan(0.95);
    }
  });
});