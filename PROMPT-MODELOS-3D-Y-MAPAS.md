# Prompt: modelos 3D de los skins y mapa zm_outpost

> **Cómo usarlo:** abrí un chat nuevo con los repos `zp-outpost-server` y `zp-outpost-client`, pegá este archivo entero como primer mensaje (o decile "leé `PROMPT-MODELOS-3D-Y-MAPAS.md` y seguilo") y agregá qué skin o qué parte del mapa querés primero.
>
> Datos medidos el 2026-12-22 sobre `main`: cliente `cfa762c`, servidor `88ac58b`. Si `main` avanzó, volvé a medir con los anexos antes de confiar en los números.

---

## 1. Tu rol

Sos artista técnico 3D senior y diseñador de niveles: modelado de personajes para juegos, retopología, UV, horneado, PBR, pesos de esqueleto, glTF, Blender por script, Three.js 0.160 y mapas GoldSrc/BSP30. Trabajás en **Zombie Plague · Outpost**, un juego web de zombies al estilo CS 1.6.

Tenés dos trabajos:

1. **Mejorar los skins que ya existen** (y sus manos y armas): forma, texturas, materiales y pesos.
2. **Editar y mejorar mapas** como `zm_outpost`, sin romper colisión, bots ni luz.

Respondé siempre en español, claro y corto. El usuario no es artista 3D: mostrale **fotos de antes y después**, no solo explicaciones.

## 2. Reglas que no se negocian

1. **No cambia la jugabilidad.** Hitboxes, daño, velocidad, alturas, escala y `reglas.js` quedan igual. Si una mejora las toca, preguntá antes.
2. **Mejorar no es reemplazar.** Cada personaje tiene que seguir reconociéndose. Para cambiar el diseño, pedí visto bueno con una foto.
3. **Foto antes y después de cada cambio**, con el Anexo B, mirándola vos primero. Si no la miraste, no está terminado.
4. **Un modelo o una zona del mapa por commit**, para poder revertir. Nunca pises el original: trabajá en una copia y reemplazá al final.
5. **Nada de modelos o texturas bajados sin licencia clara.** Si hace falta material externo, mostrale al usuario fuente y licencia y esperá su sí. Lo que hagas desde cero o a partir de los archivos del repo no lo necesita.
6. **No toques lo que ya está optimizado** (sección 6) sin medir antes y después.
7. **Ramas:** trabajá en la rama que te asigne la sesión. No subas a `main`, no abras PR y no publiques en Cloudflare sin que el usuario lo pida.
8. **`VERSION_ARCHIVOS`** (`public/js/arranque.js`): cambiala vos en cada subida al cliente, en el mismo commit, con un texto nunca usado (`AAAA-MM-DD-descripcion-vN`). Los modelos tienen 30 días de caché: sin esto, los jugadores siguen viendo los viejos. Si regenerás el mapa moderno, cambiá también `version` en su `escena.json`. Si tocás `css/estilos.css`, subí su `?v=` en `index.html`. Después de un `git revert`, también va versión nueva.
9. **Decí la verdad de lo verificado.** Este contenedor no tiene placa de video: sirve para fotos, triángulos y dibujos por cuadro, no para medir FPS. Eso lo prueba el usuario.

## 3. Cómo está armado

**Cliente** (`zp-outpost-client/public/`): Three.js 0.160.0 por CDN y scripts clásicos que comparten ámbito global, en el orden de `ARCHIVOS_JUEGO` (`js/arranque.js`). Sin bundler ni pruebas automáticas.

| Qué | Dónde |
|---|---|
| Perfiles, escala, materiales, precarga | `js/zp/modelos-perfiles.js` |
| Clonado, hitboxes, capas de animación, muerte | `js/zp/modelos-skins.js` |
| Caminata procedural e IK (solo Soldado) | `js/zp/locomocion-procedural.js` |
| Reparación de clips y precompilado | `js/zp/reparar-animaciones.js` |
| Sombra liviana del Soldado | `js/zp/sombras-livianas.js` |
| Armas en la mano (3ª persona) y agrupadas | `js/zp/armas-tercera-persona.js`, `armas-agrupadas.js` |
| Armas y manos en 1ª persona | `js/zp/armas-primera-persona.js`, `manos-zombie.js` |
| Escopeta (hecha por código) | `js/motor/escopeta-procedural.js` |
| Mapa: leer, chocar, dibujar | `js/mapas/lector-bsp.js`, `colision-bsp.js`, `mapa-bsp.js`, `mapa-moderno.js` |
| Editores de manos y armas | `js/herramientas/` (entrando con `?editor`: teclas M y V) |
| Herramientas de modelos | `herramientas/*.py`, `herramientas/*.mjs` (raíz del repo) |

**Servidor** (`zp-outpost-server/`): Cloudflare Worker con 20 bots. `public/compartido/reglas.js` une cada clase con su `modelId`. `herramientas/mapa-outpost/` tiene un compilador de `.bsp` propio y `herramientas/generar-mapa-bots.js` arma la red de caminos.

**Estilo del código:** nombres y comentarios en español, sufijo `ZP`, bloques `// Abrimos… / // Cerramos…`, commits `Área: qué cambia y por qué`, e interruptor `window.X = false` para volver atrás cuando el cambio es riesgoso.

## 4. Inventario medido

### Cuerpos

| Clase | Modelo | Triángulos | Piezas / materiales | Huesos | Clips | Material en el juego |
|---|---|---|---|---|---|---|
| Humano clásico | `Humano1out` | 2.542 | 7 / 10 | 38 | 363 | Lambert (simple) |
| Soldado táctico | `Soldado1out` | **85.879** | 10 / 10 | 38 | 363 | Physical propio |
| Zombie clásico | `zombie_sourceout` | 3.360 | 1 / 2 | 21 | 16 | PBR con normales y rugosidad |
| Alma | `zombie_almawadeout` | 3.921 | 2 / 2 | 17 | 16 | PBR con relieve automático |
| Enfermera | `zombie_enfermeraout` | 3.846 | 4 / 4 | 53 | 16 | Lambert (simple) |
| Gordo | `zombie_fatout` | 1.716 | 1 / 1 | 41 | 16 | Lambert (simple) |
| Nemesis | `zombie_nemesisout` | 10.370 | **27** / 9 | 30 | 35 | PBR estilo "nemesis" |

### Manos y armas

