// github/herramientas/generar-mapa-bots.js — Genera src/bots/mapa-<mapa>.js (red de caminos + colisión compacta)
// para los bots del servidor a partir del .bsp del cliente. Se usa desde generar-mapa-bots.html en el navegador.
// Necesita leerBsp30 (zp-outpost-client/js/mapas/lector-bsp.js, cargado como script clásico antes que este módulo).
//
// Cada tramo de la red se verifica igual que lo recorre un bot (src/bots/cerebro-bots.js):
//  - a pie / agachado (tipos 0 y 2): línea recta con el casco, sin chocar (pasoLibre), subiendo como mucho un escalón
//  - caídas (tipo 0 que baja más de 14 unidades): con la física de CS, saliendo con envión de 150 u/s
//  - saltos (tipos 1, 3 y 4): con la física de CS, envión de 250 u/s y carrera de 0, 40 u 80 unidades
// Todo en UNIDADES DE GOLDSRC (Z arriba). Los puntos guardan la altura de los PIES.
import { crearColisionBsp, simularMovimientoCS } from "../src/bots/colision-bsp.js";
import { AJUSTES_MAPAS } from "../public/compartido/reglas.js";

const PASO = 16;                 // separación de la grilla de puntos
const DT_TICK = 0.05;            // tick de los bots (20 Hz), en dos sub-pasos de física
const CASCO_PARADO = 1, CASCO_AGACHADO = 3;
const ESCALON = 18;              // lo más alto que se sube caminando
const CAIDA_FISICA = 14;         // desde esta bajada el bot usa la física (cerebro-bots: caida > 14)
const ALCANCE_CAIDA = 72;        // distancia horizontal máxima de una caída
const ALCANCE_SALTO = 150;       // distancia horizontal máxima de un salto
const SUBIDA_SALTO = 64;         // lo más alto que se intenta saltar (salto con agachada en el aire ≈ 60)
// Abrimos contenedor array (argumento de Set)
const ENTIDADES_SOLIDAS = new Set([
  "func_wall", "func_wall_toggle", "func_breakable", "func_door", "func_door_rotating", "func_pushable",
  "func_rotating", "func_train", "func_tracktrain", "func_plat", "func_button", "func_conveyor", "func_vehicle"
]); // Cerramos contenedor array (argumento de Set)

// Abrimos función auxiliar: arreglo tipado → base64
function aBase64(arreglo) {
  const u = new Uint8Array(arreglo.buffer, arreglo.byteOffset, arreglo.byteLength);
  let s = "";
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s);
} // Cerramos función aBase64

const pausa = () => new Promise((r) => setTimeout(r, 0));

// Abrimos función: colisión compacta (mismo formato que lee src/bots/navegacion.js)
export function serializarColision(datos, buffer) {
  const { lumps, planos, tiposPlano, modelos } = datos.crudo;
  const vista = new DataView(buffer);
  const clip = new Uint8Array(buffer.slice(lumps.clipnodes.pos, lumps.clipnodes.pos + lumps.clipnodes.largo));
  // Árbol visual (casco 0): plano + dos hijos por nodo, y el contenido de cada hoja
  const cantNodos = lumps.nodos.largo / 24;
  const nodos0 = new Int32Array(cantNodos * 3);
  // Abrimos bucle: for (let i = 0; i < cantNodos; i++)
  for (let i = 0; i < cantNodos; i++) {
    const b = lumps.nodos.pos + i * 24;
    nodos0[i * 3] = vista.getInt32(b, true);
    nodos0[i * 3 + 1] = vista.getInt16(b + 4, true);
    nodos0[i * 3 + 2] = vista.getInt16(b + 6, true);
  } // Cerramos bucle (for (let i = 0; i < cantNodos; i++))
  const cantHojas = lumps.hojas.largo / 28;
  const hojas0 = new Int8Array(cantHojas);
  for (let i = 0; i < cantHojas; i++) hojas0[i] = vista.getInt32(lumps.hojas.pos + i * 28, true);
  const redondear = (v) => Math.round(v * 1000) / 1000;
  // Abrimos contenedor objeto
  return {
    clipnodes: aBase64(clip),
    planos: aBase64(planos),
    tiposPlano: aBase64(tiposPlano),
    modelos: modelos.map((m) => ({ min: m.min.map(redondear), max: m.max.map(redondear), nodosCasco: m.nodosCasco.slice() })),
    // Solo las entidades que usa la colisión: paredes/puertas sólidas (visibles y con colisión) y escaleras
    entidades: datos.entidades
      .filter((e) => /^\*\d+$/.test(e.model || "") && e.zhlt_noclip !== "1" && e.zhlt_invisible !== "1" && (e.classname === "func_ladder" || ENTIDADES_SOLIDAS.has(e.classname)))
      .map((e) => (e.origin ? { classname: e.classname, model: e.model, origin: e.origin } : { classname: e.classname, model: e.model })),
    nodos0: aBase64(nodos0),
    hojas0: aBase64(hojas0)
  }; // Cerramos contenedor objeto
} // Cerramos función serializarColision

