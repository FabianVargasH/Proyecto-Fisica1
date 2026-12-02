import { describe, expect, it } from "vitest";
import { DT, E_PLANO, LARGO_MESA } from "../../src/physics/constants";
import { crearBalance, energiaTeorica, registrarPaso, registrarReposicion } from "../../src/physics/balance";
import { energiaMecanica } from "../../src/physics/energy";
import { avanzarJuego, crearPartida } from "../../src/physics/juego";
import type { EstadoJuego } from "../../src/physics/juego";
import { energiaElastica } from "../../src/physics/launcher";
import { avanzarSimulacion } from "../../src/physics/world";
import { crearEstadoJuego } from "../../src/physics/mesa";
import { norma } from "../../src/physics/vec2";
import type { EntradasUsuario, EstadoGlobal } from "../../src/physics/types";

const energia = (e: EstadoGlobal): number =>
  energiaMecanica(e.bola, e.mesa.gravedad, e.mesa.inclinacion, LARGO_MESA, energiaElastica(e.lanzador.constanteElastica, e.lanzador.compresion));

describe("registro del balance de energía", () => {
  it("un paso explicado por los choques deja residuo cero", () => {
    const { balance, residuoPaso } = registrarPaso(crearBalance(1), { energiaAntes: 1, energiaDespues: 0.9, disipada: 0.1, aportada: 0, tipo: "normal" });
    expect(residuoPaso).toBeCloseTo(0, 12);
    expect(balance.disipada).toBeCloseTo(0.1, 12);
    expect(energiaTeorica(balance)).toBeCloseTo(0.9, 12);
  });

  it("lo que no explican los choques queda como residuo numérico", () => {
    const { balance, residuoPaso } = registrarPaso(crearBalance(1), { energiaAntes: 1, energiaDespues: 0.8999, disipada: 0.1, aportada: 0, tipo: "normal" });
    // La energía real bajó 0.0001 J más de lo que explican los choques: ε < 0.
    expect(residuoPaso).toBeCloseTo(-0.0001, 10);
    expect(balance.residuoMaximo).toBeCloseTo(0.0001, 10);
  });

  it("el trabajo del usuario sobre el resorte es una intervención, no un residuo", () => {
    const { balance, residuoPaso } = registrarPaso(crearBalance(0), { energiaAntes: 0, energiaDespues: 0.02, disipada: 0, aportada: 0, tipo: "usuario", deltaElastica: 0.02 });
    expect(residuoPaso).toBeCloseTo(0, 12);
    expect(balance.intervenciones).toBeCloseTo(0.02, 12);
  });

  it("la reposición de la bola se registra como intervención con signo", () => {
    const b = registrarReposicion(crearBalance(0.5), 0.5, 0.01);
    expect(b.intervenciones).toBeCloseTo(-0.49, 12);
    expect(energiaTeorica(b)).toBeCloseTo(0.01, 12);
  });
});

describe("auditoría del motor: la energía cierra en una partida completa", () => {
  it("40 s de juego con lanzamientos y flippers: residuo acumulado y por paso < 1e-4 J", () => {
    for (const c of [0.03, 0.05, 0.06]) {
      let j: EstadoJuego = crearPartida();
      let b = crearBalance(energia(j.fisica));
      for (let i = 0; i < 240 * 40 && j.fase !== "fin"; i++) {
        const t = i * DT;
        const comp = j.fase === "espera" ? (i < 240 * 1.5 ? Math.min(c, i * DT * 0.04) : 0) : 0;
        const ent: EntradasUsuario = { flipperIzquierdo: Math.sin(t * 7) > 0.3, flipperDerecho: Math.cos(t * 5) > 0.3, compresionLanzador: comp };
        const antes = j.fisica;
        const faseAntes = j.fase;
        const r = avanzarJuego(j, DT, ent);
        const despues = r.estado.fisica;
        const tipo = r.intervencion === "drenaje" ? "reposicion" : faseAntes === "espera" && r.intervencion !== "lanzamiento" ? "usuario" : "normal";
        b = registrarPaso(b, {
          energiaAntes: energia(antes),
          energiaDespues: energia(despues),
          disipada: r.eventos.reduce((s, e) => s + e.energiaDisipada, 0),
          aportada: r.eventos.reduce((s, e) => s + e.trabajoFlipper, 0) + r.trabajoContactoFlipper,
          tipo,
          deltaElastica:
            energiaElastica(despues.lanzador.constanteElastica, despues.lanzador.compresion) -
            energiaElastica(antes.lanzador.constanteElastica, antes.lanzador.compresion),
        }).balance;
        j = r.estado;
      }
      expect(b.residuoMaximo).toBeLessThan(1e-4);
      expect(Math.abs(b.residuo)).toBeLessThan(1e-4);
      expect(b.disipada).toBeGreaterThan(0);
    }
  });
});

describe("normales de contacto en los eventos de colisión", () => {
  const base = crearEstadoJuego();
  const piso: EstadoGlobal = {
    ...base,
    obstaculosCirculares: [],
    obstaculosPlanos: [{ p1: { x: 0, y: 0.7 }, p2: { x: 0.56, y: 0.7 }, restitucion: E_PLANO }],
    flippers: [],
    bola: { ...base.bola, posicion: { x: 0.28, y: 0.6 }, velocidad: { x: 0, y: 2 } },
  };
  const libre: EntradasUsuario = { flipperIzquierdo: false, flipperDerecho: false, compresionLanzador: 0 };

  it("la normal del piso es unitaria y apunta hacia la bola; el punto de contacto está sobre el piso", () => {
    let e = piso;
    let evento = null as ReturnType<typeof avanzarSimulacion>["eventos"][number] | null;
    for (let i = 0; i < 240 && !evento; i++) {
      const r = avanzarSimulacion(e, DT, libre);
      e = r.estado;
      evento = r.eventos[0] ?? null;
    }
    expect(evento).not.toBeNull();
    expect(norma(evento!.normal)).toBeCloseTo(1, 12);
    expect(evento!.normal.y).toBeCloseTo(-1, 12);
    expect(evento!.punto.y).toBeCloseTo(0.7, 6);
  });

  it("la velocidad de salida refleja la componente normal con la restitución: vn⁺ = −e·vn⁻", () => {
    let e = piso;
    let evento = null as ReturnType<typeof avanzarSimulacion>["eventos"][number] | null;
    for (let i = 0; i < 240 && !evento; i++) {
      const r = avanzarSimulacion(e, DT, libre);
      e = r.estado;
      evento = r.eventos[0] ?? null;
    }
    const n = evento!.normal;
    const vnAntes = evento!.velocidadAntes.x * n.x + evento!.velocidadAntes.y * n.y;
    const vnDespues = evento!.velocidadDespues.x * n.x + evento!.velocidadDespues.y * n.y;
    expect(vnDespues).toBeCloseTo(-E_PLANO * vnAntes, 10);
  });
});