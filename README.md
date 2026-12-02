# Pinball — Simulación de Física I con motor físico propio

Juego de pinball para navegador cuya física está escrita desde cero en TypeScript (sin motores de terceros), para el curso **Física I (FUN-18)** de la **Universidad CENFOTEC**. El problema que resuelve es el del anexo del Proyecto 6: un pinball solo es divertido si la bola se comporta como una bola de acero real, y ese realismo no se puede guionizar; se consigue simulando la física de verdad. El modo depuración (tecla `D`) muestra sobre la mesa que cada rebote, cada impacto de flipper y cada julio de energía salen del modelo y no de un guion.

**Integrantes:** Danny Jhoel Arias Jiménez · Fabiola María Román Barrantes · Luis Ángel Sánchez Badilla · Fabián Vargas Hidalgo

---

## URL del despliegue
https://proyecto-fisica1.vercel.app/

## Comandos

| Acción | Comando | Qué hace |
| :--- | :--- | :--- |
| Instalar dependencias | `npm install` | Instala TypeScript, Vite, Vitest, tsx y Chart.js. |
| Correr las pruebas | `npm test` | 108 pruebas en 15 archivos: validación analítica, choques, flippers, juego, balance de energía y auditoría. |
| **Ejecución headless** | `npm run headless` | Corre una partida completa con guion determinista, sin interfaz, y escribe `output/partida.csv`, `output/colisiones.csv` y `output/resumen.txt`. Termina con código 1 si la energía no cierra. |
| Headless: validación | `npm run headless:validacion` | Escenario del Avance 2 (bola rebotando contra un piso, 10 s). Escribe `output/simulacion.csv`. |
| Headless: evidencia | `npm run headless:evidencia` | Igual que `headless`, pero escribe en `evidencia/` para versionar los resultados de referencia. |
| Servidor de desarrollo | `npm run dev` | Abre la aplicación en `http://localhost:5173/`. |
| Verificación de tipos | `npm run typecheck` | `tsc` para la interfaz y `tsconfig.physics.json`, que prueba que la física no usa DOM. |
| Construcción | `npm run build` | Genera `dist/` para el despliegue (Vercel). |

---

## Cómo se juega

| Control | Acción |
| :--- | :--- |
| `ESPACIO` (mantener y soltar) | Comprime el resorte del lanzador y lanza la bola. La pantalla muestra x, Uel y la v₀ resultante. |
| `←` / `→` | Flipper izquierdo / derecho. |
| `D` | Modo depuración (vectores, normales de contacto y balance de energía). |
| Clic en un elemento | Ventana emergente que explica qué es y qué física aplica. |
| Botones bajo la mesa | Equivalentes táctiles del teclado. |

Se empieza con 3 bolas. Los bumpers dan 100 puntos y los rebotadores laterales 10. Tocar los 3 bumpers (una vez cada uno) da 500 puntos y activa un bonus de 10 s con puntos ×2. Si la bola cae entre los flippers se pierde una bola; si un lanzamiento es tan débil que la bola vuelve al carril, se puede lanzar de nuevo sin perderla.

---

## Arquitectura

La física no sabe que la interfaz existe: `src/physics/` no usa `document`, `window` ni `canvas`, y `tsconfig.physics.json` (con `types: []`) lo verifica al compilar.