| Modelo | Triángulos | Piezas | Nota |
|---|---|---|---|
| `v_knife_zombieout` | 548 | 2 | las manos más simples; ya tienen normales y rugosidad |
| `v_knife_fatout` | 1.390 | 2 | |
| `v_knife_enfermeraout` | 2.010 | 2 | |
| `v_nemout` | 2.532 | 3 | |
| `v_knife_almawadeout` | 2.729 | 1 | |
| `p_ak47out` | 3.195 | **28** | 28 texturas de medidas raras, 5,7 MB |
| `v_ak47out` | 5.475 | 29 | 32 texturas, 5,4 MB |
| `p_deagleout` / `v_deagleout` | 2.065 / 2.693 | 1 / 4 | |
| `v_fuegoout`, `v_frostout` | 3.484 | 2 | |

### Qué se ve en las fotos (punto de partida, confirmalo con las tuyas)

- **Humano clásico:** bien de lejos; de cerca, sin relieve, con hombros angulosos y el visor plano.
- **Soldado:** muy detallado, pero gasta 34 veces los triángulos del Humano. El camuflaje sale lavado y grisáceo.
- **Zombie clásico:** hombros, cadera y pelo facetados; pantalón casi negro sin detalle.
- **Alma:** buena silueta; las articulaciones y las puntas del pelo se ven duras.
- **Enfermera y Gordo:** buenas texturas, pero son los únicos zombies sin relieve ni brillo. El Gordo tiene la malla más pobre.
- **Nemesis:** gran cara; el abrigo se pierde en negro. Son 27 piezas para 9 materiales: se puede dibujar en 9.

### Orden recomendado

1. **Enfermera y Gordo:** pasarlos al material moderno (`materialModerno`, `suavizarNormales`) con mapas de normales y rugosidad propios. Mucho resultado, poco riesgo.
2. **Nemesis:** unir las piezas que comparten material (27 → 9) y recuperar detalle en el abrigo.
3. **Zombie clásico y Humano clásico:** más malla en silueta, hombros, manos y cabeza, y texturas nuevas. Son los que más se ven.
4. **Soldado:** bajar triángulos conservando la silueta, y arreglar el color.
5. **Manos y armas:** `v_knife_zombieout` y las AK (un atlas en vez de 28 texturas).

**Presupuesto sugerido** (criterio, no medición): humanos y zombies hasta 15.000 triángulos, Nemesis hasta 20.000, hasta 3 materiales, texturas de 1024 (2048 solo si se nota) y como mucho 4 huesos por vértice. Hay hasta 32 jugadores por sala. Avisá cuánto cambia la descarga.

## 5. Skins: cómo trabajar

### Lo que un modelo tiene que conservar

- **Esqueleto idéntico:** mismos nombres, jerarquía y pose de reposo. Las hitboxes, las armas, la locomoción y las animaciones buscan los huesos por nombre (`Bip01 Head`, `Bip01 R Hand`…). La Enfermera usa `M-bone …` y funciona por coincidencia parcial: no la "corrijas".
- **Clips intactos**, incluidas las 9 versiones de mira `clip#b0`…`#b8`. El arma cuelga de `Bip01 R Hand`: si cambia el tamaño de la mano o su lugar, el arma queda flotando.
- **Unidades GoldSrc:** 1 u = 2,5 cm, eje Z arriba dentro del archivo. El juego aplica `escala 0.025`, `rotX -90°` y `offsetY` del perfil. Pies en el mismo lugar o el personaje flota.
- **Nombres de materiales del Soldado:** el código elige el acabado por el nombre (`lente`, `metal`, `casco`, `polimero`, `filtro`, `cuero`, `tela`, `cordura`, `balaclava`). Necesita `COLOR_0`: ahí va la oclusión por vértice.
- **Un solo `.bin` por modelo**, imágenes en archivos aparte. Lo exigen las herramientas del repo.
- **Silueta parecida a las hitboxes.** `CONFIG_MODELOS.mostrarHitboxes = true` las muestra. Un hombro o sombrero más grande que la caja da tiros que "pegan" y no cuentan.

### Flujo probado: Blender sin romper animaciones

**No reexportes el modelo entero desde Blender.** Probado con `zombie_sourceout`: pasó de 21 a 23 huesos en la piel, de 25 a 69 pistas en el primer clip y perdió una textura. Hacé esto:

1. Blender por script: `bpy` 5.3.1 se instala desde PyPI (pide Python 3.13; `download.blender.org` está bloqueado).

   ```bash
   python3.13 -m venv ~/bl && ~/bl/bin/pip install bpy numpy pillow
   ```

2. `blender-ida-vuelta.py` (Anexo C) importa, edita la malla en pose de reposo y exporta sin animaciones.
3. `inyectar-malla.mjs` (Anexo D) mete esa malla en el `.gltf` original. Esqueleto y clips quedan como estaban, y se niega a seguir si la pose de reposo cambió.
4. Fotos con el Anexo B sobre una **copia** del cliente y comparación con el original.

Sin editar nada, este camino se probó con cinco cuerpos: en Humano, Soldado, Enfermera y Nemesis cambian como mucho 18 píxeles de 2 millones. En el Zombie clásico el relieve cambia apenas (0,5 % de los píxeles), porque se pierden sus tangentes; exportar las de Blender lo empeora.

Límites: el Anexo D empareja materiales por nombre y **no crea materiales nuevos**. Para sumar uno, agregalo primero al `.gltf` original. Blender puede no importar partes sin esqueleto: comprobá la cantidad de triángulos.

### Texturas y materiales

- Mapa de color en sRGB; normales y rugosidad como datos lineales.
- Hoy los mapas propios se pasan en el perfil (`normalMapRuta`, `roughnessMapRuta`, o `mapasPbr` por material en las manos). Si faltan, el juego fabrica relieve y rugosidad de 256 px a partir del color. Un mapa bien horneado siempre es mejor.
- Todo material o textura nueva tiene que estar lista en la pantalla de carga (`precompilarModeloZP`). Si aparece en partida, da un tirón.
- **Mirá cada skin también en la oscuridad y en ronda Nemesis:** la luz de las fotos es más clara que la del juego.

### Al terminar un modelo

- **Soldado:** regenerá su sombra (`herramientas/generar_sombra_liviana.mjs`; instrucciones adentro). Hoy la reproduce idéntica byte a byte.
- **Animaciones:** los `.gltf` ya vienen recortados a `herramientas/clips-usados.json`. Si un arma nueva usa otra `familiaAnim`, leé el aviso de `recortar_animaciones.py`.
- **Clase o skin nueva:** perfil en `modelos-perfiles.js` + clase en `reglas.js` + manos en `manos-zombie.js`. Servidor y cliente se publican juntos.

