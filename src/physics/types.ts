/** Vector 2D. Posiciones en m, velocidades en m/s, aceleraciones en m/s². */
export interface Vec2 {
  readonly x: number;
  readonly y: number;
}

export interface Bola {
  posicion: Vec2; // m
  velocidad: Vec2; // m/s
  radio: number; // m
  masa: number; // kg
}

export interface ObstaculoCircular {
  centro: Vec2; // m
  radio: number; // m
  restitucion: number; // adimensional, 0 a 1
}

export interface ObstaculoPlano {
  p1: Vec2; // m
  p2: Vec2; // m
  restitucion: number; // adimensional, 0 a 1
}

export interface Flipper {
  pivote: Vec2; // m
  longitud: number; // m
  angulo: number; // rad
  velocidadAngular: number; // rad/s
  anguloReposo: number; // rad
  anguloActivo: number; // rad
  restitucion: number; // adimensional, 0 a 1
}

export interface Lanzador {
  constanteElastica: number; // N/m
  compresion: number; // m
  direccion: Vec2; // vector unitario
  compresionMaxima: number; // m
}

export interface ParametrosMesa {
  inclinacion: number; // rad
  gravedad: number; // m/s²
}

export interface EstadoGlobal {
  bola: Bola;
  obstaculosCirculares: ObstaculoCircular[];
  obstaculosPlanos: ObstaculoPlano[];
  flippers: Flipper[];
  lanzador: Lanzador;
  mesa: ParametrosMesa;
  marcador: number;
  vidas: number;
  tiempo: number; // s
}

/** Entradas del usuario para un paso de simulación. */
export interface EntradasUsuario {
  flipperIzquierdo: boolean; // true = control presionado
  flipperDerecho: boolean; // true = control presionado
  compresionLanzador: number; // m, entre 0 y compresionMaxima
}

/** Evento de colisión producido durante un paso. */
export interface EventoColision {
  instante: number; // s, tiempo simulado en que ocurre el impacto
  tipo: "circular" | "plano" | "flipper";
  indice: number; // posición del obstáculo en su lista
  punto: Vec2; // m, punto de contacto sobre la superficie
  normal: Vec2; // normal unitaria de contacto, de la superficie hacia la bola
  velocidadAntes: Vec2; // m/s, justo antes del impacto
  velocidadDespues: Vec2; // m/s, justo después del impacto
  rapidezAntes: number; // m/s, |v| justo antes del impacto
  rapidezDespues: number; // m/s, |v| justo después del impacto
  energiaDisipada: number; // J, ½·m·(1 − e²)·vn² con vn medida respecto de la superficie (siempre >= 0)
  trabajoFlipper: number; // J, energía que la superficie móvil entrega a la bola (0 en obstáculos fijos)
  
}

/** Resultado de avanzar la simulación un paso. */
export interface ResultadoPaso {
  estado: EstadoGlobal;
  eventos: EventoColision[];
  /**
   * J, variación de energía mecánica (K + Ug) de la bola en el paso que no proviene de un impacto:
   * trabajo del flipper mientras la empuja o la lleva en contacto sostenido (positivo = la bola gana energía).
   * Balance del paso: E_antes − E_después = Σ energiaDisipada − Σ trabajoFlipper − trabajoContactoFlipper.
   */
  trabajoContactoFlipper: number;
}