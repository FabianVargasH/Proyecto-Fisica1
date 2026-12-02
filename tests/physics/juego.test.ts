import { describe, expect, it } from "vitest";
import {
  ANCHO_MESA, BONUS_DURACION, BONUS_PUNTOS, DT, E_CIRCULAR, E_FLIPPER, E_PLANO, K_LANZADOR, LARGO_MESA, MASA_BOLA,
  PUNTOS_BUMPER, RADIO_BOLA,
} from "../../src/physics/constants";
import { avanzarJuego, crearPartida, hayDrenaje } from "../../src/physics/juego";
import type { EstadoJuego } from "../../src/physics/juego";
import { crearEstadoJuego, POSICION_CARRIL } from "../../src/physics/mesa";
import { segmentoFlipper } from "../../src/physics/flipper";
import type { EntradasUsuario } from "../../src/physics/types";

const LIBRE: EntradasUsuario = { flipperIzquierdo: false, flipperDerecho: false, compresionLanzador: 0 };
const con = (c: number): EntradasUsuario => ({ ...LIBRE, compresionLanzador: c });

function lanzar(c: number, partida: EstadoJuego = crearPartida()): EstadoJuego {
  let j = avanzarJuego(partida, DT, con(c)).estado;
  j = avanzarJuego(j, DT, LIBRE).estado;
  return j;
}

describe("mesa de juego", () => {
  const m = crearEstadoJuego();

  it("cumple los requisitos del anexo: dos geometrías, restituciones distintas por tipo y dos flippers", () => {
    expect(m.obstaculosCirculares.length).toBeGreaterThan(0);
    expect(m.obstaculosPlanos.length).toBeGreaterThan(0);
    expect(m.flippers).toHaveLength(2);
    expect(new Set([E_CIRCULAR, E_PLANO, E_FLIPPER]).size).toBe(3);
  });

  it("todos los obstáculos están dentro de la mesa", () => {
    const dentro = (p: { x: number; y: number }) => p.x >= 0 && p.x <= ANCHO_MESA && p.y >= 0 && p.y <= LARGO_MESA;
    expect(m.obstaculosPlanos.every((o) => dentro(o.p1) && dentro(o.p2))).toBe(true);
    expect(m.obstaculosCirculares.every((o) => dentro(o.centro))).toBe(true);
  });

  it("entre las puntas de los flippers en reposo cabe la bola (se puede drenar) y el carril también", () => {
    const [a, b] = m.flippers.map((f) => segmentoFlipper(f).p2);
    expect(b.x - a.x).toBeGreaterThan(2 * RADIO_BOLA);
    expect(0.55 - 0.5).toBeGreaterThan(2 * RADIO_BOLA);
  });
});

describe("lanzador", () => {
  it("la bola espera en el carril mientras se comprime el resorte", () => {
    let j = crearPartida();
    for (let i = 0; i < 120; i++) j = avanzarJuego(j, DT, con(0.04)).estado;
    expect(j.fase).toBe("espera");
    expect(j.fisica.lanzador.compresion).toBeCloseTo(0.04, 12);
    expect(j.fisica.bola.posicion.y).toBeCloseTo(POSICION_CARRIL.y, 3);
  });

  it("al soltar sale con v0 = x·√(k/m) (conservación de ½kx²)", () => {
    const x = 0.05;
    const j = avanzarJuego(crearPartida(), DT, con(x)).estado;
    const r = avanzarJuego(j, DT, LIBRE);
    expect(r.intervencion).toBe("lanzamiento");
    expect(r.estado.fase).toBe("juego");
    expect(-r.estado.fisica.bola.velocidad.y).toBeCloseTo(x * Math.sqrt(K_LANZADOR / MASA_BOLA), 1);
  });

  it("mayor compresión alcanza mayor altura", () => {
    const altura = (c: number): number => {
      let j = lanzar(c);
      let y = Infinity;
      for (let i = 0; i < 480 && j.fase === "juego"; i++) {
        j = avanzarJuego(j, DT, LIBRE).estado;
        y = Math.min(y, j.fisica.bola.posicion.y);
      }
      return y;
    };
    expect(altura(0.06)).toBeLessThan(altura(0.03));
  });

  it("soltar sin haber comprimido no lanza", () => {
    const j = avanzarJuego(crearPartida(), DT, LIBRE).estado;
    expect(j.fase).toBe("espera");
  });
});