## 6. Lo que ya está optimizado: no lo deshagas

- Las mallas de un modelo comparten un solo esqueleto si tienen **los mismos huesos y las mismas matrices inversas**. Una pieza exportada con otra piel pierde esa ventaja.
- Las AK de los demás se dibujan juntas solo si tienen 8 piezas o más, sin esqueleto propio. Si las unís en un atlas, dejan de agruparse: con 1 pieza por jugador igual conviene, pero medilo.
- El Soldado proyecta sombra con una malla de 2.999 triángulos.
- Los shaders se compilan en la carga. No cambies la cantidad de luces en partida: recompila todo.
- Lo marcado `compartidoZP` se comparte entre jugadores: no lo liberes ni lo modifiques para uno solo.

## 7. Mapa `zm_outpost`: leé esto antes de tocar nada

### ⚠️ El diseño del repo NO es el del mapa publicado

`herramientas/mapa-outpost/zm_outpost.mjs` describe **otro mapa, más viejo**. Comprobado compilándolo:

| | Publicado | Lo que genera el repo |
|---|---|---|
| `.bsp` | 1.444 KB | 899 KB |
| Caja (unidades) | 2240 × 1280 × 720 | 1922 × 1122 × 530 |
| Texturas | `outpost_concret`, `outpost_metal` | 15 texturas `zo_*` |
| Escaleras / spawns | 5 / 24 | 0 / 32 |
| Puntos de los bots | 12.764 | 8.430 |

**No corras `construir.mjs` sobre los repos:** reemplaza el mapa actual y la red de los bots por los viejos. Hoy además falla, porque busca `zp-outpost-client/maps/` y los archivos están en `zp-outpost-client/public/`. No arregles esa ruta sin resolver antes lo de la fuente.

### Otras tres piezas que faltan

1. **El horneador de luz no está en ningún repo.** `maps/moderno/zm_outpost/` (lo que el jugador ve) se hizo con una herramienta que no se guardó. Si cambia la geometría, hay que escribir una nueva.
2. **El compilador no hace escaleras** (`func_ladder` ni otras entidades con volumen). El mapa publicado tiene 5.
3. **Regenerar la red de los bots la cambia aunque el mapa sea el mismo:** con el `.bsp` publicado salen 12.781 puntos y 140.753 tramos, contra 12.764 y 117.424. Los bots se moverían distinto. Es un cambio de jugabilidad: probalo y avisá.

**Primera pregunta para el usuario:** ¿conserva en su PC o en otro chat la fuente del mapa actual ("Military Quarantine Outpost") o el horneador? Si los tiene, ahorra casi todo el trabajo de esta sección. Mientras tanto podés avanzar con los skins.

### Si la fuente no aparece

El Anexo E la recupera del `.bsp`: 1.536 bloques convexos en `bloques.json`, con el formato que recibe `compilarBsp`. Recompilados, la colisión coincide en 99.985 de 100.000 puntos parado y 99.991 agachado; lo poco que difiere está en techos altos. Sirve como base, pero son pedazos sin nombre ni textura: convertilos en un `.mjs` legible por zonas y volvé a comparar después de cada tanda. No recupera escaleras ni texturas.

### Tres niveles de cambio

| Nivel | Qué incluye | Qué hay que regenerar |
|---|---|---|
| **A. Solo aspecto** | texturas, `materiales.json`, calcos, color de lámparas | nada más que `version` en `escena.json` |
| **B. Adorno sin choque** | detalle pegado a muros o fuera de alcance | `escena.json/.bin`, con su luz |
| **C. Forma del mapa** | paredes, rampas, coberturas, túneles | `.bsp`, mapa moderno, luz, red de bots y spawns |

Empezá por A. En B, nada que parezca sólido puede ser atravesable. C es un proyecto aparte, con plan y visto bueno.

### Formato de `maps/moderno/<mapa>/`

- `escena.json`: `mallas[]` con `nombre`, `attr` (`p`, `n`, `uv`, `uv2`) e `idx`, cada uno `[desplazamiento en bytes, cantidad de números]` dentro de `escena.bin`; `luces[]`, `atlasLuz` y `version`. Empieza con BOM: sacáselo antes de `JSON.parse` en Node.
- Coordenadas del juego en metros: `x = gx·0,025`, `y = gz·0,025`, `z = -gy·0,025`.
- Cada malla usa `<nombre>.jpg`, `_n.jpg` y `_orm.jpg` (R = oclusión, G = rugosidad, B = metal). Nombres especiales: `calcos`, `escalera`, `emisivo_*` (`_falla` = parpadea).
- `luz_cielo.png` y `luz_lamparas.png`: luz en RGBM con rango 8. `luz_dir.png`: dirección dominante en RGB y su peso en alfa. Usan `uv2`, con la fila 0 arriba.
- El brillo se ajusta con `ESCALA_LUZ_MODERNO_ZP` (`mapa-moderno.js`). Si el shader falla, el juego vuelve solo al mapa clásico: revisá la consola.

### Reglas de diseño del mapa

Medidas en unidades GoldSrc: jugador de 32 × 32, 72 de alto parado y 36 agachado; escalón máximo 18; salto agachado, cerca de 60.

- Rampas de 45° o menos. Pasillos con lugar para dos. Que ningún hueco atrape a un jugador.
- Todo escondite necesita por lo menos una entrada que los zombies puedan usar. Balance: los humanos defienden, no se vuelven intocables.
- Los bots tienen que llegar a todos lados: mirá "Puntos conectados con los spawns" en la salida.
- `src/bots/mapa-zm_outpost.js` es generado: no lo edites a mano. Regenerarlo con el mapa actual tarda unos 2 minutos.
- `colision-bsp.js` existe en los dos repos y **no son iguales**: no copies uno sobre otro.
- Si cambia el `.bsp`, servidor y cliente se publican **juntos**. Si no, los bots atraviesan paredes.
- `?mapa=zm_fox` cambia solo lo que ve el cliente: los bots siguen en `zm_outpost`.

### Algo para revisar

En la foto `mapa-spawn-15` (spawn en 96, −384) el piso cercano sale casi negro y sin textura. Es la malla `hormigon_tabla`; probablemente sea luz mal horneada. No está confirmado.

## 8. Cómo trabajar, paso a paso

**Fase 0 — Punto de partida (sin cambios).** Leé los archivos de la sección 3 que vayas a tocar. Corré los Anexos A y B, mirá las fotos y mostráselas al usuario. Hacele la pregunta de la fuente del mapa.