```
├── src/
│   ├── physics/                 # Motor físico puro (SI: m, kg, s, rad, N, J)
│   │   ├── constants.ts         # Constantes del modelo
│   │   ├── types.ts             # Vec2, Bola, obstáculos, Flipper, EstadoGlobal, EventoColision
│   │   ├── vec2.ts              # Álgebra vectorial 2D
│   │   ├── gravity.ts           # Gravedad efectiva sobre el plano inclinado
│   │   ├── integrator.ts        # Avance cinemático exacto con aceleración constante
│   │   ├── collisions.ts        # Detección continua (CCD) contra círculos y segmentos, fijos o móviles
│   │   ├── response.ts          # Respuesta al choque con restitución y superficie móvil
│   │   ├── launcher.ts          # Energía elástica y velocidad de lanzamiento
│   │   ├── energy.ts            # K, Ug y energía mecánica
│   │   ├── flipper.ts           # Cinemática angular del flipper y velocidad vc = ω × r
│   │   ├── world.ts             # Un paso de simulación (avanzarSimulacion)
│   │   ├── mesa.ts              # Geometría de la mesa de juego
│   │   ├── juego.ts             # Reglas: lanzador, puntos, bonus, vidas, drenaje, fin de partida
│   │   ├── balance.ts           # Balance de energía auditable (ε)
│   │   ├── auditoria.ts         # Partida con guion determinista que produce toda la evidencia
│   │   └── index.ts             # API pública
│   └── ui/                      # Presentación (Canvas 2D, Chart.js)
│       ├── main.ts              # Bucle a 240 Hz, teclado, HUD, balance en vivo, CSV
│       ├── renderer.ts          # Mesa, flippers, lanzador y modo depuración
│       ├── charts.ts            # G1 energías, G2 rapidez, G3 energía perdida por choque
│       ├── controls.ts          # Panel de controles
│       ├── info.ts              # Textos de las ventanas emergentes y detección del elemento tocado
│       ├── series.ts            # Serie temporal con ventana deslizante de 10 s
│       └── style.css            # Tema arcade
├── tests/physics/ · tests/ui/   # Pruebas con Vitest
├── scripts/headless.ts          # Ejecución sin interfaz y generación de archivos
├── evidencia/                   # Resultados de referencia versionados
└── tsconfig.json · tsconfig.physics.json
```

---

## Unidades, coordenadas y convenciones

1. **SI en toda la librería:** metros, kilogramos, segundos, radianes, newtons y julios. Cualquier conversión ocurre en la interfaz.
2. **Coordenadas:** origen en la esquina superior izquierda de la mesa; $+x$ hacia la derecha y $+y$ hacia abajo, a lo largo de la pendiente. Los ángulos se miden desde $+x$ hacia $+y$.
3. **Funciones puras y deterministas:** ninguna función del motor modifica sus argumentos. Mismo estado, mismas entradas y mismo $\Delta t$ producen exactamente el mismo resultado. No hay azar en el motor.

### Constantes del modelo (`constants.ts`)

| Magnitud | Valor |
| :--- | :--- |
| Mesa | 0.56 m × 1.05 m, $\theta \in [3^\circ, 15^\circ]$ (inicial 6.5°) |
| Gravedad | $g = 9.81\ \text{m/s}^2$, aceleración sobre la mesa $a = g\sin\theta$ (1.11 m/s² a 6.5°) |
| Bola | $m = 0.08$ kg, $r = 1.3$ cm |
| Lanzador | $k = 500$ N/m, compresión máxima 6 cm ($v_{0,\max} = 4.74$ m/s) |
| Flipper | $L = 8$ cm, reposo 30° y activo −30° (el derecho es el espejo), $\alpha = 3000$ rad/s², $\omega_{\max} = 30$ rad/s |
| Restituciones | bumper $e = 0.80$ · plano $e = 0.60$ · flipper $e = 0.50$ |
| Paso de tiempo | $\Delta t = 1/240$ s |

---

## API pública del motor (`src/physics/`)

### Vectores (`vec2.ts`)
`sumar`, `restar`, `escalar(v, k)`, `punto(a, b)`, `norma(v)`, `normalizar(v)`, `perpendicular(v)` $= (-y, x)$.

### Gravedad e integración
* `gravedadEfectiva(g, theta): Vec2` — aceleración $(0,\ g\sin\theta)$ en m/s².
* `avanzarBola(bola, aceleracion, dt): Bola` — avance exacto con aceleración constante: $p' = p + v\,\Delta t + \tfrac12 a\,\Delta t^2$, $v' = v + a\,\Delta t$.

### Colisiones (`collisions.ts`) y respuesta (`response.ts`)
* `contactoBolaCirculo`, `contactoBolaSegmento` — contacto estático (profundidad y normal).
* `impactoContinuoCirculo`, `impactoContinuoSegmento(pAnterior, pSiguiente, radio, obstaculo, vObstaculo?, dt?)` — barrido de la trayectoria; el segmento puede moverse con velocidad `vObstaculo` (m/s).
* `primerImpacto(...)` — primer impacto cronológico del paso contra obstáculos fijos.
* `respuestaChoque(velocidad, normal, restitucion, masa, velocidadSuperficie?)` — devuelve la velocidad de salida, el impulso y la energía disipada:
  $$v' = v - (1 + e)\,[(v - v_s)\cdot n]\,n \qquad \Delta E = \tfrac12 m (1 - e^2)\, v_n^2$$
  con $v_n = (v - v_s)\cdot n$ medida respecto de la superficie.

