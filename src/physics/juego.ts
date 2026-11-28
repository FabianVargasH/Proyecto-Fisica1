import { BONUS_DURACION, BONUS_MULTIPLICADOR, BONUS_PUNTOS } from "./constants";
import { velocidadLanzamiento } from "./launcher";
import { crearEstadoJuego, POSICION_CARRIL, PUNTOS_CIRCULARES, PUNTOS_PLANOS, X_CARRIL, Y_DRENAJE } from "./mesa";
import type { EntradasUsuario, EstadoGlobal, EventoColision } from "./types";
import { avanzarSimulacion } from "./world";

/** espera: bola en el carril; juego: bola en juego; fin: sin vidas. */
export type Fase = "espera" | "juego" | "fin";

export interface EstadoJuego {
  fisica: EstadoGlobal; // marcador y vidas viven aquí
  fase: Fase;
  bonus: { activo: boolean; restante: number }; // restante en s de tiempo simulado
  tocados: boolean[]; // bumpers tocados desde el último bonus
}

export interface ResultadoJuego {
  estado: EstadoJuego;
  eventos: EventoColision[];
  trabajoContactoFlipper: number; // J, ver ResultadoPaso
  puntosGanados: number;
  /** "lanzamiento": Uel pasa a K. "drenaje": la bola se repone en el carril (salto de energía, no es error del integrador). */
  intervencion: "lanzamiento" | "drenaje" | null;
}

export function crearPartida(inclinacion?: number): EstadoJuego {
  const fisica = crearEstadoJuego(inclinacion);
  return {
    fisica,
    fase: "espera",
    bonus: { activo: false, restante: 0 },
    tocados: fisica.obstaculosCirculares.map(() => false),
  };
}

/** true si la bola salió del campo de juego por abajo (fuera del carril). */
export function hayDrenaje(estado: EstadoGlobal): boolean {
  return estado.bola.posicion.y > Y_DRENAJE && estado.bola.posicion.x < X_CARRIL;
}

/**
 * Avanza la partida un paso: física, puntuación, bonificación, lanzamiento y drenaje.
 * Lanzador: mientras `compresionLanzador` > 0 la bola espera en el carril; al soltar (0) sale con
 * v0 = x·√(k/m) (½kx² = ½mv0²). Bonificación: tocar los bumpers una vez cada uno otorga BONUS_PUNTOS
 * y activa BONUS_DURACION s con puntos × BONUS_MULTIPLICADOR. Función pura.
 */
export function avanzarJuego(juego: EstadoJuego, dt: number, entradas: EntradasUsuario): ResultadoJuego {
  if (juego.fase === "fin") {
    return { estado: juego, eventos: [], trabajoContactoFlipper: 0, puntosGanados: 0, intervencion: null };
  }
  const max = juego.fisica.lanzador.compresionMaxima;
  const comp = Math.min(max, Math.max(0, entradas.compresionLanzador));
  const previa = juego.fisica.lanzador.compresion;

  let fisica = juego.fisica;
  let fase: Fase = juego.fase;
  let intervencion: ResultadoJuego["intervencion"] = null;
  if (fase === "espera") {
    if (previa > 0 && comp === 0) {
      fisica = {
        ...fisica,
        bola: { ...fisica.bola, velocidad: velocidadLanzamiento(previa, fisica.lanzador.constanteElastica, fisica.bola.masa, fisica.lanzador.direccion) },
        lanzador: { ...fisica.lanzador, compresion: 0 },
      };
      fase = "juego";
      intervencion = "lanzamiento";
    } else {
      fisica = { ...fisica, lanzador: { ...fisica.lanzador, compresion: comp } };
    }
  }

  const paso = avanzarSimulacion(fisica, dt, entradas);
  fisica = paso.estado;

  const tocados = [...juego.tocados];
  const multiplicador = juego.bonus.activo ? BONUS_MULTIPLICADOR : 1;
  let puntos = 0;
  for (const e of paso.eventos) {
    if (e.tipo === "circular") {
      puntos += PUNTOS_CIRCULARES[e.indice] * multiplicador;
      tocados[e.indice] = true;
    } else if (e.tipo === "plano") {
      puntos += (PUNTOS_PLANOS[e.indice] ?? 0) * multiplicador;
    }
  }

  let bonus = juego.bonus.activo
    ? { activo: juego.bonus.restante - dt > 0, restante: Math.max(0, juego.bonus.restante - dt) }
    : juego.bonus;
  let tocadosFinal = tocados;
  if (!bonus.activo && tocados.every(Boolean)) {
    bonus = { activo: true, restante: BONUS_DURACION };
    tocadosFinal = tocados.map(() => false);
    puntos += BONUS_PUNTOS;
  }
  fisica = { ...fisica, marcador: fisica.marcador + puntos };

  if (fase === "juego" && hayDrenaje(fisica)) {
    const vidas = fisica.vidas - 1;
    fisica = {
      ...fisica,
      vidas,
      bola: { ...fisica.bola, posicion: { ...POSICION_CARRIL }, velocidad: { x: 0, y: 0 } },
      lanzador: { ...fisica.lanzador, compresion: 0 },
    };
    fase = vidas > 0 ? "espera" : "fin";
    intervencion = "drenaje";
  }

  return {
    estado: { fisica, fase, bonus, tocados: tocadosFinal },
    eventos: paso.eventos,
    trabajoContactoFlipper: paso.trabajoContactoFlipper,
    puntosGanados: puntos,
    intervencion,
  };
}