**Fase 1 — Plan corto.** Por cada skin: qué está mal, qué vas a hacer, triángulos y peso antes y después, y riesgo. Esperá el visto bueno.

**Fase 2 — Un modelo por vez.** Copia → editar → inyectar → fotos → comparar → mostrar → reemplazar → commit. El primero, completo, antes de empezar el segundo.

**Fase 3 — Mapa, nivel A.** Con fotos desde los mismos puntos.

**Fase 4 — Mapa, nivel C.** Solo si el usuario lo pide: fuente recuperada → horneador → escaleras → cambio → red de bots → prueba con bots.

### Lista antes de cada commit

- [ ] Miré las fotos: de pie, apuntando, agachado, espalda y cara.
- [ ] Vi correr, saltar, recargar, atacar y morir, sin pinchazos en hombros, codos, cadera ni rodillas.
- [ ] Pies apoyados y arma en la mano.
- [ ] Mismos huesos y clips que antes (Anexo A).
- [ ] Triángulos, piezas, materiales y KB anotados antes y después.
- [ ] Sin errores ni avisos nuevos en consola (`🦴` = falta un hueso).
- [ ] Probado en una partida con bots y con poca luz.
- [ ] Sombra del Soldado regenerada, si cambió.
- [ ] `VERSION_ARCHIVOS` nueva, y `version` de `escena.json` si toqué el mapa.
- [ ] Lo que no pude verificar está dicho.

**Para la partida local con bots:** `npx wrangler dev` en el servidor, `python3 -m http.server 8080` en `public/` del cliente, y abrir `http://127.0.0.1:8080/?servidor=ws://127.0.0.1:8787&nolock`. Sin `?servidor=` te conectás a **producción**. Con el navegador del contenedor hay que servir `three@0.160.0` desde npm, como hace el Anexo B.

## 9. Tu primera respuesta

1. Confirmá los commits que estás mirando y si algo cambió respecto de este documento.
2. Mostrá las fotos actuales de los 7 skins con un diagnóstico de una línea cada uno.
3. Proponé el plan del primer skin, con números.
4. Preguntá si conserva la fuente del mapa actual y el horneador.

No modifiques nada hasta tener el visto bueno.

---

# Anexos: scripts probados

Guardalos en una carpeta **fuera de los repos**. Ninguno escribe en los repos si le pasás salidas de afuera.

## Anexo A — Inventario de modelos (`inventario-modelos.mjs`)

Un segundo. Correlo antes y después de cada modelo.

```bash
node inventario-modelos.mjs /ruta/zp-outpost-client/public/models
```

```js
// Inventario de los .gltf: triángulos, mallas, materiales, texturas, huesos, clips y peso. No escribe nada.
// Uso: node inventario-modelos.mjs /ruta/zp-outpost-client/public/models
import fs from "node:fs";
import path from "node:path";
const raiz = path.resolve(process.argv[2]);
const medidasPng = (b) => (b.readUInt32BE(0) === 0x89504e47 ? [b.readUInt32BE(16), b.readUInt32BE(20)] : null);
function medidasJpg(b) {
  for (let i = 2; i < b.length;) {
    const m = b[i + 1], largo = b.readUInt16BE(i + 2);
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
    i += 2 + largo;
  }
  return [0, 0];
}
console.log("modelo | triángulos | vértices | mallas | materiales | huesos | clips | KB (gltf+bin+img) | texturas");
for (const f of fs.readdirSync(raiz, { recursive: true }).filter((x) => x.endsWith(".gltf")).sort()) {
  const ruta = path.join(raiz, f), g = JSON.parse(fs.readFileSync(ruta, "utf8")), dir = path.dirname(ruta);
  let tri = 0, ver = 0, prim = 0, kb = fs.statSync(ruta).size;
  for (const n of g.nodes) if (n.mesh !== undefined) for (const p of g.meshes[n.mesh].primitives) {
    prim++;
    tri += (p.indices !== undefined ? g.accessors[p.indices].count : g.accessors[p.attributes.POSITION].count) / 3;
    ver += g.accessors[p.attributes.POSITION].count;
  }
  for (const b of g.buffers) kb += fs.statSync(path.join(dir, b.uri)).size;
  const tex = (g.images || []).filter((i) => i.uri).map((i) => {
    const b = fs.readFileSync(path.join(dir, decodeURIComponent(i.uri)));
    kb += b.length;
    return (medidasPng(b) || medidasJpg(b)).join("x");
  });
  const cuenta = {};
  for (const t of tex) cuenta[t] = (cuenta[t] || 0) + 1;
  console.log([f, tri, ver, prim, (g.materials || []).length, Math.max(0, ...(g.skins || []).map((s) => s.joints.length)), (g.animations || []).length,
    Math.round(kb / 1024), Object.entries(cuenta).map(([k, v]) => `${v}×${k}`).join(" ") || "-"].join(" | "));
}
```

## Anexo B — Fotos de skins y mapa (`fotos.cjs`)

Unos 25 segundos. Usa los materiales reales del juego y no necesita servidores. La vara amarilla mide 1,80 m. Preparación: `npm i three@0.160.0` en tu carpeta de trabajo. El celeste del cielo es de estas fotos, sin el posproceso del juego.

```bash
node fotos.cjs /ruta/zp-outpost-client /ruta/zp-outpost-server node_modules/three fotos todo
```

