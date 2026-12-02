import type { EstadoGlobal, EventoColision, Vec2 } from "../physics/index";
import { ANCHO_MESA, COMPRESION_MAXIMA, LARGO_MESA, PUNTOS_BUMPER, PUNTOS_PLANOS, norma, segmentoFlipper } from "../physics/index";

export interface EfectoImpacto {
  x: number;
  y: number;
  radioMaximo: number;
  radioActual: number;
  opacidad: number;
}

export interface RendererOptions {
  mostrarVectores?: boolean;
  mostrarRastro?: boolean;
  mostrarRejilla?: boolean;
}

/** Información de la partida que solo la interfaz necesita para colorear. */
export interface InfoJuego {
  partida: boolean; // true: dibuja flippers, lanzador y resortes que puntúan
  bonus: boolean;
  tocados: readonly boolean[]; // bumpers tocados desde el último bonus
}

const COLOR = {
  fondoArriba: "#14265a",
  fondoAbajo: "#070a1c",
  rejilla: "rgba(148, 163, 184, 0.07)",
  etiqueta: "rgba(148, 163, 184, 0.4)",
  pared: "#38bdf8",
  resorte: "#f472b6",
  bumper: "#a855f7",
  bumperTocado: "#22d3ee",
  bonus: "#fbbf24",
  flipper: "#f97316",
  flipperActivo: "#fde047",
  vector: "#a3e635",
};

/** Contacto reciente que el modo depuración dibuja y desvanece. */
interface MarcaContacto {
  punto: Vec2;
  normal: Vec2;
  vAntes: Vec2;
  vDespues: Vec2;
  vida: number; // 1 → 0
}

export class MesaRenderer {
  private depuracion = false;
  private marcas: MarcaContacto[] = [];
  private juego: InfoJuego = { partida: false, bonus: false, tocados: [] };
  private destellos: number[] = [];
  private ctx: CanvasRenderingContext2D;
  private escala = 600; // px por metro
  private offsetX = 0;
  private offsetY = 0;
  private rastro: Vec2[] = [];
  private maxPuntosRastro = 60;
  private efectosImpacto: EfectoImpacto[] = [];
  private opciones: RendererOptions = {
    mostrarVectores: true,
    mostrarRastro: true,
    mostrarRejilla: true,
  };

  constructor(private canvas: HTMLCanvasElement) {
    const context = canvas.getContext("2d");
    if (!context) throw new Error("No se pudo obtener el contexto 2D del canvas");
    this.ctx = context;
    this.redimensionar();
  }

  setJuego(info: InfoJuego): void {
    this.juego = info;
  }

  setDepuracion(activa: boolean): void {
    this.depuracion = activa;
    if (!activa) this.marcas = [];
  }

  setOpciones(opcionesParciales: Partial<RendererOptions>): void {
    this.opciones = { ...this.opciones, ...opcionesParciales };
  }

  redimensionar(): void {
    const dpr = window.devicePixelRatio || 1;
    const rect = this.canvas.getBoundingClientRect();

    const anchoCss = rect.width > 0 ? rect.width : 420;
    const altoCss = rect.height > 0 ? rect.height : 640;

    this.canvas.width = Math.round(anchoCss * dpr);
    this.canvas.height = Math.round(altoCss * dpr);

    const margen = 6 * dpr;
    const anchoDisponible = this.canvas.width - margen * 2;
    const altoDisponible = this.canvas.height - margen * 2;

    this.escala = Math.min(anchoDisponible / ANCHO_MESA, altoDisponible / LARGO_MESA);

    this.offsetX = (this.canvas.width - ANCHO_MESA * this.escala) / 2;
    this.offsetY = (this.canvas.height - LARGO_MESA * this.escala) / 2;
  }

  limpiarRastro(): void {
    this.rastro = [];
    this.efectosImpacto = [];
    this.destellos = [];
    this.marcas = [];
  }

