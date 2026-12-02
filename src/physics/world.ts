import { contactoBolaCirculo, contactoBolaSegmento, impactoContinuoSegmento, primerImpacto } from "./collisions";
import type { ImpactoIdentificado } from "./collisions";
import { energiaMecanica } from "./energy";
import { LARGO_MESA } from "./constants";
import { avanzarFlipper, segmentoFlipper, velocidadContactoFlipper } from "./flipper";
import { gravedadEfectiva } from "./gravity";
import { avanzarBola } from "./integrator";
import { respuestaChoque } from "./response";
import type { Bola, EntradasUsuario, EstadoGlobal, EventoColision, Flipper, ObstaculoCircular, ObstaculoPlano, ResultadoPaso } from "./types";
import { escalar, norma, punto, restar, sumar } from "./vec2";

/** Tope de impactos resueltos dentro de un mismo paso (evita bucles infinitos). */
export const MAX_CONTACTOS_POR_PASO = 8;

/** Rapidez normal (m/s) bajo la cual un impacto se trata como contacto en reposo: no genera evento. */
export const UMBRAL_REPOSO = 0.01;

/**
 * Contacto en reposo: si la bola quedó solapada con un obstáculo (por redondeo o por
 * contactos repetidos en un mismo paso), la saca por la normal y anula su velocidad
 * normal entrante. La detección continua no ve un solapamiento que ya existe al inicio.
 */
function corregirPenetracion(
  bola: Bola,
  circulos: readonly ObstaculoCircular[],
  planos: readonly ObstaculoPlano[],
  flippers: readonly Flipper[] = [],
): Bola {
  let actual = bola;
  const contactos = [
    ...circulos.map((o) => ({ c: contactoBolaCirculo(actual, o), vs: { x: 0, y: 0 } })),
    ...planos.map((o) => ({ c: contactoBolaSegmento(actual, o), vs: { x: 0, y: 0 } })),
    ...flippers.map((f) => ({
      c: contactoBolaSegmento(actual, segmentoFlipper(f)),
      vs: velocidadContactoFlipper(f, actual.posicion),
    })),
  ];
  for (const { c, vs } of contactos) {
    if (c === null) continue;
    const vn = punto(restar(actual.velocidad, vs), c.normal);
    actual = {
      ...actual,
      posicion: sumar(actual.posicion, escalar(c.normal, c.profundidad)),
      velocidad: vn < 0 ? restar(actual.velocidad, escalar(c.normal, vn)) : actual.velocidad,
    };
  }
  return actual;
}

/** Entrada (control presionado) que corresponde al flipper de índice i: 0 = izquierdo, 1 = derecho. */
function flipperActivo(i: number, entradas: EntradasUsuario): boolean {
  return i === 0 ? entradas.flipperIzquierdo : entradas.flipperDerecho;
}

/**
 * Primer impacto de la bola contra los flippers dentro del subpaso restante.
 * Cada flipper se evalúa en su posición al inicio del subpaso (avanzado `consumido` s).
 * Su velocidad en el barrido es el desplazamiento del punto del flipper más cercano a la
 * bola entre el inicio y el final del paso, dividido entre `restante`: así se capta la
 * aceleración angular dentro del paso (con ω de inicio, un flipper que arranca en reposo
 * "no se movería" y la bola quedaría empujada sin detectar el choque).
 */