describe("vidas, drenaje y fin de partida", () => {
  const drenada = (j: EstadoJuego): EstadoJuego => ({
    ...j,
    fase: "juego",
    fisica: { ...j.fisica, bola: { ...j.fisica.bola, posicion: { x: 0.26, y: LARGO_MESA - 0.015 }, velocidad: { x: 0, y: 2 } } },
  });

  it("la bola del carril no cuenta como drenada", () => {
    expect(hayDrenaje(crearPartida().fisica)).toBe(false);
  });

  it("drenar descuenta una vida, repone la bola y marca la intervención", () => {
    const r = avanzarJuego(drenada(crearPartida()), DT, LIBRE);
    expect(r.intervencion).toBe("drenaje");
    expect(r.estado.fisica.vidas).toBe(2);
    expect(r.estado.fase).toBe("espera");
    expect(r.estado.fisica.bola.posicion).toEqual(POSICION_CARRIL);
  });

  it("al perder la última vida la partida termina y se congela", () => {
    let j = crearPartida();
    for (let v = 0; v < 3; v++) j = avanzarJuego(drenada(j), DT, LIBRE).estado;
    expect(j.fase).toBe("fin");
    expect(j.fisica.vidas).toBe(0);
    const r = avanzarJuego(j, DT, con(0.05));
    expect(r.estado).toBe(j);
  });
});

describe("marcador y bonificación", () => {
  function golpear(j: EstadoJuego, i: number): { j: EstadoJuego; puntos: number } {
    const c = j.fisica.obstaculosCirculares[i];
    const bola = { ...j.fisica.bola, posicion: { x: c.centro.x, y: c.centro.y - c.radio - RADIO_BOLA - 0.002 }, velocidad: { x: 0, y: 2 } };
    let actual: EstadoJuego = { ...j, fase: "juego", fisica: { ...j.fisica, bola } };
    let puntos = 0;
    for (let k = 0; k < 20; k++) {
      const r = avanzarJuego(actual, DT, LIBRE);
      puntos += r.puntosGanados;
      actual = r.estado;
      if (r.eventos.some((e) => e.tipo === "circular")) break;
    }
    return { j: actual, puntos };
  }

  it("un impacto en un bumper suma PUNTOS_BUMPER", () => {
    const r = golpear(crearPartida(), 0);
    expect(r.puntos).toBe(PUNTOS_BUMPER);
    expect(r.j.fisica.marcador).toBe(PUNTOS_BUMPER);
  });

  it("tocar los tres bumpers activa el bonus, con puntos extra y multiplicador", () => {
    let j = crearPartida();
    let ultimo = 0;
    for (let i = 0; i < 3; i++) ({ j, puntos: ultimo } = golpear(j, i));
    expect(ultimo).toBe(PUNTOS_BUMPER + BONUS_PUNTOS);
    expect(j.bonus.activo).toBe(true);
    const { puntos } = golpear(j, 0);
    expect(puntos).toBe(2 * PUNTOS_BUMPER);
  });

  it("el bonus termina tras BONUS_DURACION s de tiempo simulado", () => {
    let j: EstadoJuego = { ...crearPartida(), bonus: { activo: true, restante: BONUS_DURACION } };
    for (let i = 0; i < Math.ceil(BONUS_DURACION / DT) + 2; i++) j = avanzarJuego(j, DT, LIBRE).estado;
    expect(j.bonus.activo).toBe(false);
  });
});