### Lanzador y energía
* `energiaElastica(k, x)` $= \tfrac12 k x^2$ · `velocidadLanzamiento(x, k, m, direccion)` $= x\sqrt{k/m}$.
* `energiaCinetica(bola)`, `energiaPotencialGravitatoria(bola, g, theta, L)` $= m g (L - y)\sin\theta$, `energiaMecanica(bola, g, theta, L, uEl?)`.

### Flippers (`flipper.ts`)
* `crearFlipper(pivote, "izquierdo" | "derecho"): Flipper`
* `avanzarFlipper(f, activo, dt): Flipper` — cinemática angular con aceleración $\alpha$ hasta $\omega_{\max}$; al llegar al tope se detiene.
* `segmentoFlipper(f): ObstaculoPlano` — segmento pivote → punta.
* `velocidadPuntoFlipper(f, p): Vec2` $= \omega \times r$ (m/s) · `velocidadContactoFlipper(f, posicionBola): Vec2` — velocidad del punto del flipper más cercano a la bola.

### Un paso de simulación (`world.ts`)
* `avanzarSimulacion(estado, dt, entradas): ResultadoPaso` — gravedad efectiva, integración, detección continua, respuesta a hasta 8 contactos dentro del paso, movimiento de los flippers y contabilidad de energía.
* `setTheta(estado, theta)` (alias `setAngle`) — nuevo estado con otra inclinación.

| Tipo | Campos |
| :--- | :--- |
| `EntradasUsuario` | `flipperIzquierdo`, `flipperDerecho` (boolean), `compresionLanzador` (m) |
| `EventoColision` | `instante` (s), `tipo` (`"circular" \| "plano" \| "flipper"`), `indice`, `punto` (m), `normal` (unitaria, de la superficie a la bola), `velocidadAntes` y `velocidadDespues` (m/s), `rapidezAntes` y `rapidezDespues` (m/s), `energiaDisipada` (J, siempre ≥ 0), `trabajoFlipper` (J) |
| `ResultadoPaso` | `estado`, `eventos`, `trabajoContactoFlipper` (J) |

### Mesa y reglas del juego (`mesa.ts`, `juego.ts`)
* `crearEstadoJuego(inclinacion?)` — mesa completa: 3 bumpers circulares, 11 planos (paredes, guías y 2 rebotadores laterales), 2 flippers y el carril del lanzador.
* `crearPartida(inclinacion?): EstadoJuego` y `avanzarJuego(juego, dt, entradas): ResultadoJuego` — lanzamiento, puntos, bonus, drenaje, fin de partida. `ResultadoJuego.intervencion` es `"lanzamiento"`, `"drenaje"` o `null` y marca los saltos de energía que no son error del integrador.
* `hayDrenaje(estado)`, `enCarrilEnReposo(estado)`.

### Balance y auditoría (`balance.ts`, `auditoria.ts`)
* `crearBalance`, `registrarPaso`, `registrarReposicion`, `energiaTeorica` — ver la sección de balance.
* `simularPartidaGuionada({ duracion?, inclinacion? }): ResultadoAuditoria` — partida completa sin interfaz con todos los datos por paso, todos los choques y el balance.

---

## Decisiones de modelado

### 1. Qué se modela y qué no
La bola es un disco rígido de masa $m$ y radio $r$ que se mueve en el plano de la mesa bajo la componente de la gravedad paralela a ella, $a = g\sin\theta$. **Se desprecian la rotación de la bola y la fricción**: no hay rodadura (que reduciría la aceleración a $\tfrac57 g\sin\theta$) ni efecto de giro en los rebotes. Es el modelo que pide el anexo (rebotes con coeficiente de restitución y energía disipada por impacto) y su dominio de validez es el de velocidades moderadas sin giro apreciable.