function primerImpactoFlipper(
  bola: Bola,
  siguiente: Bola,
  flippers: readonly Flipper[],
  entradas: EntradasUsuario,
  consumido: number,
  restante: number,
): ImpactoIdentificado | null {
  let mejor: ImpactoIdentificado | null = null;
  flippers.forEach((f, i) => {
    const activo = flipperActivo(i, entradas);
    const inicio = avanzarFlipper(f, activo, consumido);
    const fin = avanzarFlipper(f, activo, consumido + restante);
    const seg = segmentoFlipper(inicio);
    const ab = restar(seg.p2, seg.p1);
    const u = Math.min(1, Math.max(0, punto(restar(bola.posicion, seg.p1), ab) / punto(ab, ab)));
    const q0 = sumar(seg.p1, escalar(ab, u));
    const segFin = segmentoFlipper(fin);
    const q1 = sumar(segFin.p1, escalar(restar(segFin.p2, segFin.p1), u));
    const impacto = impactoContinuoSegmento(
      bola.posicion,
      siguiente.posicion,
      bola.radio,
      seg,
      escalar(restar(q1, q0), 1 / restante),
      restante,
    );
    if (impacto !== null && (mejor === null || impacto.t < mejor.t)) {
      mejor = { ...impacto, tipo: "plano", indice: i };
    }
  });
  return mejor;
}

/**
 * Avanza la simulación un paso de duración dt.
 * Orden: gravedad efectiva, integrar la bola, detección continua, resolver cada
 * impacto con la restitución del obstáculo y la masa de la bola, y repetir con el
 * tiempo restante del paso (contactos múltiples en un mismo paso).
 * Los impactos con rapidez normal menor que UMBRAL_REPOSO se tratan como contacto
 * en reposo: no generan evento; la superficie anula la componente de la aceleración que la empuja
 * y la bola sigue deslizando por la tangente.
 * Función pura: no modifica `estado`; mismo estado y mismo dt dan el mismo resultado.
 * Los flippers (índice 0 = izquierdo, 1 = derecho) se mueven con las entradas y chocan como superficies móviles:
 * la velocidad de salida depende de vc = ω × r.
 * @param estado estado global al inicio del paso
 * @param dt duración del paso (s)
 * @param entradas entradas del usuario (flippers)
 * @returns nuevo estado global y eventos de colisión (instante en s, rapideces en m/s, energía en J)
 */
