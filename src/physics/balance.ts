/**
 * Balance de energía auditable.
 *
 *   E(t) = E₀ − Σ disipada + Σ flipper + Σ intervenciones + ε
 *
 * Σ disipada: energía que se pierde en los choques (½·m·(1 − e²)·vn², siempre ≥ 0).
 * Σ flipper: trabajo que el flipper entrega a la bola (impactos y contacto sostenido).
 * Σ intervenciones: lo que entra desde fuera del modelo (trabajo del usuario al comprimir el resorte
 *   y reposición de la bola tras un drenaje o un clic en un laboratorio).
 * ε: residuo numérico del integrador; si el modelo es consistente debe ser ≈ 0.
 * Todas las magnitudes en J.
 */
export interface BalanceEnergia {
  inicial: number;
  disipada: number;
  flipper: number;
  intervenciones: number;
  residuo: number; // Σ ε con signo
  residuoMaximo: number; // máx |ε| en un solo paso
}

export type TipoPasoEnergia = "normal" | "usuario" | "reposicion";

export interface PasoEnergia {
  energiaAntes: number; // J, K + Ug + Uel antes del paso
  energiaDespues: number; // J, después del paso
  disipada: number; // J, Σ energiaDisipada de los eventos del paso
  aportada: number; // J, Σ trabajoFlipper de los eventos + trabajoContactoFlipper
  /** "usuario": el usuario comprime el resorte; "reposicion": la bola se repuso (drenaje). */
  tipo: TipoPasoEnergia;
  deltaElastica?: number; // J, variación de Uel en el paso (solo para tipo "usuario")
}

export function crearBalance(energiaInicial: number): BalanceEnergia {
  return { inicial: energiaInicial, disipada: 0, flipper: 0, intervenciones: 0, residuo: 0, residuoMaximo: 0 };
}

/** Energía que el modelo predice a partir de las contribuciones conocidas. */
export function energiaTeorica(b: BalanceEnergia): number {
  return b.inicial - b.disipada + b.flipper + b.intervenciones;
}

/** Registra un paso de simulación y devuelve el balance actualizado y el residuo ε del paso. */
export function registrarPaso(b: BalanceEnergia, p: PasoEnergia): { balance: BalanceEnergia; residuoPaso: number } {
  const dE = p.energiaDespues - p.energiaAntes;
  const conocido = -p.disipada + p.aportada;
  let intervencion = 0;
  let residuoPaso = dE - conocido;
  if (p.tipo === "reposicion") {
    intervencion = residuoPaso; // todo lo que no explican los choques es el salto de la reposición
    residuoPaso = 0;
  } else if (p.tipo === "usuario") {
    intervencion = p.deltaElastica ?? 0;
    residuoPaso -= intervencion;
  }
  return {
    residuoPaso,
    balance: {
      ...b,
      disipada: b.disipada + p.disipada,
      flipper: b.flipper + p.aportada,
      intervenciones: b.intervenciones + intervencion,
      residuo: b.residuo + residuoPaso,
      residuoMaximo: Math.max(b.residuoMaximo, Math.abs(residuoPaso)),
    },
  };
}

/** Reposición manual de la bola (clic en un laboratorio): el salto de energía es una intervención. */
export function registrarReposicion(b: BalanceEnergia, energiaAntes: number, energiaDespues: number): BalanceEnergia {
  return { ...b, intervenciones: b.intervenciones + (energiaDespues - energiaAntes) };
}