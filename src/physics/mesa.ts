import {
  COMPRESION_MAXIMA, E_CIRCULAR, E_PLANO, GRAVEDAD, INCLINACION_INICIAL, K_LANZADOR, LARGO_MESA,
  MASA_BOLA, PUNTOS_BUMPER, PUNTOS_RESORTE, RADIO_BOLA, VIDAS_INICIALES,
} from "./constants";
import { crearFlipper } from "./flipper";
import type { EstadoGlobal, ObstaculoPlano, Vec2 } from "./types";

/** Posición de la bola en el carril del lanzador, apoyada sobre su piso (m). */
export const POSICION_CARRIL: Vec2 = { x: 0.525, y: 1.0 - RADIO_BOLA };

/** Una bola con y mayor que este valor (fuera del carril) se considera drenada (m). */
export const Y_DRENAJE = LARGO_MESA - 0.02;

/** x (m) del divisor que separa el carril del lanzador del campo de juego. */
export const X_CARRIL = 0.5;

const plano = (x1: number, y1: number, x2: number, y2: number, restitucion = E_PLANO): ObstaculoPlano => ({
  p1: { x: x1, y: y1 },
  p2: { x: x2, y: y2 },
  restitucion,
});

/**
 * Mesa de juego (SI; origen arriba a la izquierda, +y hacia abajo).
 * Obstáculos fijos de dos geometrías: bumpers circulares (e = E_CIRCULAR) y planos (e = E_PLANO).
 * Los planos 0 a 8 son paredes y guías (no puntúan); 9 y 10 son resortes laterales que puntúan.
 * Flippers: índice 0 = izquierdo, 1 = derecho.
 */
export function crearEstadoJuego(inclinacion = INCLINACION_INICIAL): EstadoGlobal {
  return {
    bola: { posicion: { ...POSICION_CARRIL }, velocidad: { x: 0, y: 0 }, radio: RADIO_BOLA, masa: MASA_BOLA },
    obstaculosCirculares: [
      { centro: { x: 0.18, y: 0.3 }, radio: 0.035, restitucion: E_CIRCULAR },
      { centro: { x: 0.34, y: 0.3 }, radio: 0.035, restitucion: E_CIRCULAR },
      { centro: { x: 0.26, y: 0.44 }, radio: 0.035, restitucion: E_CIRCULAR },
    ],
    obstaculosPlanos: [
      plano(0.01, 0.12, 0.01, 0.8), // 0 pared izquierda
      plano(0.01, 0.12, 0.14, 0.01), // 1 esquina superior izquierda
      plano(0.14, 0.01, 0.42, 0.01), // 2 techo
      plano(0.42, 0.01, 0.55, 0.14), // 3 esquina superior derecha (desvía la bola del carril)
      plano(0.55, 0.14, 0.55, 1.0), // 4 pared derecha
      plano(X_CARRIL, 0.22, X_CARRIL, 1.0), // 5 divisor del carril
      plano(X_CARRIL, 1.0, 0.55, 1.0), // 6 piso del carril
      plano(0.01, 0.8, 0.16, 0.93), // 7 guía izquierda
      plano(X_CARRIL, 0.8, 0.34, 0.93), // 8 guía derecha
      plano(0.07, 0.62, 0.13, 0.72), // 9 resorte izquierdo
      plano(0.43, 0.62, 0.37, 0.72), // 10 resorte derecho
    ],
    flippers: [crearFlipper({ x: 0.16, y: 0.93 }, "izquierdo"), crearFlipper({ x: 0.34, y: 0.93 }, "derecho")],
    lanzador: { constanteElastica: K_LANZADOR, compresion: 0, direccion: { x: 0, y: -1 }, compresionMaxima: COMPRESION_MAXIMA },
    mesa: { inclinacion, gravedad: GRAVEDAD },
    marcador: 0,
    vidas: VIDAS_INICIALES,
    tiempo: 0,
  };
}

/** Puntos por impacto de cada obstáculo circular (bumpers). */
export const PUNTOS_CIRCULARES: readonly number[] = [PUNTOS_BUMPER, PUNTOS_BUMPER, PUNTOS_BUMPER];

/** Puntos por impacto de cada plano (solo los resortes laterales puntúan). */
export const PUNTOS_PLANOS: readonly number[] = [0, 0, 0, 0, 0, 0, 0, 0, 0, PUNTOS_RESORTE, PUNTOS_RESORTE];