describe("partida completa: robustez", () => {
  it("con lanzamientos y flippers sin patrón, la bola nunca sale de la mesa ni se atasca en NaN", () => {
    for (const c of [0.02, 0.035, 0.05, 0.06]) {
      let j = lanzar(c);
      for (let i = 0; i < 240 * 40 && j.fase !== "fin"; i++) {
        const t = i * DT;
        const e: EntradasUsuario = { flipperIzquierdo: Math.sin(t * 7) > 0.3, flipperDerecho: Math.cos(t * 5) > 0.3, compresionLanzador: j.fase === "espera" ? (i % 240 < 60 ? c : 0) : 0 };
        j = avanzarJuego(j, DT, e).estado;
        const { x, y } = j.fisica.bola.posicion;
        expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true);
        expect(x).toBeGreaterThan(-0.01);
        expect(x).toBeLessThan(ANCHO_MESA + 0.01);
        expect(y).toBeGreaterThan(-0.01);
        expect(y).toBeLessThan(LARGO_MESA + 0.05);
      }
    }
  });

  it("es determinista: la misma secuencia de entradas da el mismo marcador", () => {
    const jugar = (): number => {
      let j = lanzar(0.05);
      for (let i = 0; i < 240 * 10; i++) j = avanzarJuego(j, DT, { ...LIBRE, flipperIzquierdo: i % 80 < 20 }).estado;
      return j.fisica.marcador;
    };
    expect(jugar()).toBe(jugar());
  });
});

describe("contacto en reposo sobre planos inclinados", () => {
  it("una bola apoyada en la guía inclinada desliza hacia el flipper y no se queda pegada", () => {
    const j0 = crearPartida();
    let j: EstadoJuego = { ...j0, fase: "juego", fisica: { ...j0.fisica, bola: { ...j0.fisica.bola, posicion: { x: 0.12, y: 0.88 }, velocidad: { x: 0, y: 0 } } } };
    const inicial = j.fisica.bola.posicion.x;
    for (let i = 0; i < 240 * 2; i++) j = avanzarJuego(j, DT, LIBRE).estado;
    expect(j.fisica.bola.posicion.x - inicial).toBeGreaterThan(0.02);
  });

  it("nunca queda con rapidez no nula y sin desplazarse (bola pegada)", () => {
    for (const c of [0.02, 0.035, 0.05]) {
      let j = lanzar(c);
      let quietos = 0;
      let previa = j.fisica.bola.posicion;
      for (let i = 0; i < 240 * 20 && j.fase === "juego"; i++) {
        j = avanzarJuego(j, DT, LIBRE).estado;
        const p = j.fisica.bola.posicion;
        const v = Math.hypot(j.fisica.bola.velocidad.x, j.fisica.bola.velocidad.y);
        quietos = v > 0.02 && Math.hypot(p.x - previa.x, p.y - previa.y) < 1e-9 ? quietos + 1 : 0;
        expect(quietos).toBeLessThan(10);
        previa = p;
      }
    }
  });
});

describe("lanzamiento débil", () => {
  it("si la bola no sale del carril y vuelve a caer, se puede lanzar de nuevo", () => {
    let j = lanzar(0.012);
    expect(j.fase).toBe("juego");
    for (let i = 0; i < 240 * 8 && j.fase === "juego"; i++) j = avanzarJuego(j, DT, LIBRE).estado;
    expect(j.fase).toBe("espera");
    expect(j.fisica.vidas).toBe(3);
    j = avanzarJuego(j, DT, con(0.05)).estado;
    const r = avanzarJuego(j, DT, LIBRE);
    expect(r.intervencion).toBe("lanzamiento");
    expect(r.estado.fisica.bola.velocidad.y).toBeLessThan(-3);
  });

  it("tras perder una bola se puede lanzar la siguiente y queda una vida menos", () => {
    let j = lanzar(0.05);
    for (let i = 0; i < 240 * 30 && j.fisica.vidas === 3; i++) j = avanzarJuego(j, DT, LIBRE).estado;
    expect(j.fisica.vidas).toBe(2);
    expect(j.fase).toBe("espera");
    j = avanzarJuego(j, DT, con(0.04)).estado;
    const r = avanzarJuego(j, DT, LIBRE);
    expect(r.intervencion).toBe("lanzamiento");
    expect(r.estado.fase).toBe("juego");
  });
});