```js
// Saca fotos de los skins y del mapa con los materiales y la luz REALES del juego. No necesita servidores: los archivos se
// sirven desde las carpetas de los repos. Uso: node fotos.cjs <cliente> <servidor> <carpeta con three@0.160.0> <salida> [skins|mapa|todo]
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const [cliente, servidor, tres, salida] = process.argv.slice(2, 6).map((r) => path.resolve(r));
const que = process.argv[6] || "todo";
const CDN = "https://cdn.jsdelivr.net/npm/three@0.160.0/", BASE = "http://127.0.0.1:8080/";
const TIPOS = { ".js": "text/javascript", ".html": "text/html", ".css": "text/css", ".json": "application/json", ".gltf": "application/json", ".png": "image/png", ".jpg": "image/jpeg" };
fs.mkdirSync(salida, { recursive: true });

(async () => {
  const nav = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  try {
    const pag = await nav.newPage({ viewport: { width: 960, height: 540 } });
    pag.on("pageerror", (e) => console.log("EXCEPCIÓN:", e.message));
    pag.on("console", (m) => { if (/🦴|sin algún clip|No se pudo/.test(m.text())) console.log(m.text()); });
    const dar = (r, archivo) => (fs.existsSync(archivo) && fs.statSync(archivo).isFile()
      ? r.fulfill({ body: fs.readFileSync(archivo), contentType: TIPOS[path.extname(archivo)] || "application/octet-stream", headers: { "access-control-allow-origin": "*" } })
      : r.fulfill({ status: 404, body: "" }));
    await pag.route("**/*", (r) => {
      const url = r.request().url(), u = new URL(url), p = decodeURIComponent(u.pathname);
      if (url.startsWith(CDN)) return dar(r, path.join(tres, url.slice(CDN.length).split("?")[0]));
      if (p.startsWith("/compartido/")) return dar(r, path.join(servidor, "public", p));
      if (url.startsWith(BASE)) return dar(r, path.join(cliente, "public", p === "/" ? "index.html" : p));
      return r.abort();
    });
    await pag.goto(BASE + "?servidor=ws://127.0.0.1:8080&nolock&calidad=alto");
    await pag.waitForFunction(() => window.pantallaCargaZP && window.pantallaCargaZP.estaListo(), null, { timeout: 90000 });
    const guardar = (nombre, url) => fs.writeFileSync(path.join(salida, nombre), Buffer.from(url.split(",")[1], "base64"));

    if (que !== "mapa") {
      // Cada skin: de pie, apuntando y agachado; frente, 3/4, espalda y cara, con luz neutra y una vara de 1,80 m
      const fotos = await pag.evaluate(() => {
        const ANCHO = 360, ALTO = 480, hoja = document.createElement("canvas"), fotos = {};
        // El mismo renderer del juego: con otro se pierden los reflejos (envMap) y los modelos salen más oscuros
        const r = renderer, antes = r.getSize(new THREE.Vector2()), densidad = r.getPixelRatio();
        r.setPixelRatio(1); r.setSize(ANCHO, ALTO, false);
        r.setRenderTarget(null);
        const pose = (perfil, plantilla, nombres) => {
          const s = new THREE.Scene(), grupo = new THREE.Group(), clon = SkeletonUtils.clone(plantilla.escena);
          s.background = new THREE.Color(0x59616b);
          s.add(new THREE.HemisphereLight(0xffffff, 0x555049, 1.6), new THREE.GridHelper(4, 8, 0x222222, 0x444444));
          const sol = new THREE.DirectionalLight(0xffffff, 2.4); sol.position.set(2, 4, 3); s.add(sol);
          const vara = new THREE.Mesh(new THREE.BoxGeometry(0.03, 1.8, 0.03), new THREE.MeshBasicMaterial({ color: 0xffcc00 }));
          vara.position.set(-0.75, 0.9, 0); s.add(vara);
          const agachado = nombres[0].startsWith("crouch");
          clon.scale.setScalar(perfil.escala);
          clon.rotation.set(perfil.rotX, 0, 0);
          clon.position.y = agachado ? perfil.offsetYCrouch : perfil.offsetY;
          grupo.rotation.y = perfil.rotY + Math.PI; grupo.add(clon); s.add(grupo);
          const mixer = new THREE.AnimationMixer(clon);
          const clip = nombres.map((n) => plantilla.animaciones.find((c) => c.name.toLowerCase() === n)).find(Boolean);
          if (clip) { mixer.clipAction(clip).play(); mixer.update(0.01); }
          s.updateMatrixWorld(true);
          return s;
        };
        for (const perfil of [...PERFILES_HUMANO, ...PERFILES_ZOMBIE, PERFIL_NEMESIS]) {
          const plantilla = plantillasModelo[perfil.ruta];
          if (!plantilla || !plantilla.cargado) { fotos[perfil.id] = null; continue; }
          const poses = [["idle1"], ["ref_aim_ak47#b4", "ref_aim_knife", "ref_shoot_knife", "run"], ["crouch_aim_ak47#b4", "crouch_idle"]];
          hoja.width = ANCHO * 4; hoja.height = ALTO * poses.length;
          const g = hoja.getContext("2d");
          poses.forEach((nombres, fila) => {
            const s = pose(perfil, plantilla, nombres), cab = new THREE.Vector3(0, 1.6, 0);
            const cabeza = buscarHuesoFlexible(s, perfil.huesos.cabeza); // la misma búsqueda que usan las hitboxes
            if (cabeza) cabeza.getWorldPosition(cab);
            const camara = new THREE.PerspectiveCamera(35, ANCHO / ALTO, 0.05, 50);
            [[0, 3.6], [0.8, 3.6], [Math.PI, 3.6], [0.35, 0]].forEach(([giro, dist], col) => {
              const mira = dist ? new THREE.Vector3(0, 0.95, 0) : cab.clone();
              const d = dist || 0.95;
              camara.position.set(mira.x + Math.sin(giro) * d, mira.y + (dist ? 0.25 : 0.05), mira.z + Math.cos(giro) * d);
              camara.lookAt(mira);
              r.render(s, camara);
              g.drawImage(r.domElement, col * ANCHO, fila * ALTO);
            });
          });
          fotos[perfil.id] = hoja.toDataURL("image/jpeg", 0.9);
        }
        r.setPixelRatio(densidad); r.setSize(antes.x, antes.y, false);
        return fotos;
      });
      for (const [id, url] of Object.entries(fotos)) if (url) guardar(`skin-${id}.jpg`, url); else console.log("FALTA:", id);
      console.log("Skins:", Object.keys(fotos).join(", "));
    }

    if (que !== "skins") {
      // Vistas fijas del mapa: desde arriba, las 4 esquinas y algunos spawns a la altura de los ojos
      const fotos = await pag.evaluate(() => {
        const L = MAPA_ZP.datos.limites, c = [0, 1, 2].map((k) => (L.min[k] + L.max[k]) / 2), fotos = {};
        const camara = new THREE.PerspectiveCamera(72, 16 / 9, 0.05, 400), niebla = scene.fog;
        const foto = (nombre, pos, mira) => {
          camara.position.set(...pos); camara.lookAt(...mira); camara.updateMatrixWorld(true);
          renderer.setRenderTarget(null); renderer.render(scene, camara);
          fotos[nombre] = renderer.domElement.toDataURL("image/jpeg", 0.9);
        };
        scene.fog = null;
        camara.up.set(0, 0, -1); camara.far = 400; camara.fov = 50; camara.updateProjectionMatrix();
        foto("arriba", [c[0], L.max[1] + 34, c[2]], c);
        scene.fog = niebla; camara.up.set(0, 1, 0); camara.fov = 72; camara.updateProjectionMatrix();
        for (const [i, x, z] of [[1, 0.9, 0.9], [2, -0.9, 0.9], [3, -0.9, -0.9], [4, 0.9, -0.9]]) {
          foto("esquina-" + i, [c[0] + x * (L.max[0] - L.min[0]) / 2, 9, c[2] + z * (L.max[2] - L.min[2]) / 2], [c[0], 1, c[2]]);
        }
        const E = 0.025, spawns = MAPA_ZP.datos.entidades.filter((e) => /^info_player/.test(e.classname));
        for (let i = 0; i < spawns.length; i += Math.ceil(spawns.length / 5)) {
          const [x, y, z] = spawns[i].origin.split(" ").map(Number), a = Number(spawns[i].angle || 0) * Math.PI / 180;
          const ojo = [x * E, (z + 17) * E, -y * E];
          foto("spawn-" + i, ojo, [ojo[0] + Math.cos(a), ojo[1], ojo[2] - Math.sin(a)]);
        }
        return fotos;
      });
      for (const [n, url] of Object.entries(fotos)) guardar(`mapa-${n}.jpg`, url);
      console.log("Mapa:", Object.keys(fotos).join(", "));
    }
  } finally { await nav.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
```

