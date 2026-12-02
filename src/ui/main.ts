import "./style.css";
import {
  ANCHO_MESA,
  COMPRESION_MAXIMA,
  DT,
  E_CIRCULAR,
  E_PLANO,
  GRAVEDAD,
  INCLINACION_INICIAL,
  INCLINACION_MAX,
  INCLINACION_MIN,
  K_LANZADOR,
  LARGO_MESA,
  MASA_BOLA,
  RADIO_BOLA,
  avanzarJuego,
  avanzarSimulacion,
  crearPartida,
  energiaCinetica,
  energiaElastica,
  energiaMecanica,
  energiaPotencialGravitatoria,
  gravedadEfectiva,
  norma,
  crearBalance,
  energiaTeorica,
  registrarPaso,
  registrarReposicion,
} from "../physics/index";
import type {
  EntradasUsuario,
  EstadoGlobal,
  EstadoJuego,
  EventoColision,
  ObstaculoCircular,
  ObstaculoPlano,
  BalanceEnergia,
} from "../physics/index";
import { crearGraficaDisipacion, crearGraficaEnergia, crearGraficaRapidez } from "./charts";
import { PanelControles } from "./controls";
import { INFO, elementoEn } from "./info";
import type { ClaveInfo } from "./info";
import { MesaRenderer } from "./renderer";

// Entradas por defecto (sin controles activos en el estado base)
const ENTRADAS_BASE: EntradasUsuario = {
  flipperIzquierdo: false,
  flipperDerecho: false,
  compresionLanzador: 0,
};

// Definición de escenarios de laboratorio
function crearEscenario(id: string): {
  planos: ObstaculoPlano[];
  circulos: ObstaculoCircular[];
  posicionInicial: { x: number; y: number };
} {
  switch (id) {
    case "laboratorio":
      return {
        planos: [
          // Pared izquierda
          { p1: { x: 0.005, y: 0.05 }, p2: { x: 0.005, y: 1.0 }, restitucion: E_PLANO },
          // Pared derecha
          { p1: { x: ANCHO_MESA - 0.005, y: 0.05 }, p2: { x: ANCHO_MESA - 0.005, y: 1.0 }, restitucion: E_PLANO },
          // Piso inferior
          { p1: { x: 0, y: 1.0 }, p2: { x: ANCHO_MESA, y: 1.0 }, restitucion: E_PLANO },
        ],
        circulos: [
          { centro: { x: 0.28, y: 0.42 }, radio: 0.045, restitucion: E_CIRCULAR },
          { centro: { x: 0.16, y: 0.65 }, radio: 0.04, restitucion: E_CIRCULAR },
          { centro: { x: 0.40, y: 0.65 }, radio: 0.04, restitucion: E_CIRCULAR },
        ],
        posicionInicial: { x: 0.28, y: 0.12 },
      };

    case "caida_libre":
      return {
        planos: [
          { p1: { x: 0, y: LARGO_MESA - 0.02 }, p2: { x: ANCHO_MESA, y: LARGO_MESA - 0.02 }, restitucion: E_PLANO },
        ],
        circulos: [],
        posicionInicial: { x: 0.28, y: 0.05 },
      };

    case "headless":
    default:
      // Escenario exacto del script headless
      return {
        planos: [
          { p1: { x: 0, y: 0.70 }, p2: { x: ANCHO_MESA, y: 0.70 }, restitucion: E_PLANO },
        ],
        circulos: [],
        posicionInicial: { x: 0.28, y: 0.10 },
      };
  }
}

// Variables globales de la sesión interactiva
/** Inclinación de la mesa (θ) en radianes, restringida a [INCLINACION_MIN, INCLINACION_MAX] */
let theta: number = INCLINACION_INICIAL;
let escenarioActualId = "partida";
/** "partida": juego completo con flippers y lanzador; "laboratorio": escenarios de validación sin reglas de juego. */
let modo: "partida" | "laboratorio" = "partida";
let juego: EstadoJuego = crearPartida(INCLINACION_INICIAL);
const teclas = { izquierda: false, derecha: false, espacio: false };
/** Compresión que el usuario aplica al resorte mientras mantiene ESPACIO (m). */
let compresionUsuario = 0;
const RITMO_COMPRESION = 0.04; // m/s
let totalTrabajoFlipperSesion = 0;
/** Último punto donde el usuario colocó la bola en un laboratorio; «Reiniciar» la devuelve ahí. */
let posicionUsuario: { x: number; y: number } | null = null;
let depuracion = false;
let velocidadSimulacion = 1.0;
let reproduciendo = false;
let acumuladorTiempo = 0;
let ultimoFrame = 0;
let totalColisionesSesion = 0;
let totalEnergiaDisipadaSesion = 0;

