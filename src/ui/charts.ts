import {
  Chart,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  ScatterController,
  Title,
  Tooltip,
} from "chart.js";
import { norma } from "../physics/index";
import type { EventoColision, Vec2 } from "../physics/index";
import { SerieTemporal } from "./series";

Chart.register(ScatterController, LinearScale, PointElement, LineElement, Legend, Tooltip, Title);

export const VENTANA_S = 10;
const PASO_MUESTREO_S = 1 / 60;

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
          backgroundColor: "#4ade80",
          borderWidth: 2,
          pointRadius: 0,
          tension: 0,
        },
        {
          label: "Colisión",
          data: choques.datos,
          showLine: false,
          borderColor: "#f87171",
          backgroundColor: "#f87171",
          pointRadius: 5,
          pointStyle: "circle",
        },
        {
          label: "Lanzamiento / reposición de bola",
          data: intervenciones.datos,
          showLine: false,
          borderColor: "#f472b6",
          backgroundColor: "#f472b6",
          pointRadius: 6,
          pointStyle: "triangle",
        },
      ],
    },
    options: {
      animation: false,
      responsive: true,
      maintainAspectRatio: false,
      parsing: false,
      plugins: {
        title: {
          display: true,
          text: "G2 · Rapidez de la bola vs tiempo",
          color: "#e6ecff",
          font: { size: 13, weight: "bold", family: "Inter, sans-serif" },
        },
        legend: {
          position: "bottom",
          labels: { color: "#b6c3e6", font: { family: "Inter, sans-serif", size: 11 } },
        },
        tooltip: {
          callbacks: {
            label: (c) =>
              `${c.dataset.label}: ${c.parsed.y?.toFixed(3)} m/s en t = ${c.parsed.x?.toFixed(3)} s`,
          },
        },
      },
      scales: {
        x: {
          type: "linear",
          min: 0,
          max: VENTANA_S,
          title: { display: true, text: "Tiempo (s)", color: "#9fb0d8", font: { size: 11 } },
          grid: { color: "rgba(148, 163, 184, 0.14)" },
          ticks: { color: "#9fb0d8", font: { size: 10 } },
        },
        y: {
          type: "linear",
          beginAtZero: true,
          title: { display: true, text: "Rapidez (m/s)", color: "#9fb0d8", font: { size: 11 } },
          grid: { color: "rgba(148, 163, 184, 0.14)" },
          ticks: { color: "#9fb0d8", font: { size: 10 } },
        },
      },
    },
  });

  return {
    registrar(tiempo, velocidad, colisiones = [], intervencion = null) {
      const rapidez = norma(velocidad);
      // Cada colisión se dibuja en su instante exacto: la curva salta de |v| antes a |v| después del impacto.
      for (const c of colisiones) {
        curva.agregar(c.instante, c.rapidezAntes, true);
        curva.agregar(c.instante, c.rapidezDespues, true);
        choques.agregar(c.instante, c.rapidezDespues, true);
      }
      if (intervencion) {
        curva.agregar(tiempo, Number.NaN, true); // corta la línea: la reposición no es una trayectoria
        intervenciones.agregar(tiempo, rapidez, true);
      }
      curva.agregar(tiempo, rapidez, !!intervencion || colisiones.length > 0);
      choques.recortar(tiempo);
      intervenciones.recortar(tiempo);

      const x = grafica.options.scales!.x!;
      x.min = Math.max(0, tiempo - VENTANA_S);
      x.max = Math.max(VENTANA_S, tiempo);
      grafica.update("none");
    },
    reiniciar() {
      curva.limpiar();
      choques.limpiar();
      intervenciones.limpiar();
      const x = grafica.options.scales!.x!;
      x.min = 0;
      x.max = VENTANA_S;
      grafica.update("none");
    },
    destruir() {
      grafica.destroy();
    },
  };
}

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

  const grafica = new Chart(canvas, {
    type: "scatter",
    data: {
      datasets: [
        {
          label: "Cinética (K)",
          data: serieK.datos,
          showLine: true,
          borderColor: "#60a5fa",
          backgroundColor: "#60a5fa",
          borderWidth: 2,
          pointRadius: 0,
          tension: 0,
        },
        {
          label: "Potencial Grav. (Ug)",
          data: serieUg.datos,
          showLine: true,
          borderColor: "#fbbf24",
          backgroundColor: "#fbbf24",
          borderWidth: 2,
          pointRadius: 0,
          tension: 0,
        },
        {
          label: "Elástica del lanzador (Uel)",
          data: serieUel.datos,
          showLine: true,
          borderColor: "#c084fc",
          backgroundColor: "#c084fc",
          borderWidth: 2,
          pointRadius: 0,
          tension: 0,
        },
        {
          label: "Energía total (E)",
          data: serieEm.datos,
          showLine: true,
          borderColor: "#4ade80",
          backgroundColor: "#4ade80",
          borderWidth: 2,
          pointRadius: 0,
          tension: 0,
        },
        {
          label: "Lanzamiento / reposición de bola",
          data: marcas.datos,
          showLine: false,
          borderColor: "#f472b6",
          backgroundColor: "#f472b6",
          pointRadius: 6,
          pointStyle: "triangle",
        },
      ],
    },
    options: {
      animation: false,
      responsive: true,
      maintainAspectRatio: false,
      parsing: false,
      plugins: {
        title: {
          display: true,
          text: "G1 · Energías vs tiempo",
          color: "#e6ecff",
          font: { size: 13, weight: "bold", family: "Inter, sans-serif" },
        },
        legend: {
          position: "bottom",
          labels: { color: "#b6c3e6", font: { family: "Inter, sans-serif", size: 11 } },
        },
        tooltip: {
          callbacks: {
            label: (c) =>
              `${c.dataset.label}: ${c.parsed.y?.toFixed(4)} J en t = ${c.parsed.x?.toFixed(3)} s`,
          },
        },
      },
      scales: {
        x: {
          type: "linear",
          min: 0,
          max: VENTANA_S,
          title: { display: true, text: "Tiempo (s)", color: "#9fb0d8", font: { size: 11 } },
          grid: { color: "rgba(148, 163, 184, 0.14)" },
          ticks: { color: "#9fb0d8", font: { size: 10 } },
        },
        y: {
          type: "linear",
          beginAtZero: true,
          title: { display: true, text: "Energía (J)", color: "#9fb0d8", font: { size: 11 } },
          grid: { color: "rgba(148, 163, 184, 0.14)" },
          ticks: { color: "#9fb0d8", font: { size: 10 } },
        },
      },
    },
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

      const x = grafica.options.scales!.x!;
      x.min = Math.max(0, tiempo - VENTANA_S);
      x.max = Math.max(VENTANA_S, tiempo);
      grafica.update("none");
    },
    reiniciar() {
      serieK.limpiar();
      serieUg.limpiar();
      serieUel.limpiar();
      serieEm.limpiar();
      marcas.limpiar();
      const x = grafica.options.scales!.x!;
      x.min = 0;
      x.max = VENTANA_S;
      grafica.update("none");
    },
    destruir() {
      grafica.destroy();
    },
  };
}