  agregarImpacto(posicionMesa: Vec2): void {
    this.efectosImpacto.push({
      x: posicionMesa.x,
      y: posicionMesa.y,
      radioMaximo: 22 * (window.devicePixelRatio || 1),
      radioActual: 4 * (window.devicePixelRatio || 1),
      opacidad: 0.9,
    });
  }

  pantallaAMesa(clientX: number, clientY: number): Vec2 | null {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const canvasX = (clientX - rect.left) * dpr;
    const canvasY = (clientY - rect.top) * dpr;

    const mesaX = (canvasX - this.offsetX) / this.escala;
    const mesaY = (canvasY - this.offsetY) / this.escala;

    if (mesaX < 0 || mesaX > ANCHO_MESA || mesaY < 0 || mesaY > LARGO_MESA) {
      return null;
    }

    return { x: mesaX, y: mesaY };
  }

  render(estado: EstadoGlobal, eventos: readonly EventoColision[] = []): void {
    const ctx = this.ctx;
    const dpr = window.devicePixelRatio || 1;

    for (const e of eventos) {
      this.agregarImpacto(estado.bola.posicion);
      if (e.tipo === "circular") this.destellos[e.indice] = 1;
      if (this.depuracion) {
        this.marcas.push({ punto: e.punto, normal: e.normal, vAntes: e.velocidadAntes, vDespues: e.velocidadDespues, vida: 1 });
      }
    }

    if (this.opciones.mostrarRastro) {
      this.rastro.push({ ...estado.bola.posicion });
      if (this.rastro.length > this.maxPuntosRastro) this.rastro.shift();
    }

    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.save();
    ctx.translate(this.offsetX, this.offsetY);

    this.dibujarSuperficieMesa();
    if (this.opciones.mostrarRejilla) this.dibujarRejillaMetrica(dpr);
    this.dibujarObstaculosPlanos(estado);
    this.dibujarObstaculosCirculares(estado, dpr);

    if (this.juego.partida) {
      this.dibujarLanzador(estado);
      this.dibujarFlippers(estado, dpr);
    }

    if (this.opciones.mostrarRastro && this.rastro.length > 1) this.dibujarRastro();
    this.dibujarEfectosImpacto();
    this.dibujarBola(estado);
    if (this.opciones.mostrarVectores && !this.depuracion) this.dibujarVectorVelocidad(estado);
    if (this.depuracion) this.dibujarDepuracion(estado, dpr);
    this.dibujarMarcoMesa(estado, dpr);

    ctx.restore();
  }