// Historial para exportación CSV
interface RegistroCSV {
  t: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  k: number;
  ug: number;
  uel: number;
  e: number;
  colisiones: number;
  disipada: number;
  residuo: number; // J, ε del balance de energía en el paso
  aportada: number; // J que el flipper entrega a la bola en el paso
  intervencion: string; // "", "lanzamiento", "drenaje" o "reposicion_manual"
}
const historialCSV: RegistroCSV[] = [];

// Estado inicial del sistema
function inicializarEstado(escenarioId = "partida", inclinacion = theta): EstadoGlobal {
  modo = escenarioId === "partida" ? "partida" : "laboratorio";
  if (modo === "partida") {
    juego = crearPartida(inclinacion);
    return juego.fisica;
  }
  const conf = crearEscenario(escenarioId);
  return {
    bola: {
      posicion: { ...(posicionUsuario ?? conf.posicionInicial) },
      velocidad: { x: 0, y: 0 },
      radio: RADIO_BOLA,
      masa: MASA_BOLA,
    },
    obstaculosCirculares: conf.circulos,
    obstaculosPlanos: conf.planos,
    flippers: [],
    lanzador: {
      constanteElastica: K_LANZADOR,
      compresion: 0,
      direccion: { x: 0, y: -1 },
      compresionMaxima: COMPRESION_MAXIMA,
    },
    mesa: {
      inclinacion,
      gravedad: GRAVEDAD,
    },
    marcador: 0,
    vidas: 3,
    tiempo: 0,
  };
}

let estado: EstadoGlobal = inicializarEstado(escenarioActualId);
// Energía total K + Ug + Uel de un estado (J)
function energiaTotal(e: EstadoGlobal): number {
  const uel = energiaElastica(e.lanzador.constanteElastica, e.lanzador.compresion);
  return energiaMecanica(e.bola, e.mesa.gravedad, e.mesa.inclinacion, LARGO_MESA, uel);
}
let balance: BalanceEnergia = crearBalance(energiaTotal(estado));

// Elementos DOM del HUD de telemetría
const canvasMesa = document.getElementById("mesa") as HTMLCanvasElement;
const canvasRapidez = document.getElementById("grafica-rapidez") as HTMLCanvasElement;
const canvasEnergia = document.getElementById("grafica-energia") as HTMLCanvasElement;
const canvasDisipacion = document.getElementById("grafica-disipacion") as HTMLCanvasElement;

const elTiempo = document.getElementById("telemetria-tiempo");
const elRapidez = document.getElementById("telemetria-rapidez");
const elPosicion = document.getElementById("telemetria-posicion");
const elAceleracion = document.getElementById("telemetria-aceleracion");
const elAngulo = document.getElementById("telemetria-angulo");
const elEnergiaK = document.getElementById("telemetria-k");
const elEnergiaUg = document.getElementById("telemetria-ug");
const elEnergiaEm = document.getElementById("telemetria-em");
const elColisiones = document.getElementById("telemetria-colisiones");
const elDisipada = document.getElementById("telemetria-disipada");
const elEstadoSim = document.getElementById("estado-simulacion");
const elTrabajo = document.getElementById("telemetria-trabajo");
const elHud = document.getElementById("hud-juego");
const elMarcador = document.getElementById("hud-marcador");
const elVidas = document.getElementById("hud-vidas");
const elBonus = document.getElementById("hud-bonus");
const elMensaje = document.getElementById("hud-mensaje");
const elMandos = document.getElementById("mandos");
const elHintLab = document.getElementById("hint-lab");
const elPopover = document.getElementById("popover");
const elPopoverTitulo = document.getElementById("popover-titulo");
const elPopoverTexto = document.getElementById("popover-texto");
const elModal = document.getElementById("modal-ayuda");
const elGame = document.getElementById("game");
const elDebugPanel = document.getElementById("debug-panel");
const elBtnDepuracion = document.getElementById("btn-depuracion");