// Abrimos la función principal: genera los datos del mapa para los bots
export async function generarDatosMapaBots(nombre, opciones = {}) {
  const log = opciones.log || console.log;
  const rutaMapas = opciones.rutaMapas || "../../zp-outpost-client/maps/";
  const respuesta = await fetch(`${rutaMapas}${nombre}.bsp`);
  if (!respuesta.ok) throw new Error(`No se encontró ${rutaMapas}${nombre}.bsp`);
  const buffer = await respuesta.arrayBuffer();
  const techos = (AJUSTES_MAPAS[nombre] || {}).techos || [];
  // eslint-disable-next-line no-undef
  const datos = leerBsp30(buffer, { escala: 0.025, ajustesTechos: techos });
  datos.ajustesTechos = techos;
  const col = crearColisionBsp(datos);
  const mundo = datos.crudo.modelos[0];
  log(`Mapa ${nombre}: caja ${mundo.min.join(",")} → ${mundo.max.join(",")}, ${col.escaleras.length} escaleras`);

  // === 1) Puntos: todos los pisos caminables de cada columna de la grilla ===
  const X = [], Y = [], Z = [], AG = [];
  const columnas = new Map(); // "ix,iy" → [puntos]
  const claveCol = (ix, iy) => ix * 100000 + iy;
  const ix0 = Math.floor(mundo.min[0] / PASO), ix1 = Math.ceil(mundo.max[0] / PASO);
  const iy0 = Math.floor(mundo.min[1] / PASO), iy1 = Math.ceil(mundo.max[1] / PASO);
  // Abrimos bucle: for (let ix = ix0; ix <= ix1; ix++)
  for (let ix = ix0; ix <= ix1; ix++) {
    // Abrimos bucle: for (let iy = iy0; iy <= iy1; iy++)
    for (let iy = iy0; iy <= iy1; iy++) {
      const x = ix * PASO + PASO / 2, y = iy * PASO + PASO / 2;
      let z = mundo.max[2] + 40;
      // Abrimos bucle: for (let vuelta = 0; vuelta < 64 && z > mundo.min[2]; vuelta++)
      for (let vuelta = 0; vuelta < 64 && z > mundo.min[2]; vuelta++) {
        const p = [x, y, z];
        while (p[2] > mundo.min[2] && !col.hayLugar(CASCO_AGACHADO, p)) p[2] -= 4;
        if (p[2] <= mundo.min[2]) break;
        const tr = col.trazar(CASCO_AGACHADO, p, [x, y, mundo.min[2] - 64]);
        if (tr.todoSolido || tr.fraccion >= 1) break;
        // Abrimos condicional: piso caminable (no una pendiente empinada)
        if (tr.normal[2] >= 0.7) {
          const pies = Math.round(tr.fin[2] - 18);
          // Abrimos condicional: si col.hayLugar(CASCO_AGACHADO, [x, y, pies + 19])
          if (col.hayLugar(CASCO_AGACHADO, [x, y, pies + 19])) {
            const n = X.length;
            X.push(x); Y.push(y); Z.push(pies);
            AG.push(col.hayLugar(CASCO_PARADO, [x, y, pies + 37]) ? 0 : 1);
            const k = claveCol(ix, iy);
            if (!columnas.has(k)) columnas.set(k, []);
            columnas.get(k).push(n);
          } // Cerramos condicional (col.hayLugar(CASCO_AGACHADO, [x, y, pie…)
        } // Cerramos condicional de piso caminable
        z = tr.fin[2] - 20;
      } // Cerramos bucle (for (let vuelta = 0; vuelta < 64 && z > mund…)
    } // Cerramos bucle (for (let iy = iy0; iy <= iy1; iy++))
    if (ix % 10 === 0) await pausa();
  } // Cerramos bucle (for (let ix = ix0; ix <= ix1; ix++))
  const total = X.length;
  log(`Puntos de piso: ${total}`);

  const centro = (n, casco) => [X[n], Y[n], Z[n] + (casco === CASCO_AGACHADO ? 18 : 36) + 1];
  // Abrimos función pasoLibre
  const pasoLibre = (casco, a, b) => {
    const tr = col.trazar(casco, a, b);
    if (tr.empiezaSolido || tr.todoSolido) return col.hayLugar(casco, b);
    return tr.fraccion >= 0.999;
  }; // Cerramos función pasoLibre
  const columnaDe = (n) => claveCol(Math.floor(X[n] / PASO), Math.floor(Y[n] / PASO));
  // Abrimos función: puntos a menos de "radio" (horizontal) de un punto
  const puntosCerca = (n, radio) => {
    const lista = [];
    const r = Math.ceil(radio / PASO);
    const cx = Math.floor(X[n] / PASO), cy = Math.floor(Y[n] / PASO);
    // Abrimos bucle: for (let i = cx - r; i <= cx + r; i++)
    for (let i = cx - r; i <= cx + r; i++) {
      // Abrimos bucle: for (let j = cy - r; j <= cy + r; j++)
      for (let j = cy - r; j <= cy + r; j++) {
        // Abrimos bucle: for (const m of columnas.get(claveCol(i, j)) || [])
        for (const m of columnas.get(claveCol(i, j)) || []) {
          if (m !== n && Math.hypot(X[m] - X[n], Y[m] - Y[n]) <= radio) lista.push(m);
        } // Cerramos bucle (for (const m of columnas.get(claveCol(i, j))…)
      } // Cerramos bucle (for (let j = cy - r; j <= cy + r; j++))
    } // Cerramos bucle (for (let i = cx - r; i <= cx + r; i++))
    return lista;
  }; // Cerramos función puntosCerca

  // === Simulación de un tramo con la física, igual que empezarTramoFisico + moverTramoFisico de los bots ===
  // Abrimos función simularTramo
  function simularTramo(n, m, salto, carrera) {
    const agN = AG[n] === 1;
    if (salto && agN) return false;
    const a = [X[n], Y[n], Z[n]], b = [X[m], Y[m], Z[m]];
    const largoAB = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const dirA = [(b[0] - a[0]) / largoAB, (b[1] - a[1]) / largoAB];
    const origen = centro(n, agN ? CASCO_AGACHADO : CASCO_PARADO);
    // Abrimos condicional: con carrera, el bot primero camina hacia atrás hasta el punto de partida
    if (salto && carrera) {
      const partida = [origen[0] - dirA[0] * carrera, origen[1] - dirA[1] * carrera, origen[2]];
      if (!pasoLibre(CASCO_PARADO, origen, partida)) return false;
      const piso = col.trazar(CASCO_PARADO, partida, [partida[0], partida[1], partida[2] - 4]);
      if (piso.todoSolido || piso.fraccion >= 1 || piso.normal[2] < 0.7) return false;
      origen[0] = partida[0]; origen[1] = partida[1];
    } // Cerramos condicional de carrera
    const est = { origen, vel: [0, 0, 0], enSuelo: true, agachado: agN, agachadoReal: agN };
    // Abrimos condicional: envión inicial (salto: 250 en la dirección A → B; caída: 150 hacia B)
    if (salto) {
      est.vel[0] = dirA[0] * 250; est.vel[1] = dirA[1] * 250;
    } else {
      const l = Math.hypot(b[0] - origen[0], b[1] - origen[1]) || 1;
      est.vel[0] = (b[0] - origen[0]) / l * 150; est.vel[1] = (b[1] - origen[1]) / l * 150;
    } // Cerramos condicional de envión
    const o = est.origen;
    let despego = false;
    // Abrimos bucle: for (let t = DT_TICK; t <= 2.2 + 1e-6; t += DT_TICK)
    for (let t = DT_TICK; t <= 2.2 + 1e-6; t += DT_TICK) {
      // Abrimos bucle: for (let i = 0; i < 2; i++)
      for (let i = 0; i < 2; i++) {
        let dx = b[0] - o[0], dy = b[1] - o[1];
        const h = Math.hypot(dx, dy);
        if (h > 0.01) { dx /= h; dy /= h; }
        const pasoA = (o[0] - a[0]) * dirA[0] + (o[1] - a[1]) * dirA[1] >= -2;
        const saltar = salto && !despego && est.enSuelo && pasoA;
        const pies = o[2] - (est.agachadoReal ? 18 : 36);
        // Abrimos contenedor objeto (argumento de simularMovimientoCS)
        simularMovimientoCS(col, est, {
          adelante: h > 3 ? 1 : 0, lado: 0, dirX: dx, dirY: dy,
          saltar,
          agachar: salto ? (despego && !est.enSuelo) || (est.agachadoReal && !col.hayLugar(CASCO_PARADO, [o[0], o[1], o[2] + 18])) : (AG[m] === 1 && h < 40),
          caminar: false, multVelocidad: 1, multGravedad: 1,
          mirandoArriba: b[2] > pies + 4
        }, DT_TICK / 2); // Cerramos contenedor objeto (argumento de simularMovimientoCS)
        if (saltar && !est.enSuelo) despego = true;
      } // Cerramos bucle (for (let i = 0; i < 2; i++))
      const h = Math.hypot(b[0] - o[0], b[1] - o[1]);
      const pies = o[2] - (est.agachadoReal ? 18 : 36);
      if (est.enSuelo && (despego || !salto) && h < 14 && Math.abs(pies - b[2]) < 12) return true;
      if (est.enSuelo && t > 0.25 && pies < b[2] - 24 && (despego || !salto)) return false;
    } // Cerramos bucle (for (let t = DT_TICK; t <= 2.2 + 1e-6; t += …)
    return false;
  } // Cerramos función simularTramo

  // === 2) Tramos ===
  const tramos = Array.from({ length: total }, () => new Map()); // destino → tipo
  // 2a) A pie y agachado hacia los 8 vecinos; las bajadas de más de 14 unidades se verifican con la física
  let cuentaPie = 0, cuentaCaida = 0, cuentaSalto = 0, cuentaEscalera = 0;
  // Abrimos bucle: for (let n = 0; n < total; n++)
  for (let n = 0; n < total; n++) {
    const cx = Math.floor(X[n] / PASO), cy = Math.floor(Y[n] / PASO);
    // Abrimos bucle: for (let dx = -1; dx <= 1; dx++)
    for (let dx = -1; dx <= 1; dx++) {
      // Abrimos bucle: for (let dy = -1; dy <= 1; dy++)
      for (let dy = -1; dy <= 1; dy++) {
        if (!dx && !dy) continue;
        // Abrimos bucle: for (const m of columnas.get(claveCol(cx + dx, cy + dy)) || [])
        for (const m of columnas.get(claveCol(cx + dx, cy + dy)) || []) {
          const dz = Z[m] - Z[n];
          if (dz > ESCALON || -dz > CAIDA_FISICA) continue;
          const casco = (AG[n] || AG[m]) ? CASCO_AGACHADO : CASCO_PARADO;
          // Abrimos condicional: si pasoLibre(casco, centro(n, casco), centro(m, casco))
          if (pasoLibre(casco, centro(n, casco), centro(m, casco))) {
            tramos[n].set(m, casco === CASCO_AGACHADO ? 2 : 0);
            cuentaPie++;
          } // Cerramos condicional (pasoLibre(casco, centro(n, casco), cent…)
        } // Cerramos bucle (for (const m of columnas.get(claveCol(cx + d…)
      } // Cerramos bucle (for (let dy = -1; dy <= 1; dy++))
    } // Cerramos bucle (for (let dx = -1; dx <= 1; dx++))
    if (n % 500 === 0) await pausa();
  } // Cerramos bucle (for (let n = 0; n < total; n++))
  log(`Tramos a pie/agachado: ${cuentaPie}`);

  // Puntos de borde: les falta algún vecino caminable (paredes, bordes de plataformas, huecos)
  // Abrimos función esBorde
  const esBorde = (n) => {
    let vecinos = 0;
    for (const t of tramos[n].values()) if (t === 0 || t === 2) vecinos++;
    return vecinos < 8;
  }; // Cerramos función esBorde
  const bordes = [];
  for (let n = 0; n < total; n++) if (esBorde(n)) bordes.push(n);
  log(`Puntos de borde: ${bordes.length}`);

  // 2b) Caídas: desde un borde hacia puntos más bajos, la más cercana que funcione en cada una de 8 direcciones
  // Abrimos bucle: for (let i = 0; i < bordes.length; i++)
  for (let i = 0; i < bordes.length; i++) {
    const n = bordes[i];
    const porDireccion = new Map();
    // Abrimos bucle: for (const m of puntosCerca(n, ALCANCE_CAIDA))
    for (const m of puntosCerca(n, ALCANCE_CAIDA)) {
      if (Z[n] - Z[m] <= CAIDA_FISICA || tramos[n].has(m)) continue;
      const h = Math.hypot(X[m] - X[n], Y[m] - Y[n]);
      if (h <= 8) continue;
      const dir = Math.round(Math.atan2(Y[m] - Y[n], X[m] - X[n]) / (Math.PI / 4)) & 7;
      if (!porDireccion.has(dir)) porDireccion.set(dir, []);
      porDireccion.get(dir).push([m, h]);
    } // Cerramos bucle (for (const m of puntosCerca(n, ALCANCE_CAIDA…)
    // Abrimos bucle: for (const lista of porDireccion.values())
    for (const lista of porDireccion.values()) {
      lista.sort((p, q) => p[1] - q[1]);
      // Abrimos bucle: for (const [m] of lista.slice(0, 4))
      for (const [m] of lista.slice(0, 4)) {
        if (simularTramo(n, m, false, 0)) { tramos[n].set(m, 0); cuentaCaida++; break; }
      } // Cerramos bucle (for (const [m] of lista.slice(0, 4)))
    } // Cerramos bucle (for (const lista of porDireccion.values()))
    if (i % 100 === 0) await pausa();
  } // Cerramos bucle (for (let i = 0; i < bordes.length; i++))
  log(`Caídas: ${cuentaCaida}`);

  // 2c) Escaleras (func_ladder): de abajo hacia arriba en línea recta (como camina un bot); bajar es una caída
  // Abrimos bucle: for (const e of col.escaleras)
  for (const e of col.escaleras) {
    const cerca = [];
    // Abrimos bucle: for (let n = 0; n < total; n++)
    for (let n = 0; n < total; n++) {
      // Abrimos condicional: si X[n] + 40 > e.min[0] && X[n] - 40 < e.max[0] && Y[n] + 40 >…
      if (X[n] + 40 > e.min[0] && X[n] - 40 < e.max[0] && Y[n] + 40 > e.min[1] && Y[n] - 40 < e.max[1] &&
        Z[n] >= e.min[2] - 24 && Z[n] <= e.max[2] + 24) cerca.push(n);
    } // Cerramos bucle (for (let n = 0; n < total; n++))
    // Abrimos bucle: for (const n of cerca)
    for (const n of cerca) {
      // Abrimos bucle: for (const m of cerca)
      for (const m of cerca) {
        if (Z[m] - Z[n] <= ESCALON || Math.hypot(X[m] - X[n], Y[m] - Y[n]) > 64) continue;
        if (pasoLibre(CASCO_PARADO, centro(n, CASCO_PARADO), centro(m, CASCO_PARADO))) { tramos[n].set(m, 0); cuentaEscalera++; }
        if (!tramos[m].has(n) && simularTramo(m, n, false, 0)) { tramos[m].set(n, 0); cuentaEscalera++; }
      } // Cerramos bucle (for (const m of cerca))
    } // Cerramos bucle (for (const n of cerca))
  } // Cerramos bucle (for (const e of col.escaleras))
  log(`Tramos de escalera: ${cuentaEscalera}`);

  // 2d) Saltos: solo donde caminando no se llega o hay que dar una vuelta larga
  const costoPie = (n, m) => Math.hypot(X[m] - X[n], Y[m] - Y[n], Z[m] - Z[n]);
  const distPie = new Float32Array(total).fill(Infinity);
  const tocados = [];
  // Abrimos bucle: for (let i = 0; i < bordes.length; i++)
  for (let i = 0; i < bordes.length; i++) {
    const n = bordes[i];
    if (AG[n]) continue;
    // Dijkstra corto a pie desde n (hasta 400 unidades de recorrido)
    for (const t of tocados) distPie[t] = Infinity;
    tocados.length = 0;
    distPie[n] = 0; tocados.push(n);
    const cola = [[0, n]];
    // Abrimos bucle: while (cola.length)
    while (cola.length) {
      let mejor = 0;
      for (let k = 1; k < cola.length; k++) if (cola[k][0] < cola[mejor][0]) mejor = k;
      const [d, u] = cola[mejor];
      cola[mejor] = cola[cola.length - 1]; cola.pop();
      if (d > distPie[u] || d > 400) continue;
      // Abrimos bucle: for (const [v, t] of tramos[u])
      for (const [v, t] of tramos[u]) {
        if (t !== 0 && t !== 2) continue;
        const nd = d + costoPie(u, v);
        if (nd < distPie[v]) { if (distPie[v] === Infinity) tocados.push(v); distPie[v] = nd; cola.push([nd, v]); }
      } // Cerramos bucle (for (const [v, t] of tramos[u]))
    } // Cerramos bucle (while (cola.length))
    // Candidatos por dirección (16) y por altura (sube / mismo nivel / baja)
    const grupos = new Map();
    // Abrimos bucle: for (const m of puntosCerca(n, ALCANCE_SALTO))
    for (const m of puntosCerca(n, ALCANCE_SALTO)) {
      const dz = Z[m] - Z[n];
      if (dz > SUBIDA_SALTO || dz < -160 || tramos[n].has(m)) continue;
      const h = Math.hypot(X[m] - X[n], Y[m] - Y[n]);
      if (h < 12) continue;
      const largo = Math.hypot(h, dz);
      // Solo si a pie es mucho más largo de lo que cuesta el salto (mismo criterio de costo que el A*)
      if (distPie[m] <= largo * 1.4 + 70 + 40) continue;
      const clase = dz > ESCALON ? 0 : dz < -ESCALON ? 2 : 1;
      const dir = Math.round(Math.atan2(Y[m] - Y[n], X[m] - X[n]) / (Math.PI / 8)) & 15;
      const k = dir * 3 + clase;
      if (!grupos.has(k)) grupos.set(k, []);
      grupos.get(k).push([m, largo]);
    } // Cerramos bucle (for (const m of puntosCerca(n, ALCANCE_SALTO…)
    // Abrimos bucle: for (const lista of grupos.values())
    for (const lista of grupos.values()) {
      lista.sort((p, q) => p[1] - q[1]);
      let listo = false;
      // Abrimos bucle: for (const [m] of lista.slice(0, 3))
      for (const [m] of lista.slice(0, 3)) {
        // Abrimos bucle: for (const [carrera, tipo] of [[0, 1], [40, 3], [80, 4]])
        for (const [carrera, tipo] of [[0, 1], [40, 3], [80, 4]]) {
          if (simularTramo(n, m, true, carrera)) { tramos[n].set(m, tipo); cuentaSalto++; listo = true; break; }
        } // Cerramos bucle (for (const [carrera, tipo] of [[0, 1], [40, …)
        if (listo) break;
      } // Cerramos bucle (for (const [m] of lista.slice(0, 3)))
    } // Cerramos bucle (for (const lista of grupos.values()))
    if (i % 25 === 0) { await pausa(); if (i % 500 === 0) log(`  saltos: ${i}/${bordes.length} bordes, ${cuentaSalto} saltos`); }
  } // Cerramos bucle (for (let i = 0; i < bordes.length; i++))
  log(`Saltos: ${cuentaSalto}`);

  // === 3) Spawns y limpieza: nos quedamos con los puntos que van y vuelven de los spawns ===
  // Abrimos función nodoMasCercano
  const nodoMasCercano = (x, y, z) => {
    let mejor = -1, mejorD = Infinity;
    // Abrimos bucle: for (let n = 0; n < total; n++)
    for (let n = 0; n < total; n++) {
      const d = Math.hypot(X[n] - x, Y[n] - y) + Math.abs(Z[n] - z) * 2.5;
      if (d < mejorD) { mejorD = d; mejor = n; }
    } // Cerramos bucle (for (let n = 0; n < total; n++))
    return mejor;
  }; // Cerramos función nodoMasCercano
  const e = 0.025;
  const spawnsOriginales = datos.spawns.map((s) => nodoMasCercano(s.x / e, -s.z / e, s.y / e)).filter((n) => n >= 0);
  // Abrimos función alcanza
  const alcanza = (desde, alReves) => {
    const visto = new Uint8Array(total);
    const pila = [...desde];
    for (const n of pila) visto[n] = 1;
    const entrantes = alReves ? Array.from({ length: total }, () => []) : null;
    if (alReves) for (let n = 0; n < total; n++) for (const m of tramos[n].keys()) entrantes[m].push(n);
    // Abrimos bucle: while (pila.length)
    while (pila.length) {
      const u = pila.pop();
      for (const v of alReves ? entrantes[u] : tramos[u].keys()) if (!visto[v]) { visto[v] = 1; pila.push(v); }
    } // Cerramos bucle (while (pila.length))
    return visto;
  }; // Cerramos función alcanza
  const ida = alcanza(spawnsOriginales, false), vuelta = alcanza(spawnsOriginales, true);
  // Orden final: por x, y, z (puntos cercanos quedan cerca en memoria)
  const quedan = [];
  for (let n = 0; n < total; n++) if (ida[n] && vuelta[n]) quedan.push(n);
  quedan.sort((p, q) => X[p] - X[q] || Y[p] - Y[q] || Z[p] - Z[q]);
  const nuevo = new Int32Array(total).fill(-1);
  quedan.forEach((n, i) => { nuevo[n] = i; });
  const cantidad = quedan.length;
  log(`Puntos conectados con los spawns: ${cantidad} de ${total}`);
  if (cantidad > 65535) throw new Error("Demasiados puntos para el formato (máximo 65535)");

  const nodos = new Int16Array(cantidad * 3);
  const agachados = new Uint8Array(cantidad);
  const offsets = new Uint32Array(cantidad + 1);
  const listaDestinos = [], listaTipos = [];
  // Abrimos recorrido forEach
  quedan.forEach((n, i) => {
    nodos[i * 3] = X[n]; nodos[i * 3 + 1] = Y[n]; nodos[i * 3 + 2] = Z[n];
    agachados[i] = AG[n];
    offsets[i] = listaDestinos.length;
    // Abrimos bucle: for (const [m, t] of tramos[n])
    for (const [m, t] of tramos[n]) {
      if (nuevo[m] < 0) continue;
      listaDestinos.push(nuevo[m]); listaTipos.push(t);
    } // Cerramos bucle (for (const [m, t] of tramos[n]))
  }); // Cerramos recorrido forEach
  offsets[cantidad] = listaDestinos.length;
  const destinos = Uint16Array.from(listaDestinos), tipos = Uint8Array.from(listaTipos);
  const spawns = [...new Set(spawnsOriginales.map((n) => nuevo[n]).filter((n) => n >= 0))];

  // === 4) Bunkers: zonas altas o túneles con pocas entradas (donde se atrincheran los humanos) ===
  const bunkers = calcularBunkers({ cantidad, nodos, agachados, offsets, destinos, tipos }, log);

  const conteoTipos = [0, 0, 0, 0, 0];
  for (const t of tipos) conteoTipos[t]++;
  log(`Listo: ${cantidad} puntos, ${destinos.length} tramos (a pie ${conteoTipos[0]}, agachado ${conteoTipos[2]}, saltos ${conteoTipos[1] + conteoTipos[3] + conteoTipos[4]}), ${bunkers.length} bunkers, ${spawns.length} spawns`);

  // Abrimos contenedor objeto
  return {
    mapa: nombre,
    escala: 0.025,
    version: 2,
    // Abrimos contenedor objeto navegacion
    navegacion: {
      nodos: aBase64(nodos), agachados: aBase64(agachados), offsets: aBase64(offsets),
      destinos: aBase64(destinos), tipos: aBase64(tipos), spawns, bunkers
    }, // Cerramos contenedor objeto navegacion
    colision: serializarColision(datos, buffer),
    _resumen: { cantidad, tramos: destinos.length, tipos: conteoTipos, bunkers: bunkers.length }
  }; // Cerramos contenedor objeto
} // Cerramos la función generarDatosMapaBots

