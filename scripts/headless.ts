import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import {
  ANCHO_MESA,
  COMPRESION_MAXIMA,
  DT,
  E_PLANO,
  GRAVEDAD,
  INCLINACION_INICIAL,
  K_LANZADOR,
  LARGO_MESA,
  MASA_BOLA,
  RADIO_BOLA,
  energiaCinetica,
  energiaElastica,
  energiaPotencialGravitatoria,
  energiaTeorica,
  simularPartidaGuionada,
} from "../src/physics/index";
import type { EntradasUsuario, EstadoGlobal } from "../src/physics/index";
import { avanzarSimulacion } from "../src/physics/world";

/**
 * Ejecución headless (sin interfaz, sin DOM). Dos escenarios fijos y deterministas:
 *
 *   npm run headless                 → partida completa con guion (por defecto)
 *   npm run headless:validacion      → bola rebotando contra un piso (escenario de validación del Avance 2)
 *   npm run headless:evidencia       → igual que la partida, pero escribe en evidencia/ (para versionarla)
 *
 * Partida: escribe partida.csv (un renglón por paso), colisiones.csv (un renglón por choque, con normal,
 * velocidades y restitución medida) y resumen.txt (balance de energía y veredicto). Termina con código 1
 * si el balance de energía no cierra, de modo que sirve como verificación automática.
 */
const escenario = process.argv[2] ?? "partida";
const destino = process.argv[3] === "evidencia" ? "evidencia" : "output";
const DURACION_PARTIDA = 60; // s (la partida con guion termina antes, al perder las 3 bolas)
const TOLERANCIA_BALANCE = 1e-4; // J

const f6 = (v: number): string => v.toFixed(6);
const exp3 = (v: number): string => v.toExponential(3);

function ejecutarPartida(): void {
  const r = simularPartidaGuionada({ duracion: DURACION_PARTIDA });

  const filas = [
    "t_s,x_m,y_m,vx_m_s,vy_m_s,K_J,Ug_J,Uel_J,E_J,fase,marcador,vidas,flipper_izq_rad,flipper_der_rad,colisiones,E_disipada_J,E_aportada_flipper_J,intervencion,balance_residuo_J",
    ...r.filas.map((x) =>
      [
        x.t.toFixed(4), f6(x.x), f6(x.y), f6(x.vx), f6(x.vy), f6(x.k), f6(x.ug), f6(x.uel), f6(x.e),
        x.fase, x.marcador, x.vidas, f6(x.anguloFlipperIzq), f6(x.anguloFlipperDer),
        x.colisiones, f6(x.disipada), f6(x.aportadaFlipper), x.intervencion, exp3(x.residuo),
      ].join(","),
    ),
  ];
  const csvPartida = filas.join("\n") + "\n";

  const choques = [
    "t_s,tipo,indice,x_m,y_m,nx,ny,rapidez_antes_m_s,rapidez_despues_m_s,vn_antes_m_s,vn_despues_m_s,e_declarada,e_medida,E_disipada_J,E_flipper_J",
    ...r.colisiones.map((c) =>
      [
        c.t.toFixed(5), c.tipo, c.indice, f6(c.x), f6(c.y), f6(c.nx), f6(c.ny),
        f6(c.rapidezAntes), f6(c.rapidezDespues), f6(c.vnAntes), f6(c.vnDespues),
        c.eDeclarada, c.eMedida === null ? "" : c.eMedida.toFixed(9), f6(c.disipada), f6(c.trabajoFlipper),
      ].join(","),
    ),
  ];

  const b = r.balance;
  const teorica = energiaTeorica(b);
  const final = r.filas[r.filas.length - 1].e;
  const eps = final - teorica;
  const cierra = Math.abs(eps) < TOLERANCIA_BALANCE && b.residuoMaximo < TOLERANCIA_BALANCE;
  const por = (tipo: string) => r.colisiones.filter((c) => c.tipo === tipo).length;
  const lanzamientos = r.filas.filter((x) => x.intervencion === "lanzamiento").length;
  const drenajes = r.filas.filter((x) => x.intervencion === "drenaje").length;
  const desvioE = Math.max(0, ...r.colisiones.filter((c) => c.eMedida !== null).map((c) => Math.abs((c.eMedida as number) - c.eDeclarada)));
  const sha = createHash("sha256").update(csvPartida).digest("hex");

  const resumen = [
    "RESUMEN DE LA EJECUCIÓN HEADLESS — partida con guion determinista",
    `Pasos: ${r.pasos} (dt = 1/240 s, t = ${r.tiempo.toFixed(4)} s) · fase final: ${r.estadoFinal.fase}`,
    `Lanzamientos: ${lanzamientos} · drenajes: ${drenajes} · marcador final: ${r.estadoFinal.fisica.marcador} · bolas restantes: ${r.estadoFinal.fisica.vidas}`,
    `Choques: ${r.colisiones.length} (bumper ${por("circular")}, pared/rebotador ${por("plano")}, flipper ${por("flipper")})`,
    `Restitución: máx |e medida − e declarada| en choques fijos = ${desvioE.toExponential(2)}`,
    "",
    "Balance de energía (J):  E real = E inicial − disipada + flipper ± intervenciones + ε",
    `  E inicial                  ${b.inicial.toFixed(6)}`,
    `  − disipada (choques)       ${(-b.disipada).toFixed(6)}`,
    `  + trabajo del flipper      ${b.flipper.toFixed(6)}`,
    `  ± usuario y reposición     ${b.intervenciones.toFixed(6)}`,
    `  = E teórica                ${teorica.toFixed(6)}`,
    `  E real (K + Ug + Uel)      ${final.toFixed(6)}`,
    `  ε acumulado                ${eps.toExponential(3)}`,
    `  ε máximo en un paso        ${b.residuoMaximo.toExponential(3)}`,
    `Veredicto: ${cierra ? "LA ENERGÍA CIERRA" : "LA ENERGÍA NO CIERRA"} (tolerancia ${TOLERANCIA_BALANCE} J)`,
    `SHA-256 de partida.csv: ${sha}`,
    "",
  ].join("\n");

  mkdirSync(destino, { recursive: true });
  writeFileSync(`${destino}/partida.csv`, csvPartida);
  writeFileSync(`${destino}/colisiones.csv`, choques.join("\n") + "\n");
  writeFileSync(`${destino}/resumen.txt`, resumen);
  console.log(resumen);
  console.log(`Archivos escritos en ${destino}/: partida.csv (${r.filas.length} renglones), colisiones.csv (${r.colisiones.length}), resumen.txt`);
  process.exitCode = cierra ? 0 : 1;
}