### 2. Integrador
Entre dos eventos la aceleración es constante, así que el avance $p' = p + v\Delta t + \tfrac12 a\Delta t^2$, $v' = v + a\Delta t$ es la **solución exacta**: no hay error de truncamiento y la energía mecánica se conserva hasta el redondeo mientras no haya impactos. Los métodos alternativos no aportan nada aquí: Euler explícito tiene error $O(\Delta t)$ y gana energía; Euler semi-implícito y Verlet son iguales de exactos pero con más pasos; RK4 evalúa cuatro veces la aceleración para resolver un problema que ya tiene solución cerrada. El costo es $O(1)$ por paso. Toda la imprecisión numérica viene del manejo de eventos (choques, flippers), y por eso se mide con el residuo $\varepsilon$ del balance de energía.

### 3. Paso de tiempo y contactos múltiples
Paso fijo $\Delta t = 1/240$ s. La interfaz acumula tiempo real y ejecuta un número entero de pasos por cuadro (máximo 16), de modo que la simulación es la misma a cualquier velocidad de pantalla. Dentro de un paso se resuelven hasta 8 contactos (`MAX_CONTACTOS_POR_PASO`), cada uno con el tiempo restante del paso.

### 4. Detección continua de colisiones
A la rapidez máxima del lanzador la bola avanza $4.74/240 = 1.98$ cm por paso, más que su radio (1.3 cm), y las paredes tienen espesor cero: con detección solo por solapamiento la bola atravesaría paredes y flippers. Por eso cada paso hace un **barrido** de la trayectoria contra círculos y segmentos (cara y extremos) y resuelve el primer impacto en su instante exacto. Una corrección de penetración al final del paso cubre solapamientos por redondeo.

### 5. Restitución y energía disipada
Cada tipo de obstáculo tiene su coeficiente $e$ (modelo de Newton): bumper 0.80, plano 0.60, flipper 0.50. En cada impacto se invierte la componente normal de la velocidad relativa a la superficie multiplicada por $e$ y se conserva la tangencial (sin fricción). La energía disipada es $\Delta E = \tfrac12 m(1-e^2)v_n^2$: el bumper pierde el 36 % de la energía de su velocidad normal, el plano el 64 % y el flipper (en reposo) el 75 %. La restitución medida en cada choque queda registrada en `colisiones.csv` y coincide con la declarada con error del orden de $10^{-15}$.

**Contacto en reposo.** Si la rapidez normal del impacto es menor que 0.01 m/s (`UMBRAL_REPOSO`) no se genera evento: la bola se apoya, la superficie anula la componente de la aceleración que la empuja (la fuerza normal no hace trabajo) y la bola sigue deslizando por la tangente. Esto evita rebotes infinitos y evita que la bola se quede pegada a una guía inclinada.

### 6. Flippers
El flipper es un segmento rígido que gira alrededor de su pivote con aceleración angular constante hasta $\omega_{\max} = 30$ rad/s y se detiene al llegar a su tope. Recorrer los 60° entre reposo y activo toma unos 0.04 s y la punta alcanza $\omega_{\max}L = 2.4$ m/s.

* **Velocidad de salida.** La superficie en el punto de contacto se mueve con $v_c = \omega \times r$, donde $r$ va del pivote al punto del segmento más cercano a la bola. El choque usa la velocidad relativa, de modo que la bola sale con una velocidad que **depende de dónde la golpea el flipper y de su velocidad angular**. Para una bola en reposo: $|v'| = (1+e)\,\omega\, r$, hasta 3.6 m/s en la punta.
* **Barrido.** El flipper puede arrancar en reposo y acelerar dentro del mismo paso, por lo que usar su velocidad al inicio del paso lo haría «invisible» para la detección. El barrido usa el desplazamiento del punto de contacto durante el paso dividido entre $\Delta t$.
* **Energía.** El flipper entrega energía a la bola. Se registra en `trabajoFlipper` (en impactos) y `trabajoContactoFlipper` (cuando empuja o lleva a la bola sin un impacto nítido). Un flipper en reposo no puede hacer trabajo, y su residuo numérico no se le atribuye.
* **Simplificaciones declaradas.** El flipper se modela como segmento de espesor cero (el grosor dibujado no interviene en el choque); y bajo contacto sostenido una bola puede registrar dos o tres choques en el mismo paso, comportamiento coherente con una bola atrapada entre la superficie móvil y su propio rebote.