// Inicializar renderer y gráficas
const renderer = new MesaRenderer(canvasMesa);
const graficaRapidez = crearGraficaRapidez(canvasRapidez);
const graficaEnergia = crearGraficaEnergia(canvasEnergia);
const graficaDisipacion = crearGraficaDisipacion(canvasDisipacion);

// Dibuja la mesa con la información de la partida ya aplicada (también en el primer cuadro y en pausa)
function dibujar(eventos: readonly EventoColision[] = []): void {
  renderer.setJuego({ partida: modo === "partida", bonus: juego.bonus.activo, tocados: juego.tocados });
  renderer.render(estado, eventos);
}

// Registro en historial CSV
function registrarPuntoCSV(colisiones: number, disipada: number, aportada = 0, intervencion = "", residuo = 0): void {
  const k = energiaCinetica(estado.bola);
  const ug = energiaPotencialGravitatoria(estado.bola, estado.mesa.gravedad, estado.mesa.inclinacion, LARGO_MESA);
  const uel = energiaElastica(estado.lanzador.constanteElastica, estado.lanzador.compresion);
  historialCSV.push({
    t: estado.tiempo,
    x: estado.bola.posicion.x,
    y: estado.bola.posicion.y,
    vx: estado.bola.velocidad.x,
    vy: estado.bola.velocidad.y,
    k,
    ug,
    uel,
    e: k + ug + uel,
    colisiones,
    disipada,
    residuo,
    aportada,
    intervencion,
  });
}

// Actualizar textos de telemetría
function actualizarTelemetria(): void {
  const rap = norma(estado.bola.velocidad);
  const a = gravedadEfectiva(estado.mesa.gravedad, estado.mesa.inclinacion);
  const k = energiaCinetica(estado.bola);
  const ug = energiaPotencialGravitatoria(estado.bola, estado.mesa.gravedad, estado.mesa.inclinacion, LARGO_MESA);
  const uel = energiaElastica(estado.lanzador.constanteElastica, estado.lanzador.compresion);
  const em = energiaMecanica(estado.bola, estado.mesa.gravedad, estado.mesa.inclinacion, LARGO_MESA, uel);
  const anguloDeg = (estado.mesa.inclinacion * 180) / Math.PI;

  if (elTiempo) elTiempo.textContent = `${estado.tiempo.toFixed(3)} s`;
  if (elRapidez) elRapidez.textContent = `${rap.toFixed(3)} m/s`;
  if (elPosicion) elPosicion.textContent = `(${estado.bola.posicion.x.toFixed(2)}, ${estado.bola.posicion.y.toFixed(2)}) m`;
  if (elAceleracion) elAceleracion.textContent = `${a.y.toFixed(2)} m/s²`;
  if (elAngulo) elAngulo.textContent = `${anguloDeg.toFixed(1)}° (${estado.mesa.inclinacion.toFixed(3)} rad)`;
  if (elEnergiaK) elEnergiaK.textContent = `${k.toFixed(4)} J`;
  if (elEnergiaUg) elEnergiaUg.textContent = `${ug.toFixed(4)} J`;
  if (elEnergiaEm) elEnergiaEm.textContent = `${em.toFixed(4)} J`;
  if (elColisiones) elColisiones.textContent = `${totalColisionesSesion}`;
  if (elDisipada) elDisipada.textContent = `${totalEnergiaDisipadaSesion.toFixed(4)} J`;
  if (elTrabajo) elTrabajo.textContent = `${totalTrabajoFlipperSesion.toFixed(4)} J`;
  actualizarHUD();
  actualizarDepuracion();
  

  if (elEstadoSim) {
    elEstadoSim.textContent = reproduciendo ? "Simulando (en ejecución)" : "Pausado (en reposo)";
    elEstadoSim.className = reproduciendo ? "badge badge-activo" : "badge badge-pausado";
  }
}