  private dibujarSuperficieMesa(): void {
    const ctx = this.ctx;
    const w = ANCHO_MESA * this.escala;
    const h = LARGO_MESA * this.escala;
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, COLOR.fondoArriba);
    g.addColorStop(1, COLOR.fondoAbajo);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }

  private dibujarRejillaMetrica(dpr: number): void {
    const ctx = this.ctx;
    const paso = 0.1;
    ctx.save();
    ctx.strokeStyle = COLOR.rejilla;
    ctx.lineWidth = 1;
    for (let x = paso; x < ANCHO_MESA; x += paso) {
      ctx.beginPath();
      ctx.moveTo(x * this.escala, 0);
      ctx.lineTo(x * this.escala, LARGO_MESA * this.escala);
      ctx.stroke();
    }
    for (let y = paso; y < LARGO_MESA; y += paso) {
      ctx.beginPath();
      ctx.moveTo(0, y * this.escala);
      ctx.lineTo(ANCHO_MESA * this.escala, y * this.escala);
      ctx.stroke();
    }
    ctx.fillStyle = COLOR.etiqueta;
    ctx.font = `${Math.round(9 * dpr)}px monospace`;
    for (let y = 0.2; y < LARGO_MESA; y += 0.2) {
      ctx.fillText(`${y.toFixed(1)}m`, 4, y * this.escala - 3);
    }
    ctx.restore();
  }

  private dibujarObstaculosPlanos(estado: EstadoGlobal): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.lineCap = "round";
    estado.obstaculosPlanos.forEach((plano, i) => {
      const puntua = this.juego.partida && (PUNTOS_PLANOS[i] ?? 0) > 0;
      const color = puntua ? COLOR.resorte : COLOR.pared;
      ctx.shadowColor = color;
      ctx.shadowBlur = puntua ? 14 : 8;
      ctx.strokeStyle = color;
      ctx.lineWidth = puntua ? 6 : 4;
      ctx.beginPath();
      ctx.moveTo(plano.p1.x * this.escala, plano.p1.y * this.escala);
      ctx.lineTo(plano.p2.x * this.escala, plano.p2.y * this.escala);
      ctx.stroke();
    });
    ctx.restore();
  }

  private dibujarFlippers(estado: EstadoGlobal, dpr: number): void {
    const ctx = this.ctx;
    const e = this.escala;
    ctx.save();
    estado.flippers.forEach((f, i) => {
      const { p1, p2 } = segmentoFlipper(f);
      const activo = Math.abs(f.angulo - f.anguloReposo) > 1e-6;
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const l = Math.hypot(dx, dy);
      const nx = -dy / l;
      const ny = dx / l;
      const r1 = 0.011 * e;
      const r2 = 0.0055 * e;
      const color = activo ? COLOR.flipperActivo : COLOR.flipper;

      ctx.shadowColor = color;
      ctx.shadowBlur = activo ? 22 : 8;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(p1.x * e + nx * r1, p1.y * e + ny * r1);
      ctx.lineTo(p2.x * e + nx * r2, p2.y * e + ny * r2);
      ctx.arc(p2.x * e, p2.y * e, r2, Math.atan2(ny, nx), Math.atan2(ny, nx) + Math.PI, true);
      ctx.lineTo(p1.x * e - nx * r1, p1.y * e - ny * r1);
      ctx.arc(p1.x * e, p1.y * e, r1, Math.atan2(ny, nx) + Math.PI, Math.atan2(ny, nx), true);
      ctx.fill();

      ctx.shadowBlur = 0;
      ctx.fillStyle = "#0b1030";
      ctx.beginPath();
      ctx.arc(p1.x * e, p1.y * e, r1 * 0.35, 0, Math.PI * 2);
      ctx.fill();

      // Tecla que acciona este flipper
      const kx = p1.x * e + (i === 0 ? -0.025 : 0.025) * e;
      const ky = (p1.y + 0.062) * e;
      const w = 20 * dpr;
      const h = 17 * dpr;
      ctx.fillStyle = activo ? COLOR.flipperActivo : "rgba(15, 23, 42, 0.9)";
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.2 * dpr;
      ctx.beginPath();
      ctx.roundRect(kx - w / 2, ky - h / 2, w, h, 4 * dpr);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = activo ? "#0b1030" : color;
      ctx.font = `bold ${Math.round(12 * dpr)}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(i === 0 ? "←" : "→", kx, ky + 0.5 * dpr);
    });
    ctx.restore();
  }

  /** Resorte del lanzador bajo el carril; el recorrido dibujado es proporcional a la compresión (solo visual). */
  private dibujarLanzador(estado: EstadoGlobal): void {
    const ctx = this.ctx;
    const x = 0.525 * this.escala;
    const yPiso = 1.0 * this.escala;
    const yBase = LARGO_MESA * this.escala;
    const frac = Math.min(1, estado.lanzador.compresion / COMPRESION_MAXIMA);
    const yCabeza = yPiso + frac * (yBase - yPiso) * 0.9;
    ctx.save();
    ctx.strokeStyle = "#94a3b8";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x, yBase);
    const tramos = 6;
    for (let i = 1; i <= tramos; i++) {
      ctx.lineTo(x + (i % 2 === 0 ? -6 : 6), yBase + ((yCabeza - yBase) * i) / tramos);
    }
    ctx.stroke();
    ctx.shadowColor = "#ef4444";
    ctx.shadowBlur = 8 + 14 * frac;
    ctx.fillStyle = "#ef4444";
    ctx.beginPath();
    ctx.roundRect(x - 11, yCabeza - 4, 22, 6, 3);
    ctx.fill();
    ctx.restore();
  }

  private dibujarObstaculosCirculares(estado: EstadoGlobal, dpr: number): void {
    const ctx = this.ctx;
    ctx.save();
    estado.obstaculosCirculares.forEach((o, i) => {
      const cx = o.centro.x * this.escala;
      const cy = o.centro.y * this.escala;
      const r = o.radio * this.escala;
      const destello = this.destellos[i] ?? 0;
      const base = this.juego.bonus ? COLOR.bonus : this.juego.tocados[i] ? COLOR.bumperTocado : COLOR.bumper;

      ctx.shadowColor = base;
      ctx.shadowBlur = 10 + 26 * destello;
      ctx.fillStyle = base;
      ctx.beginPath();
      ctx.arc(cx, cy, r * (1 + 0.08 * destello), 0, Math.PI * 2);
      ctx.fill();

      ctx.shadowBlur = 0;
      ctx.fillStyle = destello > 0.2 ? "#f5f3ff" : "#0b1030";
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.68, 0, Math.PI * 2);
      ctx.fill();

      if (this.juego.partida) {
        ctx.fillStyle = destello > 0.2 ? "#0b1030" : base;
        ctx.font = `bold ${Math.round(r * 0.55)}px system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(`${PUNTOS_BUMPER}`, cx, cy + dpr * 0.5);
      }
      this.destellos[i] = Math.max(0, destello - 0.07);
    });
    ctx.restore();
  }

  private dibujarRastro(): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.lineCap = "round";
    const n = this.rastro.length;
    for (let i = 1; i < n; i++) {
      ctx.strokeStyle = `rgba(125, 211, 252, ${(i / n) * 0.55})`;
      ctx.lineWidth = 1 + (i / n) * 2.5;
      ctx.beginPath();
      ctx.moveTo(this.rastro[i - 1].x * this.escala, this.rastro[i - 1].y * this.escala);
      ctx.lineTo(this.rastro[i].x * this.escala, this.rastro[i].y * this.escala);
      ctx.stroke();
    }
    ctx.restore();
  }

  private dibujarEfectosImpacto(): void {
    const ctx = this.ctx;
    ctx.save();
    for (let i = this.efectosImpacto.length - 1; i >= 0; i--) {
      const ef = this.efectosImpacto[i];
      ctx.strokeStyle = `rgba(251, 191, 36, ${ef.opacidad})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ef.x * this.escala, ef.y * this.escala, ef.radioActual, 0, Math.PI * 2);
      ctx.stroke();

      ef.radioActual += 1.6;
      ef.opacidad -= 0.07;
      if (ef.opacidad <= 0 || ef.radioActual >= ef.radioMaximo) this.efectosImpacto.splice(i, 1);
    }
    ctx.restore();
  }

  private dibujarBola(estado: EstadoGlobal): void {
    const ctx = this.ctx;
    const bx = estado.bola.posicion.x * this.escala;
    const by = estado.bola.posicion.y * this.escala;
    const r = Math.max(5, estado.bola.radio * this.escala);

    ctx.save();
    const g = ctx.createRadialGradient(bx - r * 0.35, by - r * 0.35, r * 0.1, bx, by, r);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.45, "#cbd5e1");
    g.addColorStop(1, "#475569");
    ctx.shadowColor = "#7dd3fc";
    ctx.shadowBlur = 10;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(bx, by, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private dibujarVectorVelocidad(estado: EstadoGlobal): void {
    const ctx = this.ctx;
    const v = estado.bola.velocidad;
    if (norma(v) < 0.02) return;

    const bx = estado.bola.posicion.x * this.escala;
    const by = estado.bola.posicion.y * this.escala;
    const vxPx = v.x * 25;
    const vyPx = v.y * 25;

    ctx.save();
    ctx.strokeStyle = COLOR.vector;
    ctx.fillStyle = COLOR.vector;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(bx + vxPx, by + vyPx);
    ctx.stroke();

    if (Math.hypot(vxPx, vyPx) > 6) {
      const a = Math.atan2(vyPx, vxPx);
      const t = 6;
      ctx.beginPath();
      ctx.moveTo(bx + vxPx, by + vyPx);
      ctx.lineTo(bx + vxPx - t * Math.cos(a - Math.PI / 6), by + vyPx - t * Math.sin(a - Math.PI / 6));
      ctx.lineTo(bx + vxPx - t * Math.cos(a + Math.PI / 6), by + vyPx - t * Math.sin(a + Math.PI / 6));
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  private flecha(x1: number, y1: number, x2: number, y2: number, color: string, ancho: number): void {
    const ctx = this.ctx;
    const largo = Math.hypot(x2 - x1, y2 - y1);
    if (largo < 1) return;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = ancho;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    if (largo > 7) {
      const a = Math.atan2(y2 - y1, x2 - x1);
      const t = 7;
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - t * Math.cos(a - Math.PI / 6), y2 - t * Math.sin(a - Math.PI / 6));
      ctx.lineTo(x2 - t * Math.cos(a + Math.PI / 6), y2 - t * Math.sin(a + Math.PI / 6));
      ctx.closePath();
      ctx.fill();
    }
  }

  private etiqueta(texto: string, x: number, y: number, color: string, dpr: number): void {
    const ctx = this.ctx;
    ctx.font = `600 ${Math.round(10 * dpr)}px monospace`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    // La etiqueta se desplaza para no salirse de la mesa
    const ancho = ctx.measureText(texto).width;
    const px = Math.max(3, Math.min(ANCHO_MESA * this.escala - ancho - 3, x));
    const py = Math.max(8, Math.min(LARGO_MESA * this.escala - 8, y));
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(2, 4, 12, 0.85)";
    ctx.strokeText(texto, px, py);
    ctx.fillStyle = color;
    ctx.fillText(texto, px, py);
  }

  /**
   * Modo depuración: evidencia de que la física es real y no un guion.
   * - Velocidad de la bola (verde lima) y aceleración a = g·sen θ (violeta), con su valor.
   * - Velocidad de la punta de cada flipper en movimiento (vc = ω·L, naranja).
   * - En cada colisión: normal de contacto n (amarillo), velocidad de entrada v⁻ (rojo) y de salida v⁺ (cian),
   *   que se desvanecen en ~1.5 s.
   */
  private dibujarDepuracion(estado: EstadoGlobal, dpr: number): void {
    const ctx = this.ctx;
    const e = this.escala;
    ctx.save();

    // Marcas de contacto
    for (let i = this.marcas.length - 1; i >= 0; i--) {
      const m = this.marcas[i];
      ctx.globalAlpha = Math.max(0, m.vida);
      const px = m.punto.x * e;
      const py = m.punto.y * e;
      // superficie (perpendicular a la normal)
      ctx.strokeStyle = "rgba(226, 232, 240, 0.7)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(px - m.normal.y * 0.03 * e, py + m.normal.x * 0.03 * e);
      ctx.lineTo(px + m.normal.y * 0.03 * e, py - m.normal.x * 0.03 * e);
      ctx.stroke();
      // normal n
      this.flecha(px, py, px + m.normal.x * 0.05 * e, py + m.normal.y * 0.05 * e, "#fde047", 2.2);
      this.etiqueta("n", px + m.normal.x * 0.058 * e, py + m.normal.y * 0.058 * e, "#fde047", dpr);
      // v⁻ llega al punto; v⁺ sale del punto
      const k = 20;
      this.flecha(px - m.vAntes.x * k, py - m.vAntes.y * k, px, py, "#f87171", 2);
      this.flecha(px, py, px + m.vDespues.x * k, py + m.vDespues.y * k, "#22d3ee", 2);
      this.etiqueta(`v⁻ ${norma(m.vAntes).toFixed(2)}`, px - m.vAntes.x * k, py - m.vAntes.y * k - 8, "#f87171", dpr);
      this.etiqueta(`v⁺ ${norma(m.vDespues).toFixed(2)}`, px + m.vDespues.x * k + 4, py + m.vDespues.y * k, "#22d3ee", dpr);
      m.vida -= 0.012;
      if (m.vida <= 0) this.marcas.splice(i, 1);
    }
    ctx.globalAlpha = 1;

    // Velocidad y aceleración de la bola
    const b = estado.bola;
    const bx = b.posicion.x * e;
    const by = b.posicion.y * e;
    const rap = norma(b.velocidad);
    if (rap > 0.02) {
      this.flecha(bx, by, bx + b.velocidad.x * 25, by + b.velocidad.y * 25, "#a3e635", 2);
      this.etiqueta(`v = ${rap.toFixed(2)} m/s`, bx + b.velocidad.x * 25 + 6, by + b.velocidad.y * 25, "#a3e635", dpr);
    }
    const a = estado.mesa.gravedad * Math.sin(estado.mesa.inclinacion);
    this.flecha(bx, by, bx, by + a * 45, "#c084fc", 2);
    this.etiqueta(`a = ${a.toFixed(2)} m/s²`, bx + 8, by + a * 45 + 8, "#c084fc", dpr);

    // Velocidad de la punta de los flippers en movimiento
    for (const f of estado.flippers) {
      if (f.velocidadAngular === 0) continue;
      const { p2 } = segmentoFlipper(f);
      const vx = -Math.sin(f.angulo) * f.velocidadAngular * f.longitud;
      const vy = Math.cos(f.angulo) * f.velocidadAngular * f.longitud;
      this.flecha(p2.x * e, p2.y * e, p2.x * e + vx * 14, p2.y * e + vy * 14, "#fb923c", 2);
      this.etiqueta(`${Math.abs(f.velocidadAngular).toFixed(0)} rad/s`, p2.x * e + vx * 14 + 5, p2.y * e + vy * 14, "#fb923c", dpr);
    }
    ctx.restore();
  }

  private dibujarMarcoMesa(estado: EstadoGlobal, dpr: number): void {
    const ctx = this.ctx;
    const w = ANCHO_MESA * this.escala;
    const h = LARGO_MESA * this.escala;

    ctx.save();
    ctx.strokeStyle = this.juego.bonus ? `rgba(251, 191, 36, ${0.6 + 0.4 * Math.sin(performance.now() / 150)})` : "#1e3a8a";
    ctx.lineWidth = (this.juego.bonus ? 4 : 2) * dpr;
    ctx.strokeRect(0, 0, w, h);

    // En los laboratorios no hay HUD: se muestran θ y a sobre la mesa.
    if (!this.juego.partida) {
      const anguloDeg = ((estado.mesa.inclinacion * 180) / Math.PI).toFixed(1);
      const aEfectiva = (estado.mesa.gravedad * Math.sin(estado.mesa.inclinacion)).toFixed(2);
      ctx.fillStyle = "rgba(7, 11, 26, 0.8)";
      ctx.strokeStyle = "rgba(34, 211, 238, 0.5)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(8, 8, 126 * dpr * 0.8, 36 * dpr * 0.8, 4);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      ctx.fillStyle = "#e6ecff";
      ctx.font = `600 ${Math.round(11 * dpr)}px system-ui, sans-serif`;
      ctx.fillText(`θ = ${anguloDeg}°`, 14, 8 + 14 * dpr);
      ctx.fillStyle = "#4ade80";
      ctx.font = `${Math.round(10 * dpr)}px monospace`;
      ctx.fillText(`a = ${aEfectiva} m/s²`, 14, 8 + 26 * dpr);
    }
    ctx.restore();
  }
}