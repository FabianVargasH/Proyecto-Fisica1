import { ALFA_FLIPPER, ANGULO_ACTIVO, ANGULO_REPOSO, E_FLIPPER, LONGITUD_FLIPPER, OMEGA_MAX } from "./constants";
import type { Flipper, ObstaculoPlano, Vec2 } from "./types";
import { escalar, perpendicular, punto, restar, sumar } from "./vec2";

/**
 * Crea un flipper en reposo. Ángulo medido desde +x hacia +y (eje y hacia abajo).
 * El derecho es el espejo del izquierdo: ángulo = π − ángulo izquierdo.
 * @param pivote posición del pivote (m)
 */
export function crearFlipper(pivote: Vec2, lado: "izquierdo" | "derecho"): Flipper {
  const izq = lado === "izquierdo";
  return {
    pivote,
    longitud: LONGITUD_FLIPPER,
    angulo: izq ? ANGULO_REPOSO : Math.PI - ANGULO_REPOSO,
    velocidadAngular: 0,
    anguloReposo: izq ? ANGULO_REPOSO : Math.PI - ANGULO_REPOSO,
    anguloActivo: izq ? ANGULO_ACTIVO : Math.PI - ANGULO_ACTIVO,
    restitucion: E_FLIPPER,
  };
}

/**
 * Cinemática angular del flipper: acelera con ALFA_FLIPPER (rad/s²) hacia el ángulo
 * objetivo, con |ω| <= OMEGA_MAX (rad/s); al llegar al tope se detiene (ω = 0).
 * Función pura.
 * @param activo true si el control está presionado
 * @param dt paso (s)
 */
export function avanzarFlipper(f: Flipper, activo: boolean, dt: number): Flipper {
  const objetivo = activo ? f.anguloActivo : f.anguloReposo;
  const falta = objetivo - f.angulo;
  if (falta === 0) return { ...f, velocidadAngular: 0 };

  const dir = Math.sign(falta);
  const w = Math.max(-OMEGA_MAX, Math.min(OMEGA_MAX, f.velocidadAngular + dir * ALFA_FLIPPER * dt));
  const angulo = f.angulo + w * dt;
  if ((objetivo - angulo) * dir <= 0) return { ...f, angulo: objetivo, velocidadAngular: 0 };
  return { ...f, angulo, velocidadAngular: w };
}

/** Segmento del flipper (pivote → punta) para la detección de colisiones. */
export function segmentoFlipper(f: Flipper): ObstaculoPlano {
  const punta = sumar(f.pivote, { x: f.longitud * Math.cos(f.angulo), y: f.longitud * Math.sin(f.angulo) });
  return { p1: f.pivote, p2: punta, restitucion: f.restitucion };
}

/**
 * Velocidad de un punto del flipper: vc = ω × r, con r = p − pivote (m).
 * En 2D con y hacia abajo: vc = ω·(−ry, rx). Unidades: m/s.
 */
export function velocidadPuntoFlipper(f: Flipper, p: Vec2): Vec2 {
  return escalar(perpendicular(restar(p, f.pivote)), f.velocidadAngular);
}

/**
 * Velocidad del punto del flipper más cercano a la bola (proyección sobre el
 * segmento, limitada a [0, longitud]). Es la velocidad de superficie vs del choque.
 */
export function velocidadContactoFlipper(f: Flipper, posicionBola: Vec2): Vec2 {
  const { p1, p2 } = segmentoFlipper(f);
  const ab = restar(p2, p1);
  const s = Math.min(1, Math.max(0, punto(restar(posicionBola, p1), ab) / punto(ab, ab)));
  return velocidadPuntoFlipper(f, sumar(p1, escalar(ab, s)));
}