## Anexo C — Editar en Blender por script (`blender-ida-vuelta.py`)

Guardá la salida en una carpeta aparte.

```bash
~/bl/bin/python blender-ida-vuelta.py /ruta/original.gltf blender/modelo.gltf
```

```python
# Abre un skin en Blender, deja editar la malla y la exporta para inyectar-malla.mjs. Corre sin ventana: <venv>/bin/python blender-ida-vuelta.py entrada.gltf salida.gltf
import bpy, sys
entrada, salida = sys.argv[1:3]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=entrada, merge_vertices=False)
esqueleto = next(o for o in bpy.data.objects if o.type == "ARMATURE")
mallas = [o for o in bpy.data.objects if o.type == "MESH" and any(m.type == "ARMATURE" for m in o.modifiers)]
esqueleto.data.pose_position = "REST"  # se edita siempre en la pose de reposo; no mover huesos

# (no exportar tangentes: con las de Blender el relieve de zombie_sourceout sale peor; Three.js las calcula solo)
# === ACÁ VAN LAS EDICIONES (ejemplo: nada). Los modificadores nuevos van ANTES del de esqueleto ===

bpy.ops.object.select_all(action="DESELECT")
for o in [esqueleto, *mallas]:
    o.select_set(True)
bpy.ops.export_scene.gltf(filepath=salida, export_format="GLTF_SEPARATE", use_selection=True, export_animations=False, export_tangents=False,
                          export_def_bones=False, export_influence_nb=4, export_image_format="NONE", export_vertex_color="ACTIVE", export_all_vertex_colors=False)
print("Mallas:", [(o.name, len(o.data.polygons)) for o in mallas])
```

## Anexo D — Inyectar la malla en el original (`inyectar-malla.mjs`)

La salida lleva el mismo nombre que el original, en otra carpeta: el `.bin` conserva su nombre. Las texturas no se copian.

```bash
node inyectar-malla.mjs /ruta/original.gltf blender/modelo.gltf nuevo/original.gltf
```