// Marcador, vidas, bonificación, botones en pantalla y mensaje de ayuda
function actualizarHUD(): void {
  const partida = modo === "partida";
  if (elHud) elHud.hidden = !partida;
  if (elMandos) elMandos.hidden = !partida;
  if (elHintLab) elHintLab.hidden = partida;
  const mandos: [string, boolean][] = [["mando-izq", teclas.izquierda], ["mando-der", teclas.derecha], ["mando-lanzar", teclas.espacio]];
  for (const [id, activo] of mandos) document.getElementById(id)?.classList.toggle("activo", activo);
  if (!partida) {
    if (elMensaje) elMensaje.textContent = "";
    return;
  }

  if (elMarcador) elMarcador.textContent = `${estado.marcador}`;
  if (elVidas) elVidas.textContent = "●".repeat(estado.vidas) + "○".repeat(Math.max(0, 3 - estado.vidas));
  if (elBonus) {
    elBonus.textContent = juego.bonus.activo
      ? `×2 ${juego.bonus.restante.toFixed(1)}s`
      : `${juego.tocados.filter(Boolean).length}/${juego.tocados.length}`;
    elBonus.className = juego.bonus.activo ? "led-value led-bonus-activo" : "led-value";
  }
  if (elMensaje) {
    const x = estado.lanzador.compresion;
    if (juego.fase === "fin") {
      elMensaje.textContent = `FIN DE LA PARTIDA · ${estado.marcador} puntos · pulsa Reiniciar`;
    } else if (juego.fase === "espera" && x > 0) {
      const v0 = x * Math.sqrt(estado.lanzador.constanteElastica / estado.bola.masa);
      elMensaje.textContent = `x = ${x.toFixed(3)} m · Uel = ${energiaElastica(estado.lanzador.constanteElastica, x).toFixed(3)} J → v₀ = ${v0.toFixed(2)} m/s · suelta para lanzar`;
    } else if (juego.fase === "espera") {
      elMensaje.textContent = "Mantén ESPACIO para comprimir el lanzador y suéltalo para lanzar";
    } else {
      elMensaje.textContent = "← → mueven los flippers · haz clic en un elemento para ver qué hace";
    }
  }
}
// Modo depuración: balance de energía en vivo
const fmtJ = (v: number): string => `${v < 0 ? "−" : ""}${Math.abs(v).toFixed(4)}`;
const fmtSigno = (v: number): string => `${v < 0 ? "−" : "+"}${Math.abs(v).toFixed(4)}`;

function actualizarDepuracion(): void {
  if (!depuracion) return;
  const k = energiaCinetica(estado.bola);
  const ug = energiaPotencialGravitatoria(estado.bola, estado.mesa.gravedad, estado.mesa.inclinacion, LARGO_MESA);
  const uel = energiaElastica(estado.lanzador.constanteElastica, estado.lanzador.compresion);
  const total = k + ug + uel;
  const eps = total - energiaTeorica(balance);
  const poner = (id: string, texto: string) => {
    const el = document.getElementById(id);
    if (el) el.textContent = texto;
  };
  poner("dbg-e", fmtJ(total));
  poner("dbg-e0", fmtJ(balance.inicial));
  poner("dbg-disip", fmtSigno(-balance.disipada));
  poner("dbg-flipper", fmtSigno(balance.flipper));
  poner("dbg-interv", fmtSigno(balance.intervenciones));
  poner("dbg-eps", eps.toExponential(1));
  const reparto = total > 0 ? [k, ug, uel].map((v) => `${Math.max(0, (v / total) * 100).toFixed(1)}%`) : ["0%", "0%", "0%"];
  ["dbg-bk", "dbg-bug", "dbg-buel"].forEach((id, i) => {
    const el = document.getElementById(id);
    if (el) el.style.width = reparto[i];
  });
  const estadoEl = document.getElementById("dbg-estado");
  if (estadoEl) {
    const cierra = Math.abs(eps) < 1e-4 && balance.residuoMaximo < 1e-4;
    estadoEl.textContent = `${cierra ? "✔ cierra" : "⚠ no cierra"} · máx/paso ${balance.residuoMaximo.toExponential(1)}`;
    estadoEl.title = "El balance cierra si |ε| y el máximo por paso son menores que 0.1 mJ";
    estadoEl.className = cierra ? "debug-estado" : "debug-estado alerta";
  }
}