### 7. Lanzador
Resorte lineal de constante $k$: al soltarlo toda su energía pasa a la bola, $\tfrac12 kx^2 = \tfrac12 m v_0^2$, por lo que $v_0 = x\sqrt{k/m}$ (hasta 4.74 m/s). Con $\theta = 6.5^\circ$ la bola necesita unos 1.8 cm de compresión para salir del carril. Mientras el usuario comprime el resorte, el trabajo que realiza es energía que entra al sistema y se registra como intervención.

### 8. Estructura de ingeniería y pruebas
* **Separación de responsabilidades:** la física no depende de la interfaz y esto se verifica al compilar con `types: []`.
* **Estrategia de pruebas:** validación analítica (caída por el plano, lanzador, conservación), propiedades de la respuesta al choque, contratos de los flippers, pruebas de robustez de la partida (la bola nunca sale de la mesa ni se queda pegada), y una auditoría de energía y de determinismo de 26 s de partida completa.

---

## Balance de energía y auditoría

Cada julio de energía queda explicado o se reporta como error numérico:

$$E_{\text{real}} = E_0 - \sum \Delta E_{\text{disipada}} + \sum W_{\text{flipper}} \pm \sum W_{\text{intervenciones}} + \varepsilon$$

* **Disipada:** $\tfrac12 m (1-e^2)v_n^2$ en cada choque.
* **Flipper:** trabajo que entrega a la bola.
* **Intervenciones:** lo que entra desde fuera del modelo, como el trabajo del usuario al comprimir el resorte y la reposición de la bola tras un drenaje o un clic en un laboratorio.
* **ε:** residuo del integrador; si el modelo es consistente debe ser ≈ 0.

El modo depuración muestra este balance en vivo sobre la mesa con la leyenda «cierra» o «no cierra» según $|\varepsilon| < 0.1$ mJ. Valores de referencia de la partida con guion (Node 22): ε acumulado $-7.4\times10^{-6}$ J y máximo por paso $2.1\times10^{-7}$ J, frente a una energía disipada total de 2.46 J.

---

## Ejecución headless y auditoría de telemetría

`npm run headless` simula, sin interfaz, una partida completa con un **guion determinista** (sin azar):

* En cada espera el lanzador se comprime a 0.04 m/s durante 1.0 s ($x = 4$ cm, $v_0 = 3.16$ m/s) y se suelta.
* Cada flipper se acciona 0.2 s cada 0.8 s; el derecho va desfasado medio período.
* Inclinación $6.5^\circ$, $\Delta t = 1/240$ s, hasta 60 s o hasta perder las 3 bolas.

Resultado de referencia: 6300 pasos (26.25 s), 3 lanzamientos, 3 drenajes, 72 choques (3 bumper, 47 pared o rebotador, 22 flipper) y marcador final 880.

### Archivos generados

**`partida.csv`** (un renglón por paso): `t_s`, `x_m`, `y_m`, `vx_m_s`, `vy_m_s`, `K_J`, `Ug_J`, `Uel_J`, `E_J`, `fase`, `marcador`, `vidas`, `flipper_izq_rad`, `flipper_der_rad`, `colisiones`, `E_disipada_J`, `E_aportada_flipper_J`, `intervencion`, `balance_residuo_J`.

**`colisiones.csv`** (un renglón por choque): `t_s`, `tipo`, `indice`, `x_m`, `y_m` (punto de contacto), `nx`, `ny` (normal unitaria), `rapidez_antes_m_s`, `rapidez_despues_m_s`, `vn_antes_m_s`, `vn_despues_m_s`, `e_declarada`, `e_medida` (vacía en flippers, cuya superficie se mueve), `E_disipada_J`, `E_flipper_J`.

**`resumen.txt`:** conteos, el balance de energía completo, el veredicto y el SHA-256 de `partida.csv`.

### Cómo auditar sin abrir la interfaz
1. `npm run headless` — el código de salida es 0 solo si el balance cierra.
2. En `colisiones.csv`, comprobar que `e_medida` es igual a `e_declarada` y que $\Delta E = \tfrac12 m(1-e^2)v_n^2$ con `vn_antes_m_s`.
3. En `partida.csv`, comprobar que `balance_residuo_J` es del orden de $10^{-7}$ J en todos los pasos y que los saltos de energía coinciden con las filas donde `intervencion` no está vacía.
4. Ejecutar dos veces y comparar el SHA-256 del resumen: con la misma versión de Node debe ser idéntico.

