import { COMPRESION_MAXIMA, DT, INCLINACION_INICIAL, LARGO_MESA } from "./constants";
import { crearBalance, registrarPaso } from "./balance";
import type { BalanceEnergia } from "./balance";
import { energiaCinetica, energiaMecanica, energiaPotencialGravitatoria } from "./energy";
import { avanzarJuego, crearPartida } from "./juego";
import type { EstadoJuego, Fase } from "./juego";
import { energiaElastica } from "./launcher";
import type { EntradasUsuario, EstadoGlobal } from "./types";
import { punto } from "./vec2";

/**
 * Corrida auditada de la partida, sin interfaz.
 *
 * El «guion» reemplaza al jugador con reglas fijas y deterministas (sin azar):
 *  - Lanzador: en cada fase de espera comprime a RITMO_COMPRESION m/s durante TIEMPO_COMPRESION s
 *    (x = 4 cm → v₀ = x·√(k/m) ≈ 3.2 m/s) y suelta.
 *  - Flippers: cada uno se acciona PULSO_FLIPPER s en cada PERIODO_FLIPPER s; el derecho va desfasado medio período.
 * Mismo guion, misma inclinación y mismo dt producen siempre exactamente los mismos datos.
 */
export const RITMO_COMPRESION = 0.04; // m/s
export const TIEMPO_COMPRESION = 1.0; // s
export const PERIODO_FLIPPER = 0.8; // s
export const PULSO_FLIPPER = 0.2; // s

export interface FilaAuditoria {
  t: number; // s
  x: number; // m
  y: number; // m
  vx: number; // m/s
  vy: number; // m/s
  k: number; // J
  ug: number; // J
  uel: number; // J
  e: number; // J
  fase: Fase;
  marcador: number;
  vidas: number;
  anguloFlipperIzq: number; // rad
  anguloFlipperDer: number; // rad
  colisiones: number; // impactos en el paso
  disipada: number; // J disipados en el paso
  aportadaFlipper: number; // J que el flipper entrega en el paso
  intervencion: string; // "", "lanzamiento" o "drenaje"
  residuo: number; // J, ε del balance en el paso
}

export interface RegistroColision {
  t: number; // s
  tipo: "circular" | "plano" | "flipper";
  indice: number;
  x: number; // m, punto de contacto
  y: number;
  nx: number; // normal unitaria
  ny: number;
  rapidezAntes: number; // m/s
  rapidezDespues: number; // m/s
  vnAntes: number; // m/s, componente normal antes
  vnDespues: number; // m/s, componente normal después
  eDeclarada: number; // restitución del obstáculo
  eMedida: number | null; // −vn⁺/vn⁻ (null en flippers: la superficie se mueve)
  disipada: number; // J
  trabajoFlipper: number; // J
}

export interface ResultadoAuditoria {
  filas: FilaAuditoria[];
  colisiones: RegistroColision[];
  balance: BalanceEnergia;
  estadoFinal: EstadoJuego;
  pasos: number;
  tiempo: number;
}

function energiaTotal(e: EstadoGlobal): number {
  const uel = energiaElastica(e.lanzador.constanteElastica, e.lanzador.compresion);
  return energiaMecanica(e.bola, e.mesa.gravedad, e.mesa.inclinacion, LARGO_MESA, uel);
}

/** Entradas que el guion aplica en el instante t. `tEspera` es el tiempo que lleva la bola en el carril. */
export function guionEntradas(t: number, fase: Fase, tEspera: number): EntradasUsuario {
  const comprime = fase === "espera" && tEspera < TIEMPO_COMPRESION;
  return {
    flipperIzquierdo: t % PERIODO_FLIPPER < PULSO_FLIPPER,
    flipperDerecho: (t + PERIODO_FLIPPER / 2) % PERIODO_FLIPPER < PULSO_FLIPPER,
    compresionLanzador: comprime ? Math.min(COMPRESION_MAXIMA, RITMO_COMPRESION * tEspera) : 0,
  };
}