export function avanzarSimulacion(
  estado: EstadoGlobal,
  dt: number,
  entradas: EntradasUsuario,
): ResultadoPaso {
  let aceleracion = gravedadEfectiva(estado.mesa.gravedad, estado.mesa.inclinacion);
  const eventos: EventoColision[] = [];

  let bola = corregirPenetracion(estado.bola, estado.obstaculosCirculares, estado.obstaculosPlanos, estado.flippers);
  const energiaInicial = energiaMecanica(bola, estado.mesa.gravedad, estado.mesa.inclinacion, LARGO_MESA);
  let restante = dt;
  let consumido = 0;

  for (let i = 0; i < MAX_CONTACTOS_POR_PASO && restante > 0; i++) {
    const siguiente = avanzarBola(bola, aceleracion, restante);
    const fijo = primerImpacto(
      bola.posicion,
      siguiente.posicion,
      bola.radio,
      estado.obstaculosCirculares,
      estado.obstaculosPlanos,
    );
    const movil = primerImpactoFlipper(bola, siguiente, estado.flippers, entradas, consumido, restante);
    const esFlipper = movil !== null && (fijo === null || movil.t < fijo.t);
    const impacto = esFlipper ? movil : fijo;

    if (impacto === null) {
      bola = siguiente;
      restante = 0;
      break;
    }

    const tImpacto = impacto.t * restante;
    const posicionImpacto = sumar(
      bola.posicion,
      escalar(restar(siguiente.posicion, bola.posicion), impacto.t),
    );
    const velocidadAntes = sumar(bola.velocidad, escalar(aceleracion, tImpacto));
    const flipperImpactado = esFlipper
      ? avanzarFlipper(estado.flippers[impacto.indice], flipperActivo(impacto.indice, entradas), consumido + tImpacto)
      : null;
    const vSuperficie =
      flipperImpactado === null ? { x: 0, y: 0 } : velocidadContactoFlipper(flipperImpactado, posicionImpacto);
    const vn = punto(restar(velocidadAntes, vSuperficie), impacto.normal);
    if (Math.abs(vn) < UMBRAL_REPOSO) {
      bola = {
        ...bola,
        posicion: posicionImpacto,
        velocidad: restar(velocidadAntes, escalar(impacto.normal, vn)),
      };
      // Contacto en reposo: la superficie anula la componente de la aceleración que la empuja (fuerza normal,
      // que no hace trabajo) y la bola sigue deslizando por la tangente en el resto del paso.
      const an = punto(aceleracion, impacto.normal);
      if (an < 0) aceleracion = restar(aceleracion, escalar(impacto.normal, an));
      consumido += tImpacto;
      restante -= tImpacto;
      continue;
    }
    const restitucion = esFlipper
      ? estado.flippers[impacto.indice].restitucion
      : impacto.tipo === "circular"
        ? estado.obstaculosCirculares[impacto.indice].restitucion
        : estado.obstaculosPlanos[impacto.indice].restitucion;

    const respuesta = respuestaChoque(velocidadAntes, impacto.normal, restitucion, bola.masa, vSuperficie);
    // ΔE disipada medida en el marco de la superficie; el resto del balance lo aporta el flipper.
    const disipada = 0.5 * bola.masa * (1 - restitucion ** 2) * vn ** 2;

    eventos.push({
      instante: estado.tiempo + consumido + tImpacto,
      tipo: esFlipper ? "flipper" : impacto.tipo,
      indice: impacto.indice,
      punto: sumar(posicionImpacto, escalar(impacto.normal, -bola.radio)),
      normal: impacto.normal,
      velocidadAntes,
      velocidadDespues: respuesta.velocidad,
      rapidezAntes: norma(velocidadAntes),
      rapidezDespues: norma(respuesta.velocidad),
      energiaDisipada: disipada,
      trabajoFlipper: esFlipper ? disipada - respuesta.energiaDisipada : 0,
    });

    bola = { ...bola, posicion: posicionImpacto, velocidad: respuesta.velocidad };
    consumido += tImpacto;
    restante -= tImpacto;
  }

  // Si se agotó el tope de contactos, la bola avanza el resto del paso con la aceleración restringida.
  if (restante > 0) bola = avanzarBola(bola, aceleracion, restante);
  const flippers = estado.flippers.map((f, i) => avanzarFlipper(f, flipperActivo(i, entradas), dt));
  bola = corregirPenetracion(bola, estado.obstaculosCirculares, estado.obstaculosPlanos, flippers);

  // Contacto sostenido con un flipper: la energía que no explican los impactos es trabajo del flipper.
  // Un flipper en reposo no puede hacer trabajo: el residuo numérico no se atribuye a él.
  const sumaDisipada = eventos.reduce((a, e) => a + e.energiaDisipada, 0);
  const sumaTrabajo = eventos.reduce((a, e) => a + e.trabajoFlipper, 0);
  const flipperEnMovimiento = estado.flippers.some((f, i) => f.velocidadAngular !== 0 || flippers[i].velocidadAngular !== 0);
  const trabajoContactoFlipper =
    !flipperEnMovimiento
      ? 0
      : energiaMecanica(bola, estado.mesa.gravedad, estado.mesa.inclinacion, LARGO_MESA) -
        energiaInicial +
        sumaDisipada -
        sumaTrabajo;

  return {
    estado: { ...estado, bola, flippers, tiempo: estado.tiempo + dt },
    eventos,
    trabajoContactoFlipper,
  };
}

/**
 * Modifica el ángulo de inclinación θ de la mesa en el estado físico.
 * Función pura: retorna un nuevo estado con el ángulo actualizado.
 * @param estado estado global actual
 * @param theta nuevo ángulo en radianes (θ ∈ [3°, 15°])
 * @returns nuevo estado global con la inclinación actualizada
 */
export function setTheta(estado: EstadoGlobal, theta: number): EstadoGlobal {
  return {
    ...estado,
    mesa: {
      ...estado.mesa,
      inclinacion: theta,
    },
  };
}

export const setAngle = setTheta;