function alternarDepuracion(): void {
  depuracion = !depuracion;
  renderer.setDepuracion(depuracion);
  if (elDebugPanel) elDebugPanel.hidden = !depuracion;
  const leyenda = document.getElementById("debug-leyenda");
  if (leyenda) leyenda.hidden = !depuracion;
  elBtnDepuracion?.classList.toggle("activo", depuracion);
  elBtnDepuracion?.setAttribute("aria-pressed", String(depuracion));
  actualizarDepuracion();
  dibujar();
}
elBtnDepuracion?.addEventListener("click", alternarDepuracion);
window.addEventListener("keydown", (evt) => {
  if (evt.code === "KeyD" && !evt.repeat && !evt.ctrlKey && !evt.metaKey && !evt.altKey) alternarDepuracion();
});


// Animación visual de la inclinación: la mesa se inclina mientras se mueve el slider y se muestra el ángulo
const elCabinet = document.getElementById("cabinet");
const elTilt = document.getElementById("tilt-overlay");
const elTiltGrados = document.getElementById("tilt-grados");
const elTiltRampa = document.getElementById("tilt-rampa");
const elTiltArco = document.getElementById("tilt-arco");
let temporizadorTilt: number | undefined;

function mostrarInclinacion(rad: number): void {
  const grados = (rad * 180) / Math.PI;
  elCabinet?.style.setProperty("--tilt", `${grados.toFixed(2)}deg`);
  elCabinet?.classList.add("inclinando");
  elTilt?.classList.add("visible");
  if (elTiltGrados) elTiltGrados.textContent = `${grados.toFixed(1)}°`;
  elTiltRampa?.setAttribute("transform", `rotate(${(-grados).toFixed(2)} 10 60)`);
  elTiltArco?.setAttribute("d", `M 50 60 A 40 40 0 0 0 ${(10 + 40 * Math.cos(rad)).toFixed(2)} ${(60 - 40 * Math.sin(rad)).toFixed(2)}`);
  window.clearTimeout(temporizadorTilt);
  temporizadorTilt = window.setTimeout(() => {
    elCabinet?.classList.remove("inclinando");
    elTilt?.classList.remove("visible");
  }, 1000);
}

/**
 * Modifica el ángulo de inclinación θ de la mesa (en radianes), actualizando los controles
 * y reiniciando la simulación: θ es constante durante la partida (Avance 1).
 * @param nuevoTheta ángulo en radianes, θ ∈ [INCLINACION_MIN, INCLINACION_MAX]
 */
export function setTheta(nuevoTheta: number): void {
  theta = Math.max(INCLINACION_MIN, Math.min(INCLINACION_MAX, nuevoTheta));
  panelControles.fijarAngulo(theta);
  // θ es constante durante la partida (Avance 1): cambiarlo reinicia la simulación.
  reiniciarSimulacion();
}

export const setAngle = setTheta;

// Inicializar controles
const panelControles: PanelControles = new PanelControles({
  onTogglePlay: (reproducir) => {
    reproduciendo = reproducir;
    if (reproducir) {
      ultimoFrame = performance.now();
    }
    actualizarTelemetria();
  },
  onPaso: () => {
    ejecutarPaso(DT);
    dibujar();
    actualizarTelemetria();
  },
  onReiniciar: () => {
    // Pausa y deja la bola lista: en un laboratorio vuelve al punto donde el usuario la colocó.
    panelControles.pausar();
    reiniciarSimulacion();
  },
  onVistaPreviaAngulo: (thetaRad) => {
    mostrarInclinacion(thetaRad);
  },
  onCambioAngulo: (thetaRad) => {
    setTheta(thetaRad);
  },
  onCambioEscenario: (escenarioId) => {
    escenarioActualId = escenarioId;
    posicionUsuario = null; // cada escenario empieza en su propio punto de partida
    reiniciarSimulacion();
  },
  onCambioVelocidad: (mult) => {
    velocidadSimulacion = mult;
  },
  onAlternarVectores: (mostrar) => {
    renderer.setOpciones({ mostrarVectores: mostrar });
    dibujar();
  },
  onAlternarRastro: (mostrar) => {
    renderer.setOpciones({ mostrarRastro: mostrar });
    dibujar();
  },
  onAlternarRejilla: (mostrar) => {
    renderer.setOpciones({ mostrarRejilla: mostrar });
    dibujar();
  },
  onExportarCSV: () => {
    exportarTelemetriaCSV();
  },
});