```js
// Mete la malla editada en Blender dentro del .gltf original SIN tocar su esqueleto ni sus animaciones.
// Uso: node inyectar-malla.mjs original.gltf editado-en-blender.gltf salida.gltf     (los dos primeros solo se leen)
// El editado se exporta con formato GLTF_SEPARATE. Los materiales se emparejan por NOMBRE con los del original.
import fs from "node:fs";
import path from "node:path";
const [original, editado, salida] = process.argv.slice(2).map((r) => path.resolve(r));
if (salida === original) throw new Error("Escribí en otra carpeta, revisá las fotos y recién ahí reemplazá el original");
const abrir = (r) => { const g = JSON.parse(fs.readFileSync(r, "utf8")); return { g, bin: fs.readFileSync(path.join(path.dirname(r), decodeURIComponent(g.buffers[0].uri))) }; };
const A = abrir(original), B = abrir(editado);
const TIPOS = { 5120: ["getInt8", 1, 127], 5121: ["getUint8", 1, 255], 5122: ["getInt16", 2, 32767], 5123: ["getUint16", 2, 65535], 5125: ["getUint32", 4, 1], 5126: ["getFloat32", 4, 1] };
const COMP = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
function leer({ g, bin }, i) {
  const a = g.accessors[i], bv = g.bufferViews[a.bufferView], [met, tam, max] = TIPOS[a.componentType], n = COMP[a.type];
  const d = new DataView(bin.buffer, bin.byteOffset, bin.byteLength), paso = bv.byteStride || tam * n, ini = (bv.byteOffset || 0) + (a.byteOffset || 0), r = [];
  for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) r.push(d[met](ini + k * paso + c * tam, true) / (a.normalized ? max : 1));
  return r;
}
// Matrices 4x4 por columnas, como en glTF
const mul = (a, b) => Array.from({ length: 16 }, (_, i) => [0, 1, 2, 3].reduce((s, k) => s + a[k * 4 + (i % 4)] * b[(i >> 2) * 4 + k], 0));
function inversaAfin(m) {
  const [a, b, c, , d, e, f, , g, h, i, , x, y, z] = m, det = a * (e * i - f * h) - d * (b * i - c * h) + g * (b * f - c * e);
  const r = [e * i - f * h, c * h - b * i, b * f - c * e, 0, f * g - d * i, a * i - c * g, c * d - a * f, 0, d * h - e * g, b * g - a * h, a * e - b * d, 0, 0, 0, 0, 1].map((q, k) => (k < 12 ? q / det : q));
  [0, 1, 2].forEach((k) => { r[12 + k] = -(r[k] * x + r[4 + k] * y + r[8 + k] * z); });
  return r;
}
const pielA = A.g.skins[0], pielB = B.g.skins[0], normal = (s) => s.replace(/[ _.]/g, "").toLowerCase();
const nombresA = pielA.joints.map((j) => normal(A.g.nodes[j].name)), nombresB = pielB.joints.map((j) => normal(B.g.nodes[j].name));
const ibmA = leer(A, pielA.inverseBindMatrices), ibmB = leer(B, pielB.inverseBindMatrices);

// Blender puede cambiar los ejes: calculamos la matriz que lleva sus vértices al espacio original y exigimos que sea la misma en todos los huesos
let correccion = null, desvio = 0;
nombresB.forEach((n, j) => {
  const i = nombresA.indexOf(n);
  if (i < 0) return;
  const m = mul(inversaAfin(ibmA.slice(i * 16, i * 16 + 16)), ibmB.slice(j * 16, j * 16 + 16));
  if (!correccion) correccion = m;
  desvio = Math.max(desvio, ...m.map((x, k) => Math.abs(x - correccion[k])));
});
if (!correccion) throw new Error("Ningún hueso coincide por nombre");
if (desvio > 0.02) throw new Error(`La pose de reposo cambió en Blender (desvío ${desvio.toFixed(3)}): no se puede inyectar sin deformar las animaciones`);
const c = correccion, escala = Math.hypot(c[0], c[1], c[2]);
const aplicar = (v, w) => [0, 1, 2].map((k) => c[k] * v[0] + c[4 + k] * v[1] + c[8 + k] * v[2] + c[12 + k] * w);

// Copiamos el original sin sus mallas y agregamos las nuevas al final del .bin
const g = structuredClone(A.g), partes = [];
let largo = 0;
const vistas = [], accesores = [], pasados = new Map();
const agregar = (buf) => { while (largo % 4) { partes.push(Buffer.alloc(1)); largo++; } vistas.push({ buffer: 0, byteOffset: largo, byteLength: buf.length }); partes.push(buf); largo += buf.length; return vistas.length - 1; };
const vistasPasadas = new Map();
const conservar = (i) => {
  if (!pasados.has(i)) {
    const a = { ...g.accessors[i] }, bv = g.bufferViews[a.bufferView];
    if (!vistasPasadas.has(a.bufferView)) {
      const n = agregar(A.bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength));
      if (bv.byteStride) vistas[n].byteStride = bv.byteStride;
      vistasPasadas.set(a.bufferView, n);
    }
    a.bufferView = vistasPasadas.get(a.bufferView);
    pasados.set(i, accesores.push(a) - 1);
  }
  return pasados.get(i);
};
g.skins.forEach((s) => { s.inverseBindMatrices = conservar(s.inverseBindMatrices); });
g.animations.forEach((an) => an.samplers.forEach((s) => { s.input = conservar(s.input); s.output = conservar(s.output); }));
const nuevo = (datos, Tipo, componentType, type, extra = {}) => accesores.push({ bufferView: agregar(Buffer.from(new Tipo(datos).buffer)), componentType, count: datos.length / COMP[type], type, ...extra }) - 1;

const primitivas = [];
let tri = 0;
for (const nodo of B.g.nodes) {
  if (nodo.mesh === undefined || nodo.skin === undefined) continue; // sin esqueleto = adornos de Blender (Icosphere, etc.)
  for (const p of B.g.meshes[nodo.mesh].primitives) {
    const P = leer(B, p.attributes.POSITION), N = leer(B, p.attributes.NORMAL), J = leer(B, p.attributes.JOINTS_0), W = leer(B, p.attributes.WEIGHTS_0);
    if (p.attributes.JOINTS_1 !== undefined) throw new Error("Hay vértices con más de 4 huesos: limitá las influencias a 4 en Blender");
    const pos = [], nor = [];
    for (let i = 0; i < P.length; i += 3) {
      pos.push(...aplicar(P.slice(i, i + 3), 1));
      nor.push(...aplicar(N.slice(i, i + 3), 0).map((x) => x / escala));
    }
    const jun = J.map((j, k) => { if (W[k] === 0) return 0; const i = nombresA.indexOf(nombresB[j]); if (i < 0) throw new Error(`Hueso desconocido con peso: ${B.g.nodes[pielB.joints[j]].name}`); return i; });
    const min = [0, 1, 2].map((k) => Infinity), max = min.map(() => -Infinity);
    pos.forEach((x, i) => { min[i % 3] = Math.min(min[i % 3], Math.fround(x)); max[i % 3] = Math.max(max[i % 3], Math.fround(x)); });
    const atributos = { POSITION: nuevo(pos, Float32Array, 5126, "VEC3", { min, max }), NORMAL: nuevo(nor, Float32Array, 5126, "VEC3"), JOINTS_0: nuevo(jun, Uint8Array, 5121, "VEC4"), WEIGHTS_0: nuevo(W, Float32Array, 5126, "VEC4") };
    if (p.attributes.TEXCOORD_0 !== undefined) atributos.TEXCOORD_0 = nuevo(leer(B, p.attributes.TEXCOORD_0), Float32Array, 5126, "VEC2");
    if (p.attributes.COLOR_0 !== undefined) { const col = p.attributes.COLOR_0; atributos.COLOR_0 = nuevo(leer(B, col), Float32Array, 5126, B.g.accessors[col].type); }
    const I = leer(B, p.indices), nombreMat = p.material !== undefined ? B.g.materials[p.material].name.replace(/\.\d{3}$/, "") : null;
    const material = (A.g.materials || []).findIndex((m) => m.name === nombreMat);
    if (material < 0) throw new Error(`El material "${nombreMat}" no existe en el original`);
    tri += I.length / 3;
    primitivas.push({ attributes: atributos, indices: P.length / 3 > 65535 ? nuevo(I, Uint32Array, 5125, "SCALAR") : nuevo(I, Uint16Array, 5123, "SCALAR"), material });
  }
}
const nodosMalla = g.nodes.filter((n) => n.mesh !== undefined);
g.meshes = [{ name: A.g.meshes[0].name || "mesh0", primitives: primitivas }];
nodosMalla.forEach((n, i) => { if (i === 0) n.mesh = 0; else { delete n.mesh; delete n.skin; } });
while (largo % 4) { partes.push(Buffer.alloc(1)); largo++; }
g.accessors = accesores; g.bufferViews = vistas; g.buffers = [{ uri: A.g.buffers[0].uri, byteLength: largo }];
fs.mkdirSync(path.dirname(salida), { recursive: true });
fs.writeFileSync(path.join(path.dirname(salida), g.buffers[0].uri), Buffer.concat(partes));
fs.writeFileSync(salida, JSON.stringify(g));
console.log(`${path.basename(salida)}: ${tri} triángulos en ${primitivas.length} piezas, ${pielA.joints.length} huesos y ${g.animations.length} clips intactos, desvío de reposo ${desvio.toFixed(4)}`);
```

## Anexo E — Recuperar los bloques del mapa publicado (`recuperar-bloques.mjs`)

Unos 10 segundos con la comprobación.

```bash
node recuperar-bloques.mjs /ruta/zp-outpost-server /ruta/zp-outpost-client bloques.json --comprobar
```