function filaDe(e: EstadoGlobal, fase: Fase, colisiones: number, disipada: number, aportada: number, intervencion: string, residuo: number): FilaAuditoria {
  const uel = energiaElastica(e.lanzador.constanteElastica, e.lanzador.compresion);
  const k = energiaCinetica(e.bola);
  const ug = energiaPotencialGravitatoria(e.bola, e.mesa.gravedad, e.mesa.inclinacion, LARGO_MESA);
  return {
    t: e.tiempo,
    x: e.bola.posicion.x,
    y: e.bola.posicion.y,
    vx: e.bola.velocidad.x,
    vy: e.bola.velocidad.y,
    k,
    ug,
    uel,
    e: k + ug + uel,
    fase,
    marcador: e.marcador,
    vidas: e.vidas,
    anguloFlipperIzq: e.flippers[0]?.angulo ?? 0,
    anguloFlipperDer: e.flippers[1]?.angulo ?? 0,
    colisiones,
    disipada,
    aportadaFlipper: aportada,
    intervencion,
    residuo,
  };
}

/** Simula `duracion` s de partida con el guion (o hasta que se acaben las bolas) y devuelve toda la evidencia. */
export function simularPartidaGuionada(opciones: { duracion?: number; inclinacion?: number } = {}): ResultadoAuditoria {
  const duracion = opciones.duracion ?? 60;
  let juego: EstadoJuego = crearPartida(opciones.inclinacion ?? INCLINACION_INICIAL);
  let balance = crearBalance(energiaTotal(juego.fisica));
  const filas: FilaAuditoria[] = [filaDe(juego.fisica, juego.fase, 0, 0, 0, "", 0)];
  const colisiones: RegistroColision[] = [];
  const pasos = Math.round(duracion / DT);
  let tEspera = 0;
  let hechos = 0;

  for (let i = 0; i < pasos && juego.fase !== "fin"; i++) {
    const antes = juego.fisica;
    const faseAntes = juego.fase;
    const entradas = guionEntradas(antes.tiempo, faseAntes, tEspera);
    const r = avanzarJuego(juego, DT, entradas);
    const despues = r.estado.fisica;

    const disipada = r.eventos.reduce((s, e) => s + e.energiaDisipada, 0);
    const aportada = r.eventos.reduce((s, e) => s + e.trabajoFlipper, 0) + r.trabajoContactoFlipper;
    const tipo = r.intervencion === "drenaje" ? "reposicion" : faseAntes === "espera" && r.intervencion !== "lanzamiento" ? "usuario" : "normal";
    const paso = registrarPaso(balance, {
      energiaAntes: energiaTotal(antes),
      energiaDespues: energiaTotal(despues),
      disipada,
      aportada,
      tipo,
      deltaElastica:
        energiaElastica(despues.lanzador.constanteElastica, despues.lanzador.compresion) -
        energiaElastica(antes.lanzador.constanteElastica, antes.lanzador.compresion),
    });
    balance = paso.balance;

    for (const e of r.eventos) {
      const vnAntes = punto(e.velocidadAntes, e.normal);
      const vnDespues = punto(e.velocidadDespues, e.normal);
      const declarada =
        e.tipo === "circular" ? antes.obstaculosCirculares[e.indice].restitucion : e.tipo === "plano" ? antes.obstaculosPlanos[e.indice].restitucion : antes.flippers[e.indice].restitucion;
      colisiones.push({
        t: e.instante,
        tipo: e.tipo,
        indice: e.indice,
        x: e.punto.x,
        y: e.punto.y,
        nx: e.normal.x,
        ny: e.normal.y,
        rapidezAntes: e.rapidezAntes,
        rapidezDespues: e.rapidezDespues,
        vnAntes,
        vnDespues,
        eDeclarada: declarada,
        eMedida: e.tipo === "flipper" || vnAntes === 0 ? null : -vnDespues / vnAntes,
        disipada: e.energiaDisipada,
        trabajoFlipper: e.trabajoFlipper,
      });
    }

    filas.push(filaDe(despues, r.estado.fase, r.eventos.length, disipada, aportada, r.intervencion ?? "", paso.residuoPaso));
    tEspera = r.estado.fase === "espera" ? (faseAntes === "espera" ? tEspera + DT : DT) : 0;
    juego = r.estado;
    hechos++;
  }

  return { filas, colisiones, balance, estadoFinal: juego, pasos: hechos, tiempo: juego.fisica.tiempo };
}