/**
 * Escenario de validación (Avance 2): la bola parte del reposo en (0.28, 0.10) m sobre la mesa
 * inclinada y rebota contra un piso horizontal en y = 0.70 m (e = E_PLANO) durante 10 s.
 * Escribe output/simulacion.csv.
 */
function ejecutarValidacion(): void {
  const entradas: EntradasUsuario = { flipperIzquierdo: false, flipperDerecho: false, compresionLanzador: 0 };
  let estado: EstadoGlobal = {
    bola: { posicion: { x: 0.28, y: 0.1 }, velocidad: { x: 0, y: 0 }, radio: RADIO_BOLA, masa: MASA_BOLA },
    obstaculosCirculares: [],
    obstaculosPlanos: [{ p1: { x: 0, y: 0.7 }, p2: { x: ANCHO_MESA, y: 0.7 }, restitucion: E_PLANO }],
    flippers: [],
    lanzador: { constanteElastica: K_LANZADOR, compresion: 0, direccion: { x: 0, y: -1 }, compresionMaxima: COMPRESION_MAXIMA },
    mesa: { inclinacion: INCLINACION_INICIAL, gravedad: GRAVEDAD },
    marcador: 0,
    vidas: 3,
    tiempo: 0,
  };

  const filas: string[] = ["t_s,x_m,y_m,vx_m_s,vy_m_s,K_J,Ug_J,Uel_J,E_J,colisiones,E_disipada_J"];
  const registrar = (colisiones: number, disipada: number): void => {
    const { bola, mesa, lanzador } = estado;
    const k = energiaCinetica(bola);
    const ug = energiaPotencialGravitatoria(bola, mesa.gravedad, mesa.inclinacion, LARGO_MESA);
    const uel = energiaElastica(lanzador.constanteElastica, lanzador.compresion);
    filas.push([estado.tiempo, bola.posicion.x, bola.posicion.y, bola.velocidad.x, bola.velocidad.y, k, ug, uel, k + ug + uel, colisiones, disipada].join(","));
  };

  registrar(0, 0);
  const pasos = Math.round(10 / DT);
  let totalColisiones = 0;
  for (let i = 1; i <= pasos; i++) {
    const resultado = avanzarSimulacion(estado, DT, entradas);
    estado = resultado.estado;
    totalColisiones += resultado.eventos.length;
    registrar(resultado.eventos.length, resultado.eventos.reduce((suma, e) => suma + e.energiaDisipada, 0));
  }
  mkdirSync("output", { recursive: true });
  writeFileSync("output/simulacion.csv", filas.join("\n") + "\n");
  console.log(`CSV generado: output/simulacion.csv (${pasos} pasos, t = ${estado.tiempo.toFixed(4)} s, ${totalColisiones} colisiones)`);
}

if (escenario === "validacion") ejecutarValidacion();
else if (escenario === "partida") ejecutarPartida();
else {
  console.error(`Escenario desconocido: "${escenario}". Usa "partida" o "validacion".`);
  process.exitCode = 2;
}