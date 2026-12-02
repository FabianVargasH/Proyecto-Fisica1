import {
  BarController,
  BarElement,
  Chart,
  Filler,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  ScatterController,
  SubTitle,
  Title,
  Tooltip,
} from "chart.js";
import type { ChartOptions } from "chart.js";
import { norma } from "../physics/index";
import type { EventoColision, Vec2 } from "../physics/index";
import { SerieTemporal } from "./series";

Chart.register(ScatterController, BarController, BarElement, LinearScale, PointElement, LineElement, Filler, Legend, Tooltip, Title, SubTitle);

export const VENTANA_S = 10;
const PASO_MUESTREO_S = 1 / 60;

const TEXTO = "#e6ecff";
const TEXTO_SUAVE = "#b6c3e6";
const EJE = "#9fb0d8";
const REJILLA = "rgba(148, 163, 184, 0.16)";
const FUENTE = "system-ui, -apple-system, 'Segoe UI', sans-serif";

/** Opciones comunes: título claro, subtítulo que explica cómo leer la gráfica, ejes con unidades y leyenda compacta. */
function opcionesBase(titulo: string, subtitulo: string, tituloY: string, formatoTooltip: (etiqueta: string, x: number, y: number) => string): ChartOptions<"scatter"> {
  return {
    animation: false,
    responsive: true,
    maintainAspectRatio: false,
    parsing: false,
    interaction: { mode: "nearest", intersect: true },
    layout: { padding: { top: 2, right: 6 } },
    plugins: {
      title: { display: true, text: titulo, color: TEXTO, font: { size: 15, weight: "bold", family: FUENTE }, padding: { top: 2, bottom: 0 } },
      subtitle: { display: true, text: subtitulo, color: TEXTO_SUAVE, font: { size: 11, family: FUENTE }, padding: { bottom: 8 } },
      legend: {
        position: "bottom",
        labels: { color: TEXTO_SUAVE, usePointStyle: true, boxWidth: 8, boxHeight: 8, padding: 12, font: { size: 11, family: FUENTE } },
      },
      tooltip: {
        callbacks: { label: (c) => formatoTooltip(c.dataset.label ?? "", c.parsed.x ?? 0, c.parsed.y ?? 0) },
      },
    },
    scales: {
      x: {
        type: "linear",
        min: 0,
        max: VENTANA_S,
        title: { display: true, text: "Tiempo (s)", color: EJE, font: { size: 11, family: FUENTE } },
        grid: { color: REJILLA },
        ticks: { color: EJE, font: { size: 11 }, maxTicksLimit: 6 },
      },
      y: {
        type: "linear",
        beginAtZero: true,
        title: { display: true, text: tituloY, color: EJE, font: { size: 11, family: FUENTE } },
        grid: { color: REJILLA },
        ticks: { color: EJE, font: { size: 11 }, maxTicksLimit: 6 },
      },
    },
  };
}

interface GraficaConVentana {
  options: unknown;
  update(modo: "none"): void;
}

function ejeX(grafica: GraficaConVentana): { min: number; max: number } {
  return (grafica.options as { scales: { x: { min: number; max: number } } }).scales.x;
}

function desplazarVentana(grafica: GraficaConVentana, tiempo: number): void {
  const x = ejeX(grafica);
  x.min = Math.max(0, tiempo - VENTANA_S);
  x.max = Math.max(VENTANA_S, tiempo);
  grafica.update("none");
}

function reiniciarVentana(grafica: GraficaConVentana): void {
  const x = ejeX(grafica);
  x.min = 0;
  x.max = VENTANA_S;
  grafica.update("none");
}

// ---------------------------------------------------------------- G2: rapidez

export interface GraficaRapidez {
  registrar(tiempo: number, velocidad: Vec2, colisiones?: readonly EventoColision[], intervencion?: string | null): void;
  reiniciar(): void;
  destruir(): void;
}