// Teclado: ESPACIO carga y suelta el lanzador, ← y → accionan los flippers
function manejarTecla(evt: KeyboardEvent, presionada: boolean): void {
  const mapa: Record<string, keyof typeof teclas> = { ArrowLeft: "izquierda", ArrowRight: "derecha", Space: "espacio" };
  const tecla = mapa[evt.code];
  if (!tecla) return;
  const activo = document.activeElement;
  if (activo instanceof HTMLSelectElement || (activo instanceof HTMLInputElement && activo.type === "range")) activo.blur();
  evt.preventDefault();
  teclas[tecla] = presionada;
  if (presionada && modo === "partida" && juego.fase !== "fin") panelControles.iniciar();
}
window.addEventListener("keydown", (evt) => manejarTecla(evt, true));
window.addEventListener("keyup", (evt) => manejarTecla(evt, false));
window.addEventListener("blur", () => {
  teclas.izquierda = teclas.derecha = teclas.espacio = false;
});

// Ventana emergente con la explicación de un elemento del juego
function mostrarInfo(clave: ClaveInfo, x: number, y: number): void {
  if (!elPopover || !elPopoverTitulo || !elPopoverTexto || !elGame) return;
  elPopoverTitulo.textContent = INFO[clave].titulo;
  elPopoverTexto.textContent = INFO[clave].texto;
  elPopover.hidden = false;
  const caja = elPopover.parentElement!.getBoundingClientRect();
  const ancho = elPopover.offsetWidth;
  const alto = elPopover.offsetHeight;
  elPopover.style.left = `${Math.max(6, Math.min(caja.width - ancho - 6, x - caja.left - ancho / 2))}px`;
  elPopover.style.top = `${Math.max(6, Math.min(caja.height - alto - 6, y - caja.top + 34))}px`;
}
function cerrarInfo(): void {
  if (elPopover) elPopover.hidden = true;
}
document.getElementById("popover-cerrar")?.addEventListener("click", cerrarInfo);
window.addEventListener("keydown", (evt) => {
  if (evt.code === "Escape") {
    cerrarInfo();
    if (elModal) elModal.hidden = true;
  }
});

// Marcador, bolas y bonus: clic para ver su explicación
document.querySelectorAll<HTMLElement>("[data-info]").forEach((el) => {
  el.addEventListener("click", (evt) => {
    evt.stopPropagation();
    const r = el.getBoundingClientRect();
    const mesa = canvasMesa.getBoundingClientRect();
    mostrarInfo(el.dataset.info as ClaveInfo, r.left + r.width / 2 - 0, Math.max(mesa.top + 10, r.bottom - 14));
  });
});

// Laboratorios: el clic coloca la bola (se marca como intervención en las gráficas y en el CSV).
// Partida: el clic explica el elemento que se toca.
canvasMesa.addEventListener("pointerdown", (evt) => {
  const pos = renderer.pantallaAMesa(evt.clientX, evt.clientY);
  if (!pos) return;
  if (modo === "partida") {
    const clave = elementoEn(estado, pos);
    if (clave) mostrarInfo(clave, evt.clientX, evt.clientY);
    else cerrarInfo();
    return;
  }
  posicionUsuario = { ...pos };
  const emAntesClic = energiaTotal(estado);
  estado = { ...estado, bola: { ...estado.bola, posicion: pos, velocidad: { x: 0, y: 0 } } };
  balance = registrarReposicion(balance, emAntesClic, energiaTotal(estado));
  renderer.limpiarRastro();
  graficaRapidez.registrar(estado.tiempo, estado.bola.velocidad, [], "reposicion");
  const k = energiaCinetica(estado.bola);
  const ug = energiaPotencialGravitatoria(estado.bola, estado.mesa.gravedad, estado.mesa.inclinacion, LARGO_MESA);
  graficaEnergia.registrar(estado.tiempo, k, ug, 0, k + ug, "reposicion");
  registrarPuntoCSV(0, 0, 0, "reposicion_manual");
  dibujar();
  actualizarTelemetria();
});
document.addEventListener("pointerdown", (evt) => {
  if (elPopover && !elPopover.hidden && !elPopover.contains(evt.target as Node) && evt.target !== canvasMesa && !(evt.target as HTMLElement).closest("[data-info]")) cerrarInfo();
});