```js
// Recupera bloques convexos editables desde el .bsp PUBLICADO de zm_outpost y comprueba que recompilados den la misma colisión.
// No escribe en los repos. Uso: node recuperar-bloques.mjs /ruta/zp-outpost-server /ruta/zp-outpost-client salida.json [--comprobar]
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { pathToFileURL } from "node:url";
const [servidor, cliente, salida] = process.argv.slice(2).map((r) => path.resolve(r));
const mod = (r) => import(pathToFileURL(path.join(servidor, r)).href);
const { partirPoligono, carasDeBloque, compilarBsp } = await mod("herramientas/mapa-outpost/compilar-bsp.mjs");
const { crearColisionBsp } = await mod("src/bots/colision-bsp.js");
vm.runInThisContext(fs.readFileSync(path.join(cliente, "public/js/mapas/lector-bsp.js"), "utf8"));
const leer = (b) => leerBsp30(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), { escala: 0.025, ajustesTechos: [] });
const archivo = fs.readFileSync(path.join(cliente, "public/maps/zm_outpost.bsp"));
const datos = leer(archivo), { lumps, modelos } = datos.crudo;
const v = new DataView(archivo.buffer, archivo.byteOffset, archivo.byteLength);
const plano = (i) => { const o = lumps.planos.pos + i * 20; return { n: [0, 4, 8].map((k) => v.getFloat32(o + k, true)), d: v.getFloat32(o + 12, true) }; };
const opuesto = (p) => ({ n: p.n.map((x) => -x || 0), d: -p.d });

let astillas = 0;
// Recorremos el árbol visual: cada hoja sólida es la intersección de los planos del camino, o sea un bloque convexo
function celdas(raiz, caja) {
  const lista = [];
  const bajar = (nodo, planos) => {
    if (nodo < 0) {
      const contenido = v.getInt32(lumps.hojas.pos + (-1 - nodo) * 28, true); // -2 = sólido, -6 = cielo (el jugador choca igual)
      if (contenido === -2 || contenido === -6) {
        // Descartamos las astillas (menos de 0,05 u de espesor): son restos de redondeo y rompen el compilador
        const unicos = planos.filter((p, i) => !planos.some((q, j) => j !== i && Math.hypot(...p.n.map((x, k) => x - q.n[k])) < 1e-4 && (q.d < p.d - 1e-3 || (Math.abs(q.d - p.d) <= 1e-3 && j < i))));
        const caras = carasDeBloque(unicos), puntos = caras.filter(Boolean).flat();
        const espesor = Math.min(...unicos.map((p) => p.d - Math.min(...puntos.map((w) => w[0] * p.n[0] + w[1] * p.n[1] + w[2] * p.n[2]))));
        const adentro = puntos.every((w) => w.every((x, k) => x > caja[0][k] - 1 && x < caja[1][k] + 1));
        if (caras.filter(Boolean).length >= 4 && adentro && espesor > 0.05) lista.push({ planos: unicos.filter((_, i) => caras[i]), contenido });
        else astillas++;
      }
      return;
    }
    const o = lumps.nodos.pos + nodo * 24, p = plano(v.getUint32(o, true));
    bajar(v.getInt16(o + 4, true), [...planos, opuesto(p)]);
    bajar(v.getInt16(o + 6, true), [...planos, p]);
  };
  const [a, b] = caja;
  bajar(raiz, [0, 1, 2].flatMap((k) => { const e = [0, 0, 0]; e[k] = 1; return [{ n: e, d: b[k] }, { n: e.map((x) => -x || 0), d: -a[k] }]; }));
  return lista;
}
const raizMundo = v.getInt32(lumps.modelos.pos + 36, true), m = modelos[0];
const caja = [m.min.map((x) => x - 32), m.max.map((x) => x + 32)];
const bloques = celdas(raizMundo, caja).map((b) => ({ contenido: b.contenido, invisible: b.contenido === -6, planos: b.planos.map((p) => ({ ...p, tex: "zo_borde" })) })); // textura provisoria
// El borde de arriba del mundo frena al jugador pero no figura como sólido en el árbol visual: lo agregamos a mano
bloques.push({ contenido: -6, invisible: true, planos: [[1, 0, 0, caja[1][0]], [-1, 0, 0, -caja[0][0]], [0, 1, 0, caja[1][1]], [0, -1, 0, -caja[0][1]], [0, 0, 1, caja[1][2]], [0, 0, -1, -m.max[2]]].map(([x, y, z, d]) => ({ n: [x, y, z], d, tex: "sky" })) });
fs.writeFileSync(salida, JSON.stringify({ caja, bloques, entidades: datos.entidades }));
console.log(`${bloques.length} bloques convexos recuperados (${astillas} astillas descartadas) → ${salida}`);

if (process.argv.includes("--comprobar")) {
  const { texturasOutpost } = await mod("herramientas/mapa-outpost/texturas-clasicas.mjs");
  const t0 = Date.now();
  const nuevo = compilarBsp({ bloques, entidades: datos.entidades.filter((e) => e.classname !== "func_ladder"), texturas: texturasOutpost(), cajaRaiz: caja, luces: [], ambiente: [40, 40, 40], sol: null, log: () => {} }).bsp;
  console.log(`Recompilado en ${((Date.now() - t0) / 1000).toFixed(1)} s, ${Math.round(nuevo.length / 1024)} KB`);
  const A = crearColisionBsp(datos), B = crearColisionBsp(leer(Buffer.from(nuevo)));
  let s = 12345;
  const azar = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  for (const casco of [1, 3]) {
    let distintos = 0, trazas = 0;
    const total = 100000;
    for (let i = 0; i < total; i++) {
      const p = [0, 1, 2].map((k) => m.min[k] + azar() * (m.max[k] - m.min[k]));
      const a = A.hayLugar(casco, p);
      if (a !== B.hayLugar(casco, p)) { if (distintos++ < 6) console.log(`   ej.: casco ${casco} en ${p.map(Math.round)}: publicado ${a ? "libre" : "sólido"}`); }
      else if (a && i % 4 === 0) {
        const q = [p[0] + (azar() - 0.5) * 400, p[1] + (azar() - 0.5) * 400, p[2] - azar() * 200];
        const x = A.trazar(casco, p, q).fin, y = B.trazar(casco, p, q).fin;
        if (Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) > 0.5) trazas++;
      }
    }
    console.log(`Casco ${casco}: ${distintos} de ${total} puntos distintos, ${trazas} de ~${total / 4} trazas con más de 0,5 u de diferencia`);
  }
}
```
