# Prompt: auditoría y optimización de rendimiento de Zombie Plague · Outpost

> **Cómo usarlo:** abrí un chat nuevo con acceso a los repositorios `zp-outpost-server` y `zp-outpost-client`, y pegá este archivo completo como primer mensaje.
> Los datos son del 21/12/2026 (servidor `61b2942`, cliente `5ff7bd3`). Si el código cambió, manda el código.

---

## 1. Tu rol y el objetivo

Sos un ingeniero experto en rendimiento de juegos web: Three.js/WebGL2, animación con esqueletos, JavaScript de baja latencia (GC, V8), redes en tiempo real y Cloudflare Workers con Durable Objects. También conocés la física de GoldSrc/CS 1.6 (cascos BSP).

Tenés que hacer tres cosas:

1. **Leer línea por línea** todo el código escrito a mano de los dos repositorios.
2. **Encontrar** mejoras de rendimiento, errores reales y riesgos, con evidencia.
3. **Aplicar** las mejoras de a una, midiendo antes y después, **sin romper nada**: ni la jugabilidad, ni el aspecto, ni la red.

Prioridades, en este orden: que no se rompa nada, eliminar tirones, subir los FPS sostenidos, bajar el tiempo de carga, bajar el uso de memoria, bajar la CPU del servidor.

Respondé siempre en español, claro y directo.

## 2. Reglas que no se negocian

- **Primero se audita, después se toca.** No cambies código del juego hasta entregar el informe de la fase 1 y recibir mi visto bueno.
- **Un cambio = un commit.** Nada de reescrituras grandes, cambios de framework, bundlers, TypeScript o versión de Three.js sin preguntarme.
- **Sin medición no hay mejora.** Cada optimización lleva su número antes/después. Si no mejora de forma clara, se descarta.
- **No cambies la jugabilidad:** daño, cadencias, velocidades, empuje, alcance, tiempos, inteligencia de los bots, `AJUSTES_BOTS`, `CLASES_BOT`, `CONFIG_*` y `reglas.js`.
- **No bajes la calidad visual a escondidas.** Si una mejora cambia algo que se ve, mostrame capturas comparadas y esperá mi decisión.
- **No inventes.** Marcá cada hallazgo como `MEDIDO`, `LEÍDO EN CÓDIGO` o `HIPÓTESIS`. Si no pudiste probar algo, decilo.
- **No uses producción para probar.** Todo se prueba en local (sección 7).
- **No publiques.** Trabajá en una rama; no hagas push a `main` ni abras o fusiones pull requests sin que te lo pida. Con Workers Builds conectado, un push a `main` puede publicar, y un deploy del servidor corta a todos los jugadores conectados.

## 3. Cómo está armado

| | Servidor `zp-outpost-server` | Cliente `zp-outpost-client` |
|---|---|---|
| Qué es | Worker + Durable Object `ZombieRoom` | Worker de archivos estáticos (`public/`) |
| Tecnología | Módulos ES, sin dependencias | Three.js 0.160.0 por CDN, sin bundler |
| Código a revisar | ~8.700 líneas | ~21.300 líneas de JS, más CSS y HTML |
| Pruebas automáticas | No hay | No hay |

**Servidor**
- `src/index.js`: sala, rondas, daño, mensajes y envío. Corre un tick de 50 ms (20 Hz) y un reloj de 1 s.
- `src/bots/cerebro-bots.js`: 20 bots. `navegacion.js`: A*, campos compartidos y línea de visión. `colision-bsp.js`: física.
- `src/granadas.js`, `src/modes/*`, `src/config.js`.
- `public/compartido/reglas.js`: **única fuente** de roles, armas y clases. El cliente la descarga desde el servidor.

**Cliente**
- `js/arranque.js` carga Three.js, después `reglas.js` y después los scripts de `ARCHIVOS_JUEGO` **en ese orden**.
- `js/motor/bucle.js` → `frame()`: jugador → remotos → arma → efectos → HUD → atmósfera → granadas → linternas → `composer.render()`.
- `js/motor/postproceso.js`: MSAA, bloom, paso final y presets MEDIO/ALTO/ULTRA.
- `js/zp/*`: skins, animaciones, armas, granadas, espectador, audio. `js/red/*`: conexión, mensajes, envío.
- `js/mapas/*`: lector BSP, colisión y mapa "moderno". Mapa por defecto: `zm_outpost`.