`npm run headless:evidencia` escribe los mismos archivos en `evidencia/`, que se versiona (la carpeta `output/` está en `.gitignore`).

---

## Interfaz y gráficas

* **Mesa de juego** con tema arcade, flippers con forma, bumpers que destellan al golpearlos y lanzador con resorte animado.
* **Gráficas en tiempo real (ventana de 10 s, ejes etiquetados con unidades):**
  * **G1 · Energía de la bola:** cinética, potencial, resorte del lanzador y total; la total baja un escalón en cada choque.
  * **G2 · Rapidez de la bola:** la curva sube hasta el pico, el choque se marca en ese pico y la rapidez cae justo después.
  * **G3 · Energía perdida en cada choque:** una barra por choque, por tipo de obstáculo.
  * Los triángulos rosa marcan el lanzamiento y la reposición de la bola: el salto de energía en esos instantes es una intervención, no un error del integrador.
* **Modo depuración (`D`):** velocidad y aceleración de la bola, velocidad de la punta de cada flipper, y en cada colisión la normal $n$ con la velocidad de entrada $v^-$ y de salida $v^+$; además, el balance de energía en vivo.
* **Inclinación:** al mover el control deslizante la mesa se inclina en una animación visual con el ángulo; el nuevo ángulo se aplica al soltar.
* **Laboratorios:** tres escenarios de validación en los que un clic coloca la bola; «Reiniciar» la devuelve al último punto elegido.
* **Exportación CSV** de la sesión interactiva, con las columnas `E_aportada_flipper_J`, `intervencion` y `balance_residuo_J`.

---

## Validación y pruebas

`npm test` ejecuta 108 pruebas (Vitest):

| Archivo | Qué valida |
| :--- | :--- |
| `analytic.test.ts` | Aceleración $a = g\sin\theta$ y tiempo de caída $t = \sqrt{2d/a}$ con tolerancia $10^{-9}$ m. |
| `launcher.test.ts` | $\tfrac12 kx^2 = \tfrac12 m v_0^2$. |
| `energy.test.ts` | Conservación de la energía mecánica (1 % en 10 s sin disipación). |
| `response.test.ts` | Disipación exacta por choque y velocidad de salida con superficie móvil. |
| `collisions.test.ts` | Detección continua contra círculos y segmentos, incluida la bola rápida. |
| `world.test.ts` | Balance por paso con tolerancia $10^{-5}$ J; contacto en reposo sin atravesar el piso. |
| `flipper.test.ts` | Cinemática angular, $v_c = \omega \times r$, salida $(1+e)\omega r$ y dependencia lineal con $\omega$ y con el punto de golpe. |
| `world-flipper.test.ts` | Flipper dentro del paso: aporte de energía, simetría izquierda y derecha, sin efecto túnel. |
| `juego.test.ts` | Mesa, lanzador, vidas, drenaje, bonus, lanzamiento débil, bola pegada y partidas de 40 s sin salirse de la mesa. |
| `balance.test.ts` | Registro del balance y 40 s de partida con residuo menor que $10^{-4}$ J; normales de contacto y $v_n^+ = -e\,v_n^-$. |
| `auditoria.test.ts` | La partida del headless: determinista, recorre todo el juego, la energía cierra y la restitución medida coincide con la declarada. |

---

## Estado del proyecto

### Requisitos del anexo del Proyecto 6
- [x] Mesa inclinada: la bola se desplaza bajo la componente de la gravedad paralela al plano.
- [x] Lanzador con energía ajustable por el usuario.
- [x] Obstáculos de dos geometrías (circulares y planos) con restitución declarada y distinta por tipo.
- [x] Dos flippers controlables; la velocidad de salida depende del punto de golpe y de la velocidad angular.
- [x] Detección continua que impide atravesar obstáculos y paredes a alta velocidad.
- [x] Marcador, vidas, condición de fin de partida y modo de bonificación.
- [x] Modo de depuración conmutable con vectores de velocidad, normales de contacto y balance de energía en vivo.
- [x] Gráficas: energías (cinética, potencial, elástica y total) con la disipación escalonada, rapidez con los instantes de colisión marcados, y energía perdida por choque.