// Botones en pantalla (ratón o táctil), equivalentes al teclado
function ligarMando(id: string, tecla: keyof typeof teclas): void {
  const el = document.getElementById(id);
  if (!el) return;
  const poner = (v: boolean) => (evt: Event) => {
    evt.preventDefault();
    teclas[tecla] = v;
    if (v && modo === "partida" && juego.fase !== "fin") panelControles.iniciar();
    actualizarHUD();
  };
  el.addEventListener("pointerdown", poner(true));
  for (const tipo of ["pointerup", "pointerleave", "pointercancel"]) el.addEventListener(tipo, poner(false));
}
ligarMando("mando-izq", "izquierda");
ligarMando("mando-der", "derecha");
ligarMando("mando-lanzar", "espacio");

// Ventana "Cómo jugar"
function cerrarAyuda(): void {
  if (elModal) elModal.hidden = true;
  try {
    sessionStorage.setItem("pinball-ayuda-vista", "1");
  } catch {
    /* almacenamiento no disponible */
  }
}
document.getElementById("btn-ayuda")?.addEventListener("click", () => {
  if (elModal) elModal.hidden = false;
});
document.getElementById("modal-cerrar")?.addEventListener("click", cerrarAyuda);
try {
  if (sessionStorage.getItem("pinball-ayuda-vista") !== "1" && elModal) elModal.hidden = false;
} catch {
  /* almacenamiento no disponible */
}

// Reinicio de la simulación
function reiniciarSimulacion(): void {
  estado = inicializarEstado(escenarioActualId, theta);
  totalColisionesSesion = 0;
  totalEnergiaDisipadaSesion = 0;
  totalTrabajoFlipperSesion = 0;
  compresionUsuario = 0;
  acumuladorTiempo = 0;
  historialCSV.length = 0;
  balance = crearBalance(energiaTotal(estado));
  registrarPuntoCSV(0, 0);

  graficaRapidez.reiniciar();
  graficaEnergia.reiniciar();
  graficaDisipacion.reiniciar();
  renderer.limpiarRastro();
  dibujar();
  actualizarTelemetria();
}

// Entradas del usuario para el paso actual; el lanzador solo se carga mientras la bola espera en el carril
function entradasActuales(dt: number): EntradasUsuario {
  if (modo !== "partida") return ENTRADAS_BASE;
  if (juego.fase === "espera" && teclas.espacio) {
    compresionUsuario = Math.min(COMPRESION_MAXIMA, compresionUsuario + RITMO_COMPRESION * dt);
  } else if (!teclas.espacio || juego.fase !== "espera") {
    compresionUsuario = 0;
  }
  return {
    flipperIzquierdo: teclas.izquierda,
    flipperDerecho: teclas.derecha,
    compresionLanzador: juego.fase === "espera" ? compresionUsuario : 0,
  };
}