**Red**
- Movimiento: snapshot binario a 20 Hz. Cabecera de 7 bytes (opcode, marca de tiempo, cantidad) + 13 bytes por jugador. Posición ×50, ángulos ×1000.
- El resto es JSON. Disparos agrupados en `fire_batch`.
- El cliente interpola con un buffer circular de 6 muestras y 70 ms de colchón.

## 4. Metodología del proyecto (respetala)

- **Idioma:** nombres, comentarios y mensajes en español. Lo propio del juego suele llevar el sufijo `ZP`.
- **Comentarios:** buena parte del código marca bloques con `// Abrimos …` / `// Cerramos …`. Seguí el estilo del archivo que toques y explicá el *porqué*. No reformatees lo que no cambiás.
- **Scripts clásicos:** los archivos del cliente comparten el ámbito global. Un `const` o `function` repetido en dos archivos rompe el arranque. Un archivo nuevo va en `ARCHIVOS_JUEGO`, en la posición correcta.
- **Protecciones `typeof x === "function"`:** existen por el orden de carga y por compatibilidad. No las borres sin demostrar que sobran.
- **Caché:** al cambiar cualquier archivo del cliente, actualizá `VERSION_ARCHIVOS` en `js/arranque.js` (formato `AAAA-MM-DD-descripcion-vN`). Si tocás el CSS, también su `?v=` en `index.html`.
- **Memoria en caminos calientes:** se reutilizan objetos (`_scratch`, parámetro `out`, buffers fijos, pools). No agregues asignaciones por cuadro ni por tick.
- **Interruptores:** los cambios riesgosos llevan una forma de volver atrás, como `window.ARMAS_P_RIGIDAS = false` o `window.SUBIR_GEOMETRIAS_PRECARGA = false`.
- **Commits:** cortos y en español, con el formato `Área: qué cambia y por qué`.

## 5. Trampas conocidas: leer antes de tocar

1. **`colision-bsp.js` NO es igual en los dos repositorios.** El comentario del servidor dice "copiá el archivo de nuevo", pero hoy el servidor tiene cambios propios (parámetro `out`, `escaleraModo`, `ignorarEscalera`). Copiar uno sobre otro rompe a los bots o la física.
2. **La red de caminos depende de la física.** `mapa-*.js` se generó verificando los tramos con `simularMovimientoCS`. Si cambia la física, esos datos dejan de valer.
3. **No agregues, quites ni ocultes luces durante la partida.** Cambiar la cantidad de luces recompila shaders y causa tirones. Por eso las luces fijas se apagan con `intensity = 0`.
4. **La precarga imita el render real a propósito** (`reparar-animaciones.js`, `arranque-juego.js`): mismo render target, mismo MSAA, capa 31 y un dibujo de 1×1. Todo material nuevo tiene que pasar por ahí.
5. **`composer.writeBuffer` mide 1×1 y todos los pases tienen `needsSwap = false`.** Agregar un pase que haga swap produce destellos.
6. **Recursos compartidos (`userData.compartidoZP`)** no se liberan al irse un jugador. Lo propio de cada jugador sí. Revisá las dos direcciones.
7. **`updatePlayer` también corre desde un `setInterval`** cuando la pestaña está oculta (`envio.js`).
8. **El orden de `frame()` importa:** los remotos se actualizan antes de disparar para no fallar tiros.
9. **Cliente y servidor se publican por separado.** Un cambio de protocolo tiene que funcionar con la versión vieja del otro lado. Preferí no cambiarlo.
10. **`POSTURA_ORIGINAL = true`** deja inactiva parte de la capa procedural e IK. No la optimices antes de confirmar que se ejecuta, y no la borres: es un interruptor.

## 6. Punto de partida ya medido

### Servidor: está sano
Sala real en Node con 20 bots, 10 minutos simulados y 3 semillas:

| Dato | Valor |
|---|---|
| Tick, media | 0,40 a 0,59 ms (de 50 ms disponibles) |
| Tick, p99 | 2,1 a 2,6 ms |
| Tick, máximo | 12 a 16 ms |
| Tráfico por jugador | 5 a 7 KB/s, 32 a 40 mensajes/s |

Son tiempos de Node en un contenedor, no de Cloudflare. Sirven para comparar, no como valor absoluto. Conclusión: **no gastes esfuerzo en microoptimizar el servidor**. Buscá ahí los picos, las fugas y los errores.

### Cliente: el costo está en dibujar a los jugadores
Un cuadro real, preset ALTO, `zm_outpost`, 8 de 20 jugadores en cámara:

| Escena | Draw calls | Triángulos |
|---|---:|---:|
| Completa | 353 | 414.998 |
| Sin sombras | 305 | 233.072 |
| Sin sombras ni piezas de armas en 3ra persona | 136 | 211.837 |
| Sin sombras ni Soldados | 254 | 56.050 |
| Sin sombras ni jugadores | 67 | 24.813 |

En otra corrida, con 11 jugadores en cámara y 9 Soldados en la sala, el cuadro completo llegó a **444 draw calls y 760.565 triángulos**.

### Pistas para confirmar, por impacto esperado

| # | Pista | Evidencia | Cuidado |
|---|---|---|---|
| 1 | `Soldado1out` tiene **85.879 triángulos** en 10 mallas, contra 2.542 del Humano clásico. Lo usa cerca de la mitad de los bots y además se dibuja en la sombra. | MEDIDO | Niveles de detalle por distancia y una malla simple para la sombra. Conservar huesos y pesos. |
| 2 | El AK en 3ra persona son **28 mallas con 28 materiales y 28 texturas**: 28 draw calls por jugador. | MEDIDO | Unirlas exige un atlas de texturas. Conservar el hueso de la boca del cañón y la alineación con la mano. |
| 3 | El Nemesis son 27 mallas con solo 9 materiales. | MEDIDO | Unir por material conservando el esqueleto. |
| 4 | Los `.gltf` viajan **sin comprimir**: `zombie_enfermeraout.gltf` pesa 12,6 MB y con gzip quedaría en 0,84 MB. Los otros grandes bajan de ~6 MB a ~0,5 MB. | MEDIDO | Evaluar `.glb`, compresión o cabeceras. Los `.bin` y los `.wav` también viajan sin comprimir. |
| 5 | Todo se sirve con `max-age=0, must-revalidate`: cada visita revalida cada archivo. | MEDIDO | Caché larga solo para URLs con versión. `index.html` y `arranque.js` no pueden quedar pegados. |
| 6 | Los modelos traen cientos de animaciones (651 en cada humano, 111 en cada zombie) y después se filtran con `clipsPermitidos`. | MEDIDO | Recortar el archivo ahorra descarga y lectura. Verificar todas las familias de armas y las 9 variantes de mira. |
| 7 | La resolución adaptativa sube solo si el cuadro dura menos de 13 ms. Con un monitor de 60 Hz dura ~16,7 ms, así que **una vez que baja, no vuelve a subir** (`bucle.js`). | LEÍDO | Evitar que suba y baje sin parar. |
| 8 | Cada ajuste de resolución realoca los render targets. Al cruzar PR 1,25 también cambia el MSAA: en ALTO pasa de 2 a 4 muestras **justo cuando el equipo viene lento** (`postproceso.js`). | LEÍDO | Comprobar si produce un tirón. |
| 9 | Hay 11 luces siempre activas (4 puntuales, 4 focos, 2 direccionales, 1 hemisférica) y el Soldado usa `MeshPhysicalMaterial`. | MEDIDO | Costo por píxel. Ver trampa 3. |
| 10 | Se crean objetos por cuadro, por ejemplo `_candidatosSombraZP.push({ … })` en `jugadores-remotos.js`. | LEÍDO | Medir la GC antes de darle prioridad. |
| 11 | Los snapshots se ubican con la hora de llegada, no con la marca de tiempo que ya manda el servidor. | LEÍDO | Podría suavizar el movimiento; tocarlo mal lo empeora. |
| 12 | Aviso en consola `normalScale has value of undefined` (`modelos-perfiles.js`, función del material moderno). | MEDIDO | Error menor y fácil de corregir. |
| 13 | Los editores de armas y manos se cargan para todos los jugadores (~56 KB sin comprimir). | LEÍDO | Cargarlos solo cuando se usan. |