export function crearGraficaRapidez(canvas: HTMLCanvasElement): GraficaRapidez {
  const curva = new SerieTemporal(VENTANA_S, PASO_MUESTREO_S);
  const choques = new SerieTemporal(VENTANA_S, 0);
  const intervenciones = new SerieTemporal(VENTANA_S, 0);

  const grafica = new Chart(canvas, {
    type: "scatter",
    data: {
      datasets: [
        {
          label: "Rapidez de la bola",
          data: curva.datos,
          showLine: true,
          borderColor: "#4ade80",
          backgroundColor: "rgba(74, 222, 128, 0.13)",
          fill: "origin",
          borderWidth: 2.5,
          pointRadius: 0,
          tension: 0,
        },
        {
          label: "Choque (pico de rapidez)",
          data: choques.datos,
          showLine: false,
          borderColor: "#ffffff",
          backgroundColor: "#f87171",
          borderWidth: 1.5,
          pointRadius: 6,
          pointHoverRadius: 8,
          pointStyle: "circle",
        },
        {
          label: "Bola lanzada o repuesta",
          data: intervenciones.datos,
          showLine: false,
          borderColor: "#ffffff",
          backgroundColor: "#f472b6",
          borderWidth: 1.5,
          pointRadius: 7,
          pointStyle: "triangle",
        },
      ],
    },
    options: opcionesBase(
      "Rapidez de la bola",
      "Cada punto rojo es un choque: la rapidez llega a su pico y cae justo después",
      "Rapidez (m/s)",
      (e, x, y) => `${e}: ${y.toFixed(2)} m/s (t = ${x.toFixed(2)} s)`,
    ),
  });

  return {
    registrar(tiempo, velocidad, colisiones = [], intervencion = null) {
      const rapidez = norma(velocidad);
      // La curva sube hasta el pico (rapidez antes del impacto) y cae a la rapidez de salida.
      // El choque se marca en el pico: el valor más alto entre la rapidez de entrada y la de salida.
      for (const c of colisiones) {
        curva.agregar(c.instante, c.rapidezAntes, true);
        curva.agregar(c.instante, c.rapidezDespues, true);
        choques.agregar(c.instante, Math.max(c.rapidezAntes, c.rapidezDespues), true);
      }
      if (intervencion) {
        curva.agregar(tiempo, Number.NaN, true); // corta la línea: la reposición no es una trayectoria
        intervenciones.agregar(tiempo, rapidez, true);
      }
      curva.agregar(tiempo, rapidez, !!intervencion || colisiones.length > 0);
      choques.recortar(tiempo);
      intervenciones.recortar(tiempo);
      desplazarVentana(grafica, tiempo);
    },
    reiniciar() {
      curva.limpiar();
      choques.limpiar();
      intervenciones.limpiar();
      reiniciarVentana(grafica);
    },
    destruir() {
      grafica.destroy();
    },
  };
}

// ---------------------------------------------------------------- G1: energías

export interface GraficaEnergia {
  registrar(tiempo: number, k: number, ug: number, uel: number, em: number, intervencion?: string | null): void;
  reiniciar(): void;
  destruir(): void;
}