// Ejecución de un paso determinista del motor de física
function ejecutarPaso(deltaT: number): void {
  const entradas = entradasActuales(deltaT);
  const emAntes = energiaTotal(estado);
  const uelAntes = energiaElastica(estado.lanzador.constanteElastica, estado.lanzador.compresion);
  let eventos: readonly EventoColision[];
  let aportada = 0;
  let intervencion: string | null = null;
  const faseAntes = juego.fase;

  if (modo === "partida") {
    const r = avanzarJuego(juego, deltaT, entradas);
    juego = r.estado;
    estado = juego.fisica;
    eventos = r.eventos;
    intervencion = r.intervencion;
    aportada = r.eventos.reduce((s, e) => s + e.trabajoFlipper, 0) + r.trabajoContactoFlipper;
  } else {
    const r = avanzarSimulacion(estado, deltaT, entradas);
    estado = r.estado;
    eventos = r.eventos;
  }

  let disipadaPaso = 0;
  for (const evento of eventos) {
    totalColisionesSesion++;
    totalEnergiaDisipadaSesion += evento.energiaDisipada;
    disipadaPaso += evento.energiaDisipada;
  }
  totalTrabajoFlipperSesion += aportada;

  // Registrar en telemetría gráfica
  graficaRapidez.registrar(estado.tiempo, estado.bola.velocidad, eventos, intervencion);
  const k = energiaCinetica(estado.bola);
  const ug = energiaPotencialGravitatoria(estado.bola, estado.mesa.gravedad, estado.mesa.inclinacion, LARGO_MESA);
  const uel = energiaElastica(estado.lanzador.constanteElastica, estado.lanzador.compresion);
  const em = energiaMecanica(estado.bola, estado.mesa.gravedad, estado.mesa.inclinacion, LARGO_MESA, uel);
  graficaEnergia.registrar(estado.tiempo, k, ug, uel, em, intervencion);
  graficaDisipacion.registrar(estado.tiempo, eventos);

  // Balance de energía: cada julio queda explicado (choques, flipper, usuario/reposición) o es residuo ε
  const tipoPaso =
    intervencion === "drenaje" ? "reposicion" : modo === "partida" && faseAntes === "espera" && intervencion !== "lanzamiento" ? "usuario" : "normal";
  const paso = registrarPaso(balance, {
    energiaAntes: emAntes,
    energiaDespues: em,
    disipada: disipadaPaso,
    aportada,
    tipo: tipoPaso,
    deltaElastica: uel - uelAntes,
  });
  balance = paso.balance;

  // Registrar en buffer CSV
  registrarPuntoCSV(eventos.length, disipadaPaso, aportada, intervencion ?? "", paso.residuoPaso);

  // Renderizar escena
  dibujar(eventos);

  // Al terminar la partida se pausa la simulación
  if (modo === "partida" && juego.fase === "fin" && faseAntes !== "fin") panelControles.pausar();
}

// Bucle de animación (con sub-stepping determinista DT = 1/240 s)
function bucleAnimacion(tiempoActual: number): void {
  requestAnimationFrame(bucleAnimacion);

  if (!ultimoFrame) {
    ultimoFrame = tiempoActual;
    return;
  }

  const deltaRealSegundos = Math.min((tiempoActual - ultimoFrame) / 1000, 0.1);
  ultimoFrame = tiempoActual;

  if (reproduciendo) {
    acumuladorTiempo += deltaRealSegundos * velocidadSimulacion;
    const maxPasosPorFrame = 16;
    let pasosEjecutados = 0;

    while (acumuladorTiempo >= DT && pasosEjecutados < maxPasosPorFrame) {
      ejecutarPaso(DT);
      acumuladorTiempo -= DT;
      pasosEjecutados++;
    }

    actualizarTelemetria();
  }
}

// Exportación CSV
function exportarTelemetriaCSV(): void {
  if (historialCSV.length === 0) return;
const encabezado = "t_s,x_m,y_m,vx_m_s,vy_m_s,K_J,Ug_J,Uel_J,E_J,colisiones,E_disipada_J,E_aportada_flipper_J,intervencion,balance_residuo_J";  const lineas = [encabezado];

  for (const r of historialCSV) {
    lineas.push(
      [
        r.t.toFixed(4),
        r.x.toFixed(6),
        r.y.toFixed(6),
        r.vx.toFixed(6),
        r.vy.toFixed(6),
        r.k.toFixed(6),
        r.ug.toFixed(6),
        r.uel.toFixed(6),
        r.e.toFixed(6),
        r.colisiones,
        r.disipada.toFixed(6),
        r.aportada.toFixed(6),
        r.intervencion,
        r.intervencion,
        r.residuo.toExponential(3),
      ].join(","),

    );
  }

  const blob = new Blob([lineas.join("\n") + "\n"], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = `telemetria_mesa_inclinada_${Date.now()}.csv`;
  enlace.click();
  URL.revokeObjectURL(url);
}

// Evento de cambio de tamaño de ventana
window.addEventListener("resize", () => {
  renderer.redimensionar();
  dibujar();
});

// Inicialización de la pantalla al cargar
registrarPuntoCSV(0, 0);
dibujar();
actualizarTelemetria();
requestAnimationFrame(bucleAnimacion);