**Errores de seguridad vistos de paso.** Informalos aparte; no los mezcles con rendimiento ni los corrijas sin preguntarme:
- `force_mode` lo puede mandar cualquier jugador.
- El servidor no valida distancia ni línea de visión en `shoot_hit` y `shoot_pellets`.
- `move` no limita la velocidad: acepta cualquier posición dentro de ±10.000.

Esta lista es un comienzo. **No te limites a ella ni la des por cierta sin verificarla.**

## 7. Cómo medir y comprobar

El anexo trae dos scripts ya probados. Guardalos fuera de los repositorios.

- **`banco-servidor.mjs`** simula la sala con reloj y azar fijos. Entrega tiempos por tick y un `hash` de **todo** lo que recibe el cliente. Misma semilla y mismo código dan el mismo hash.
  - Optimización pura del servidor: **el hash tiene que quedar idéntico** en las semillas 1, 2 y 3.
  - Referencia con el servidor `61b2942`, 6.000 ticks y Node 22: semilla 1 `65b322e338e2fb73`, semilla 2 `b4a4f366f97be075`, semilla 3 `d4c823f27341c794`. Con otra versión de Node, generá tu propia referencia.
  - Si cambia, explicá por qué. Alterar el orden de los `Math.random()` también lo cambia.
- **`medir-cliente.cjs`** abre el juego real con 20 bots. Informa draw calls, triángulos, texturas, shaders y errores de consola, y saca una captura.
  - Corre sin placa de video: sirve para **contar** trabajo, no para medir FPS.
  - La cámara y los bots varían entre corridas: compará filas de una misma corrida, o dejá fija la escena.

Preparación (reemplazá `TRABAJO` por tu carpeta temporal):

```bash
mkdir -p TRABAJO/srv TRABAJO/three && cp -r zp-outpost-server/src zp-outpost-server/public zp-outpost-server/wrangler.jsonc TRABAJO/srv/
```
```bash
cd TRABAJO/three && npm init -y && npm i three@0.160.0 wrangler
```
```bash
node TRABAJO/banco-servidor.mjs "$(realpath zp-outpost-server)" 1 6000
```

Para el cliente, dejá estos dos procesos corriendo en segundo plano:

```bash
cd TRABAJO/srv && ../three/node_modules/.bin/wrangler dev --port 8787 --ip 127.0.0.1
```
```bash
cd zp-outpost-client/public && python3 -m http.server 8080 --bind 127.0.0.1
```

Y después medí:

```bash
node TRABAJO/medir-cliente.cjs TRABAJO alto
```

Se trabaja sobre una copia del servidor porque `wrangler dev` crea una carpeta `.wrangler/` y ese repositorio no tiene `.gitignore`. Volvé a copiarlo después de cada cambio del servidor.

Parámetros útiles: `?servidor=ws://127.0.0.1:8787`, `?nolock`, `?calidad=medio|alto|ultra`, `?mapa=zm_fox`. **Sin `?servidor=`, el cliente local se conecta al servidor de producción.**

**Lo que no podés medir ahí** (FPS, tirones y tiempo de GPU) lo mido yo. Dame pasos exactos: qué abrir, qué grabar en la pestaña Performance de Chrome y qué número pasarte.

## 8. Plan de trabajo

### Fase 0: preparación
1. Confirmá que tenés los dos repositorios y mirá el historial reciente: los últimos commits ya corrigieron tirones y explican decisiones.
2. Corré las mediciones de la sección 7 y guardá la línea base.