// Abrimos función: busca los bunkers (escondites) de la red
function calcularBunkers(red, log) {
  const { cantidad, nodos, agachados, offsets, destinos } = red;
  const z = (n) => nodos[n * 3 + 2];
  // Piso principal: la altura más común de la red (no la más baja: un túnel o un sótano no es el piso del mapa)
  const conteoAlturas = new Map();
  for (let n = 0; n < cantidad; n++) conteoAlturas.set(z(n), (conteoAlturas.get(z(n)) || 0) + 1);
  let piso = 0, maxConteo = -1;
  // Abrimos bucle: nos quedamos con la altura que más se repite
  for (const [altura, veces] of conteoAlturas) {
    if (veces > maxConteo) { maxConteo = veces; piso = altura; }
  } // Cerramos bucle de alturas
  // Vecinos "de zona": tramos a pie en los dos sentidos y sin desnivel
  const ida = Array.from({ length: cantidad }, () => new Set());
  for (let n = 0; n < cantidad; n++) for (let k = offsets[n]; k < offsets[n + 1]; k++) ida[n].add(destinos[k]);
  const entrantes = Array.from({ length: cantidad }, () => []);
  for (let n = 0; n < cantidad; n++) for (const m of ida[n]) entrantes[m].push(n);
  const vecinosZona = (n) => [...ida[n]].filter((m) => ida[m].has(n) && Math.abs(z(m) - z(n)) <= ESCALON);

  const candidatos = [];
  // Dos familias: zonas altas (40+ unidades sobre el piso principal) y túneles bajos (hay que ir agachado)
  // Abrimos bucle: for (const [nombre, pertenece] of [ ["alto", (n) => z(n) >= piso + 40…
  for (const [nombre, pertenece] of [
    ["alto", (n) => z(n) >= piso + 40 && !agachados[n]],
    ["tunel", (n) => agachados[n] === 1]
  ]) { // Cerramos contenedor array
    const visto = new Uint8Array(cantidad);
    // Abrimos bucle: for (let s = 0; s < cantidad; s++)
    for (let s = 0; s < cantidad; s++) {
      if (visto[s] || !pertenece(s)) continue;
      const zona = [s];
      visto[s] = 1;
      // Abrimos bucle: for (let i = 0; i < zona.length; i++)
      for (let i = 0; i < zona.length; i++) {
        for (const m of vecinosZona(zona[i])) if (!visto[m] && pertenece(m)) { visto[m] = 1; zona.push(m); }
      } // Cerramos bucle (for (let i = 0; i < zona.length; i++))
      if (zona.length < 8 || zona.length > 160) continue;
      const enZona = new Set(zona);
      const puertas = new Set();
      let entradas = 0;
      for (const v of zona) for (const n of entrantes[v]) if (!enZona.has(n)) { entradas++; puertas.add(v); }
      if (!entradas) continue;
      // Ancla: el punto de la zona más lejos (en pasos) de las entradas
      const dist = new Map([...puertas].map((p) => [p, 0]));
      const cola = [...puertas];
      // Abrimos bucle: for (let i = 0; i < cola.length; i++)
      for (let i = 0; i < cola.length; i++) {
        for (const m of vecinosZona(cola[i])) if (enZona.has(m) && !dist.has(m)) { dist.set(m, dist.get(cola[i]) + 1); cola.push(m); }
      } // Cerramos bucle (for (let i = 0; i < cola.length; i++))
      let ancla = zona[0], mejor = -1;
      for (const n of zona) { const d = dist.has(n) ? dist.get(n) : 0; if (d > mejor) { mejor = d; ancla = n; } }
      const altura = Math.max(0, Math.round((z(ancla) - piso) / 8) * 8);
      // Mejor escondite: alto, pocas entradas y con lugar para un grupo
      const puntaje = Math.min(altura, 320) / 40 - Math.log2(entradas + 1) * 1.5 + Math.min(zona.length, 60) / 30 + (nombre === "tunel" ? 1 : 0);
      candidatos.push({ ancla, nodos: zona.sort((a, b) => a - b), altura, entradas, cupo: 3, puntaje, nombre });
    } // Cerramos bucle (for (let s = 0; s < cantidad; s++))
  } // Cerramos bucle (for (const [nombre, pertenece] of [ ["alto",…)
  candidatos.sort((a, b) => b.puntaje - a.puntaje);
  const elegidos = candidatos.slice(0, 10);
  for (const b of elegidos) log(`  bunker ${b.nombre}: ${b.nodos.length} puntos, altura ${b.altura}, ${b.entradas} entradas`);
  return elegidos.map(({ ancla, nodos: lista, altura, entradas, cupo }) => ({ ancla, nodos: lista, altura, entradas, cupo }));
} // Cerramos función calcularBunkers

// Abrimos función: arma el texto del archivo src/bots/mapa-<mapa>.js
export function armarArchivoMapaBots(datos, nombreExport) {
  const r = datos._resumen;
  const limpio = { ...datos };
  delete limpio._resumen;
  return `// server/src/bots/mapa-${datos.mapa}.js — Datos del mapa ${datos.mapa} para los bots (GENERADO con herramientas/generar-mapa-bots.html: no editar a mano)\n` +
    `// Red de navegación (${r.cantidad} puntos, ${r.tramos} tramos verificados con la física de CS, ${r.bunkers} bunkers) + colisión compacta\n` +
    `// Los puntos guardan la altura de los PIES. Tramos: 0 = caminando, 1 = salto, 2 = agachado, 3/4 = salto con 40/80 u de carrera\n` +
    `export const ${nombreExport} = ${JSON.stringify(limpio)};\n`;
} // Cerramos función armarArchivoMapaBots
