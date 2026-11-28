import {
  BONUS_DURACION,
  BONUS_MULTIPLICADOR,
  BONUS_PUNTOS,
  COMPRESION_MAXIMA,
  E_CIRCULAR,
  E_FLIPPER,
  E_PLANO,
  K_LANZADOR,
  MASA_BOLA,
  OMEGA_MAX,
  PUNTOS_BUMPER,
  PUNTOS_PLANOS,
  PUNTOS_RESORTE,
  RADIO_BOLA,
  VIDAS_INICIALES,
  segmentoFlipper,
} from "../physics/index";
import type { EstadoGlobal, Vec2 } from "../physics/index";

export type ClaveInfo =
  | "bola"
  | "bumper"
  | "resorte"
  | "pared"
  | "flipper"
  | "lanzador"
  | "drenaje"
  | "marcador"
  | "vidas"
  | "bonus";

export interface Info {
  titulo: string;
  texto: string;
}

const v0max = COMPRESION_MAXIMA * Math.sqrt(K_LANZADOR / MASA_BOLA);
const perdida = Math.round((1 - E_CIRCULAR ** 2) * 100);

export const INFO: Record<ClaveInfo, Info> = {
  bola: {
    titulo: "La bola",
    texto: `Esfera de acero de ${MASA_BOLA} kg y radio ${(RADIO_BOLA * 100).toFixed(1)} cm. Baja por la mesa inclinada con a = g·sen θ (≈ 1.1 m/s² a 6.5°) y pierde energía en cada rebote.`,
  },
  bumper: {
    titulo: "Bumper",
    texto: `Obstáculo circular con restitución e = ${E_CIRCULAR}: en cada golpe pierde el ${perdida} % de la energía de su velocidad normal. Da +${PUNTOS_BUMPER} puntos. Toca los 3 para activar el BONUS.`,
  },
  resorte: {
    titulo: "Rebotador lateral",
    texto: `Plano inclinado con e = ${E_PLANO}. Desvía la bola hacia el centro de la mesa y da +${PUNTOS_RESORTE} puntos.`,
  },
  pared: {
    titulo: "Pared o guía",
    texto: `Plano fijo con e = ${E_PLANO}. Las guías inferiores conducen la bola hacia los flippers; no dan puntos.`,
  },
  flipper: {
    titulo: "Flipper (← y →)",
    texto: `Gira hasta ${OMEGA_MAX} rad/s al pulsar su tecla. La velocidad de salida depende del punto de golpe y de ω: v ≈ (1 + e)·ω·r con e = ${E_FLIPPER}. Golpear cerca de la punta (r grande) lanza más fuerte. Le entrega energía a la bola.`,
  },
  lanzador: {
    titulo: "Lanzador",
    texto: `Resorte de k = ${K_LANZADOR} N/m. Mantén ESPACIO para comprimirlo hasta ${COMPRESION_MAXIMA * 100} cm y suéltalo: ½·k·x² = ½·m·v₀², así v₀ = x·√(k/m), hasta ${v0max.toFixed(1)} m/s.`,
  },
  drenaje: {
    titulo: "Drenaje",
    texto: "Si la bola cae entre los flippers pierdes una bola. La siguiente espera en el lanzador.",
  },
  marcador: {
    titulo: "Puntos",
    texto: `Bumper: +${PUNTOS_BUMPER}. Rebotador lateral: +${PUNTOS_RESORTE}. Con el BONUS activo todo vale ×${BONUS_MULTIPLICADOR}.`,
  },
  vidas: {
    titulo: "Bolas",
    texto: `Empiezas con ${VIDAS_INICIALES}. Cada drenaje cuesta una; al perder la última termina la partida.`,
  },
  bonus: {
    titulo: "Bonus",
    texto: `Toca los 3 bumpers (una vez cada uno): +${BONUS_PUNTOS} puntos y ×${BONUS_MULTIPLICADOR} durante ${BONUS_DURACION} s de tiempo simulado. Los bumpers se ponen dorados.`,
  },
};

function distanciaSegmento(p: Vec2, a: Vec2, b: Vec2): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const l2 = abx * abx + aby * aby;
  const u = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby) / l2));
  return Math.hypot(p.x - (a.x + u * abx), p.y - (a.y + u * aby));
}

/** Elemento de la mesa bajo una posición (m). Solo para la partida. */
export function elementoEn(estado: EstadoGlobal, p: Vec2): ClaveInfo | null {
  const b = estado.bola;
  if (Math.hypot(p.x - b.posicion.x, p.y - b.posicion.y) <= b.radio + 0.015) return "bola";
  if (estado.obstaculosCirculares.some((o) => Math.hypot(p.x - o.centro.x, p.y - o.centro.y) <= o.radio + 0.01)) return "bumper";
  if (estado.flippers.some((f) => { const s = segmentoFlipper(f); return distanciaSegmento(p, s.p1, s.p2) <= 0.022; })) return "flipper";
  const i = estado.obstaculosPlanos.findIndex((o) => distanciaSegmento(p, o.p1, o.p2) <= 0.018);
  if (i >= 0) return (PUNTOS_PLANOS[i] ?? 0) > 0 ? "resorte" : "pared";
  if (p.x >= 0.5 && p.x <= 0.55 && p.y >= 0.97) return "lanzador";
  if (p.y > 0.95 && p.x > 0.18 && p.x < 0.34) return "drenaje";
  return null;
}