### Fase 1: auditoría línea por línea, sin tocar código del juego
1. Armá la lista completa de archivos con `git ls-files` y `wc -l`.
2. Leé cada archivo **entero**, por tramos, sin saltear ni quedarte con búsquedas. Varios archivos del cliente tienen líneas muy largas (`efectos.js`, `escena-mundo.js`, `robots-oleadas.js`): verificá que la herramienta no te las corte.
3. Orden sugerido:
   - Camino de cada cuadro: `bucle.js`, `jugadores-remotos.js`, `modelos-skins.js`, `jugador-disparo.js`, `efectos.js`, `postproceso.js`, `atmosfera.js`, `granadas.js`, `linternas-remotas.js`, `espectador.js`, armas y manos, HUD.
   - Red: `mensajes.js`, `jugadores-red.js`, `conexion.js`, `envio.js`.
   - Carga y mapas: `arranque.js`, `arranque-juego.js`, `reparar-animaciones.js`, `modelos-perfiles.js`, `js/mapas/*`, audio.
   - Servidor: `index.js`, `cerebro-bots.js`, `navegacion.js`, `colision-bsp.js`, `granadas.js`, `config.js`, `modes/*`, `reglas.js`.
   - Lo que quede: interfaz, editores, CSS, HTML, `wrangler.jsonc` y `herramientas/`.
4. No hace falta leer datos generados (`src/bots/mapa-*.js`, `sonidos-embebidos.js`, modelos, `.bsp`): revisá su formato, tamaño y uso.
5. **Guardá el avance en `AUDITORIA-RENDIMIENTO.md` después de cada archivo.** Son unas 30.000 líneas y el contexto se va a resumir más de una vez. Incluí una tabla de cobertura: archivo, líneas, leído hasta, hallazgos.

En cada archivo buscá:
- **Por cuadro o por tick:** asignaciones, `traverse`, `sort`/`filter`/`map`, búsquedas repetidas, rayos, escrituras al DOM, matrices recalculadas.
- **GPU:** draw calls, triángulos, materiales duplicados, transparencias superpuestas, sombras, tamaño y formato de texturas, `needsUpdate` de más.
- **Tirones:** shaders o texturas que se crean en partida, picos de GC, decodificación de audio, realocación de buffers.
- **Fugas:** temporizadores, listeners, `Map` que crecen, geometrías, materiales, esqueletos, mixers y nodos de audio sin liberar tras varias rondas o reconexiones.
- **Errores:** `NaN`, división por cero, dependencia de los FPS, condiciones de carrera al reconectar o cambiar de rol, IDs reutilizados, estados que no se reinician entre rondas, código inalcanzable.
- **Servidor:** picos por tick, `JSON.stringify` evitables, mensajes redundantes, excepciones tragadas.

Formato de cada hallazgo:

| ID | Archivo:línea | Qué pasa y cuándo | Evidencia | Impacto | Riesgo | Propuesta | Cómo se comprueba |
|---|---|---|---|---|---|---|---|

**Entregá el informe y frená.** Primero un resumen de 10 líneas, después el plan por lotes ordenado por impacto alto y riesgo bajo. Separá rendimiento, errores y seguridad. Esperá mi visto bueno.

### Fase 2: aplicar por lotes
Por cada cambio aprobado:
1. Medí antes.
2. Hacé el cambio mínimo.
3. Medí después y pasá la lista de la sección 9.
4. Commit con los números en el mensaje. Si falla algo o no mejora, revertí y anotalo.

Al cerrar cada lote, decime qué cambió, los números y qué tengo que probar yo jugando.

### Fase 3: cierre
Tabla final antes/después, lo descartado y por qué, lo pendiente y cómo volver atrás cada cambio.

## 9. Lista de "no rompí nada"

- [ ] `node --check` pasa en cada `.js` modificado.
- [ ] Hash del banco idéntico en las semillas 1, 2 y 3, si el cambio del servidor es solo de rendimiento.
- [ ] El cliente llega a INGRESAR y entra con 20 bots, sin errores nuevos en consola.
- [ ] Probado en MEDIO, ALTO y ULTRA, y en el mapa `zm_outpost`. Si tocaste mapas o colisión, también en `zm_fox` y `zm_fox_v2`.
- [ ] Ronda completa de Infección y de Nemesis: cuenta regresiva, infección, respawn, final y ronda siguiente.
- [ ] Humano: AK, Deagle, escopeta, recarga, mira, granadas de fuego y hielo, linterna.
- [ ] Zombie y Nemesis: garra, visión nocturna, bazooka, congelado y quemado.
- [ ] Remotos: caminar, agacharse, saltar, apuntar arriba y abajo, morir y revivir.
- [ ] Espectador, tabla de jugadores, menú de equipo, pausa, cambio de pestaña y reconexión.
- [ ] Texturas, geometrías y memoria estables después de varias rondas.
- [ ] Capturas comparadas si el cambio puede verse.
- [ ] `VERSION_ARCHIVOS` actualizado si cambió el cliente.