export function crearGraficaEnergia(canvas: HTMLCanvasElement): GraficaEnergia {
  const serieK = new SerieTemporal(VENTANA_S, PASO_MUESTREO_S);
  const serieUg = new SerieTemporal(VENTANA_S, PASO_MUESTREO_S);
  const serieUel = new SerieTemporal(VENTANA_S, PASO_MUESTREO_S);
  const serieEm = new SerieTemporal(VENTANA_S, PASO_MUESTREO_S);
  const marcas = new SerieTemporal(VENTANA_S, 0);

  const linea = (label: string, data: SerieTemporal, color: string, ancho: number) => ({
    label,
    data: data.datos,
    showLine: true,
    borderColor: color,
    backgroundColor: color,
    borderWidth: ancho,
    pointRadius: 0,
    tension: 0,
  });

  const grafica = new Chart(canvas, {
    type: "scatter",
    data: {
      datasets: [
        linea("Movimiento (cinética)", serieK, "#60a5fa", 2),
        linea("Altura (potencial)", serieUg, "#fbbf24", 2),
        linea("Resorte del lanzador", serieUel, "#c084fc", 2),
        linea("Energía total", serieEm, "#4ade80", 3.5),
        {
          label: "Bola lanzada o repuesta",
          data: marcas.datos,
          showLine: false,
          borderColor: "#ffffff",
          backgroundColor: "#f472b6",
          borderWidth: 1.5,
          pointRadius: 7,
          pointStyle: "triangle",
        },
      ],
    },
    options: opcionesBase(
      "Energía de la bola",
      "La energía total baja un escalón en cada choque y sube cuando el flipper o el resorte la empujan",
      "Energía (J)",
      (e, x, y) => `${e}: ${y.toFixed(4)} J (t = ${x.toFixed(2)} s)`,
    ),
  });

  return {
    registrar(tiempo, k, ug, uel, em, intervencion = null) {
      if (intervencion) {
        // Corta las líneas y marca el instante: el salto de energía es una intervención, no un error del integrador.
        for (const s of [serieK, serieUg, serieUel, serieEm]) s.agregar(tiempo, Number.NaN, true);
        marcas.agregar(tiempo, em, true);
      }
      const f = !!intervencion;
      serieK.agregar(tiempo, k, f);
      serieUg.agregar(tiempo, ug, f);
      serieUel.agregar(tiempo, uel, f);
      serieEm.agregar(tiempo, em, f);
      marcas.recortar(tiempo);
      desplazarVentana(grafica, tiempo);
    },
    reiniciar() {
      serieK.limpiar();
      serieUg.limpiar();
      serieUel.limpiar();
      serieEm.limpiar();
      marcas.limpiar();
      reiniciarVentana(grafica);
    },
    destruir() {
      grafica.destroy();
    },
  };
}

// ---------------------------------------------------------------- G3: energía perdida por choque

export interface GraficaDisipacion {
  registrar(tiempo: number, colisiones: readonly EventoColision[]): void;
  reiniciar(): void;
  destruir(): void;
}

export function crearGraficaDisipacion(canvas: HTMLCanvasElement): GraficaDisipacion {
  const bumpers = new SerieTemporal(VENTANA_S, 0);
  const paredes = new SerieTemporal(VENTANA_S, 0);
  const flippers = new SerieTemporal(VENTANA_S, 0);
  const series = [bumpers, paredes, flippers];

  const barras = (label: string, data: SerieTemporal, color: string) => ({
    label,
    data: data.datos,
    backgroundColor: color,
    borderColor: color,
    barThickness: 7,
  });

  const opciones = opcionesBase(
    "Energía perdida en cada choque",
    "Cada barra es un choque: entre más alta, más energía se pierde en ese golpe",
    "Energía perdida (mJ)",
    (e, x, y) => `${e}: ${y.toFixed(2)} mJ (t = ${x.toFixed(2)} s)`,
  );
  opciones.plugins!.legend!.labels!.usePointStyle = false;
  (opciones.scales!.x as { offset?: boolean }).offset = false;

  const grafica = new Chart(canvas, {
    type: "bar",
    data: {
      datasets: [
        barras("Bumper", bumpers, "#a855f7"),
        barras("Pared o rebotador", paredes, "#38bdf8"),
        barras("Flipper", flippers, "#f97316"),
      ],
    },
    options: opciones as unknown as ChartOptions<"bar">,
  });

  return {
    registrar(tiempo, colisiones) {
      for (const c of colisiones) {
        const destino = c.tipo === "circular" ? bumpers : c.tipo === "flipper" ? flippers : paredes;
        destino.agregar(c.instante, c.energiaDisipada * 1000, true);
      }
      for (const s of series) s.recortar(tiempo);
      desplazarVentana(grafica, tiempo);
    },
    reiniciar() {
      for (const s of series) s.limpiar();
      reiniciarVentana(grafica);
    },
    destruir() {
      grafica.destroy();
    },
  };
}