Lo que no puedas probar, marcalo como **no probado**. No lo des por bueno.

## 10. Empezá así

Confirmá en pocas líneas que entendiste el objetivo y las reglas, comprobá el acceso a los dos repositorios, corré la fase 0 y seguí con la fase 1 sin pedirme permiso para leer. Preguntame solo si algo te bloquea.

---

## Anexo A: `banco-servidor.mjs`

Uso: `node banco-servidor.mjs RUTA_ABSOLUTA_DEL_SERVIDOR [semilla] [ticks]` (Node 22.15 o superior).

```js
// Corre la sala real en Node con 20 bots y un jugador simulado, sin red, con reloj y azar fijos
import { registerHooks } from "node:module";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";

const [ruta, semillaTxt = "1", ticksTxt = "6000"] = process.argv.slice(2);
registerHooks({
  resolve(id, ctx, sig) {
    if (id === "cloudflare:workers") {
      return { url: "data:text/javascript,export class DurableObject{constructor(c,e){this.ctx=c;this.env=e}}", shortCircuit: true };
    }
    return sig(id, ctx);
  },
  load(url, ctx, sig) {
    return sig(url, url.startsWith("file:") && url.endsWith(".js") ? { ...ctx, format: "module" } : ctx);
  }
});

const escribir = console.log;
let errores = 0;
console.log = () => {};
console.error = (...a) => { if (++errores <= 3) escribir("ERROR", ...a); };
let reloj = 1800000000000;
Date.now = () => reloj;
let s = Number(semillaTxt);
Math.random = () => {
  s = (s + 0x6D2B79F5) | 0;
  let x = Math.imul(s ^ (s >>> 15), 1 | s);
  x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
};

const { ZombieRoom } = await import(pathToFileURL(ruta + "/src/index.js").href);
const sala = new ZombieRoom({}, {});
const hash = createHash("sha256");
const tipos = {};
let bytes = 0, mensajes = 0;
sala.socketsReales.add({
  send(d) {
    const esTexto = typeof d === "string";
    const tam = esTexto ? d.length : d.byteLength;
    const tipo = esTexto ? JSON.parse(d).type : "snapshot_binario";
    hash.update(esTexto ? d : Buffer.from(d.buffer, d.byteOffset, d.byteLength));
    bytes += tam; mensajes++;
    tipos[tipo] = (tipos[tipo] || 0) + tam;
  }
});
sala.bots.navegacion();
sala.bots.asegurarBots(20, () => sala.crearJugadorBase("human"));

const n = Number(ticksTxt), dur = new Float64Array(n);
for (let i = 0; i < n; i++) {
  reloj += 50;
  if (i % 20 === 0) sala.tickRonda();
  const t = performance.now();
  sala.emitirSnapshotMovimientos();
  dur[i] = performance.now() - t;
}
const orden = dur.slice(Math.min(200, n >> 1)).sort();
const pct = (p) => +orden[Math.min(orden.length - 1, Math.floor(orden.length * p))].toFixed(3);
escribir(JSON.stringify({
  semilla: Number(semillaTxt), ticks: n, hash: hash.digest("hex").slice(0, 16), errores,
  mediaMs: +(orden.reduce((a, b) => a + b, 0) / orden.length).toFixed(3),
  p50: pct(0.5), p95: pct(0.95), p99: pct(0.99), max: pct(1),
  rondas: sala.roundNumber, puntaje: sala.roundScore,
  KBporSeg: +(bytes / 1024 / (n * 0.05)).toFixed(2), mensajesPorSeg: +(mensajes / (n * 0.05)).toFixed(1)
}));
escribir("Bytes por tipo:", JSON.stringify(Object.fromEntries(Object.entries(tipos).sort((a, b) => b[1] - a[1]))));
```

## Anexo B: `medir-cliente.cjs`

Uso: `node medir-cliente.cjs TRABAJO [medio|alto|ultra]`. Necesita Playwright con Chromium, y `three@0.160.0` instalado en `TRABAJO/three`.

```js
// Abre el juego local con 20 bots y cuenta lo que se dibuja en UN cuadro, desglosado
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const trabajo = path.resolve(process.argv[2]);
const calidad = process.argv[3] || "alto";
const CDN = "https://cdn.jsdelivr.net/npm/three@0.160.0/";

(async () => {
  const navegador = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  try {
    const pag = await navegador.newPage({ viewport: { width: 640, height: 360 } });
    const avisos = new Set();
    pag.on("console", (m) => { if (["error", "warning"].includes(m.type())) avisos.add(`${m.type()}: ${m.text().slice(0, 200)}`); });
    pag.on("pageerror", (e) => avisos.add("EXCEPCIÓN: " + e.message));
    await pag.route(CDN + "**", (r) => r.fulfill({
      body: fs.readFileSync(path.join(trabajo, "three/node_modules/three", r.request().url().slice(CDN.length))),
      contentType: "text/javascript", headers: { "access-control-allow-origin": "*" }
    }));
    const t0 = Date.now();
    await pag.goto(`http://127.0.0.1:8080/?servidor=ws://127.0.0.1:8787&nolock&calidad=${calidad}`);
    await pag.waitForFunction(() => window.pantallaCargaZP && window.pantallaCargaZP.estaListo(), null, { timeout: 60000 });
    const cargaSeg = (Date.now() - t0) / 1000;
    await pag.evaluate(() => document.getElementById("go").click());
    await pag.waitForFunction(() => Object.keys(otrosJugadores).length >= 20, null, { timeout: 30000 });
    await pag.waitForTimeout(12000);

    const datos = await pag.evaluate(() => {
      const info = renderer.info;
      const lista = Object.values(otrosJugadores);
      const medir = () => { info.reset(); composer.render(0); return { drawCalls: info.render.calls, triangulos: info.render.triangles }; };
      const sin = (objetos) => {
        const visibles = objetos.filter((o) => o.visible);
        visibles.forEach((o) => { o.visible = false; });
        const r = medir();
        visibles.forEach((o) => { o.visible = true; });
        return r;
      };
      const piezas = [];
      for (const j of lista) {
        const skin = j.userData.skinActiva;
        if (skin) skin.clon.traverse((o) => { if (o.isMesh && !o.isSkinnedMesh) piezas.push(o); });
      }
      const soldados = lista.filter((j) => j.userData.skinActiva && j.userData.skinActiva.perfil.id === "Soldado1out");
      const sombras = renderer.shadowMap.enabled, solSombra = sun.castShadow;
      info.autoReset = false;
      const escena = { completa: medir() };
      // Desde acá todo se mide sin sombras
      renderer.shadowMap.enabled = false; sun.castShadow = false;
      escena.sinSombras = medir();
      escena.sinPiezasDeArmas = sin(piezas);
      escena.sinSoldados = sin(soldados);
      escena.sinJugadores = sin(lista);
      escena.sinMapa = sin([MAPA_ZP.grupo]);
      renderer.shadowMap.enabled = sombras; sun.castShadow = solSombra;
      info.autoReset = true;
      return {
        calidad: CALIDAD_GRAFICA_ZP.nivel, mapa: MAPA_ZP.nombre, fase: faseRondaActualZP,
        jugadores: lista.length, enCamara: lista.filter((j) => j.userData._estabaEnCamara).length, soldados: soldados.length,
        escena, geometrias: info.memory.geometries, texturas: info.memory.textures, shaders: info.programs.length
      };
    });
    console.log(JSON.stringify({ cargaSeg, ...datos }, null, 1));
    console.log("Avisos de consola:\n" + ([...avisos].join("\n") || "ninguno"));
    await pag.screenshot({ path: path.join(trabajo, `captura-${calidad}.png`) });
  } finally {
    await navegador.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
```
