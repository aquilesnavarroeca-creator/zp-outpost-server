// server/src/bots/navegacion.js — Mapa para los bots: colisión, red de caminos (A*) y línea de visión
// Todo trabaja en UNIDADES DE GOLDSRC (Z arriba). Conversión al mundo del juego: x = gx*escala, y = gz*escala, z = -gy*escala
import { crearColisionBsp } from "./colision-bsp.js";

// Abrimos función auxiliar que convierte base64 en un arreglo tipado
function decodificar(base64, Tipo) {
  const binario = atob(base64);
  const bytes = new Uint8Array(binario.length);
  // Abrimos bucle de copia de bytes
  for (let i = 0; i < binario.length; i++) {
    bytes[i] = binario.charCodeAt(i);
  } // Cerramos bucle de copia de bytes
  return new Tipo(bytes.buffer);
} // Cerramos función decodificar

// Abrimos la función que arma todo lo que necesitan los bots a partir de los datos generados del mapa
export function crearNavegacionBots(datosMapa) {
  const escala = datosMapa.escala;
  const c = datosMapa.colision;

  // --- Colisión (misma estructura que devuelve el lector BSP del cliente)
  const clip = decodificar(c.clipnodes, Uint8Array);
  const col = crearColisionBsp({
    crudo: {
      buffer: clip.buffer,
      lumps: { clipnodes: { pos: 0, largo: clip.byteLength } },
      planos: decodificar(c.planos, Float32Array),
      tiposPlano: decodificar(c.tiposPlano, Int32Array),
      modelos: c.modelos
    },
    entidades: c.entidades
  });

  // --- Árbol visual (hull 0) para saber si un punto ve a otro
  const planos = decodificar(c.planos, Float32Array);
  const nodos0 = decodificar(c.nodos0, Int32Array);
  const hojas0 = decodificar(c.hojas0, Int8Array);
  const raiz0 = c.modelos[0].nodosCasco[0];

  // Abrimos función: true si el punto está dentro de algo sólido (pared, piso o cielo)
  function puntoSolido(x, y, z) {
    let n = raiz0;
    // Abrimos bucle de descenso por el árbol
    while (n >= 0) {
      const p = nodos0[n * 3];
      const d = planos[p * 4] * x + planos[p * 4 + 1] * y + planos[p * 4 + 2] * z - planos[p * 4 + 3];
      n = d >= 0 ? nodos0[n * 3 + 1] : nodos0[n * 3 + 2];
    } // Cerramos bucle de descenso
    const contenido = hojas0[-(n + 1)];
    return contenido === -2 || contenido === -6;
  } // Cerramos función puntoSolido

  // Cajas de las paredes que son entidades (func_wall): también tapan la vista
  const cajasVista = [];
  for (const ent of c.entidades || []) {
    if (ent.classname !== "func_wall") continue;
    const m = /^\*(\d+)$/.exec(ent.model || "");
    const modelo = m && c.modelos[Number(m[1])];
    if (!modelo) continue;
    const origen = (ent.origin || "0 0 0").split(/\s+/).map(Number);
    cajasVista.push({ min: modelo.min.map((v, k) => v + origen[k]), max: modelo.max.map((v, k) => v + origen[k]) });
  }
  // Abrimos función: ¿el segmento cruza la caja? (método de las franjas)
  function cruzaCaja(a, b, caja) {
    let t0 = 0, t1 = 1;
    for (let k = 0; k < 3; k++) {
      const d = b[k] - a[k];
      if (Math.abs(d) < 1e-6) { if (a[k] < caja.min[k] || a[k] > caja.max[k]) return false; continue; }
      let ta = (caja.min[k] - a[k]) / d, tb = (caja.max[k] - a[k]) / d;
      if (ta > tb) [ta, tb] = [tb, ta];
      t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
      if (t0 > t1) return false;
    }
    return true;
  } // Cerramos función cruzaCaja

  // Abrimos función: ¿el segmento p1→p2 cruza algo sólido en el árbol visual? (recorrido exacto, como el motor:
  // no se "cuela" por paredes finitas como pasaba al tomar muestras)
  function segmentoLibre(n, x1, y1, z1, x2, y2, z2) {
    // Abrimos bucle (iteramos mientras el segmento quede de un solo lado; recursión solo al cortar un plano)
    while (n >= 0) {
      const p = nodos0[n * 3];
      const nx = planos[p * 4], ny = planos[p * 4 + 1], nz = planos[p * 4 + 2], d = planos[p * 4 + 3];
      const t1 = nx * x1 + ny * y1 + nz * z1 - d;
      const t2 = nx * x2 + ny * y2 + nz * z2 - d;
      if (t1 >= 0 && t2 >= 0) { n = nodos0[n * 3 + 1]; continue; }
      if (t1 < 0 && t2 < 0) { n = nodos0[n * 3 + 2]; continue; }
      const f = t1 / (t1 - t2);
      const mx = x1 + (x2 - x1) * f, my = y1 + (y2 - y1) * f, mz = z1 + (z2 - z1) * f;
      const cerca = t1 >= 0 ? nodos0[n * 3 + 1] : nodos0[n * 3 + 2];
      const lejos = t1 >= 0 ? nodos0[n * 3 + 2] : nodos0[n * 3 + 1];
      if (!segmentoLibre(cerca, x1, y1, z1, mx, my, mz)) return false;
      n = lejos; x1 = mx; y1 = my; z1 = mz;
    } // Cerramos bucle
    const contenido = hojas0[-(n + 1)];
    return contenido !== -2 && contenido !== -6;
  } // Cerramos función segmentoLibre

  // Abrimos función: línea de visión entre dos puntos (árbol del mapa + paredes que son entidades)
  function seVen(a, b) {
    for (const caja of cajasVista) if (cruzaCaja(a, b, caja)) return false;
    return segmentoLibre(raiz0, a[0], a[1], a[2], b[0], b[1], b[2]);
  } // Cerramos función seVen

  // --- Red de caminos
  const nv = datosMapa.navegacion;
  const pos = decodificar(nv.nodos, Int16Array);
  const offsets = decodificar(nv.offsets, Uint32Array);
  const destinos = decodificar(nv.destinos, Uint16Array);
  const tipos = decodificar(nv.tipos, Uint8Array);
  const agachados = decodificar(nv.agachados, Uint8Array);
  const cantidad = pos.length / 3;
  const spawns = nv.spawns.slice();
  // Bunkers: { ancla, nodos[], altura, entradas, cupo } ordenados del mejor al peor escondite
  const bunkers = nv.bunkers || [];

  // Grilla para encontrar rápido el punto más cercano
  const CELDA = 64;
  const grilla = new Map();
  const claveCelda = (x, y) => `${Math.floor(x / CELDA)},${Math.floor(y / CELDA)}`;
  // Abrimos bucle de armado de la grilla
  for (let i = 0; i < cantidad; i++) {
    const k = claveCelda(pos[i * 3], pos[i * 3 + 1]);
    if (!grilla.has(k)) grilla.set(k, []);
    grilla.get(k).push(i);
  } // Cerramos bucle de armado de la grilla

  // Abrimos función: punto de la red más cercano a una posición (x, y, altura de los PIES, en unidades)
  function nodoCercano(x, y, z) {
    let mejor = -1, mejorD = Infinity;
    // Abrimos bucle por radios crecientes de celdas
    for (let r = 0; r <= 6 && mejor < 0; r += 2) {
      const cx = Math.floor(x / CELDA), cy = Math.floor(y / CELDA);
      for (let i = cx - r - 1; i <= cx + r + 1; i++) {
        for (let j = cy - r - 1; j <= cy + r + 1; j++) {
          const lista = grilla.get(`${i},${j}`);
          if (!lista) continue;
          // Abrimos bucle de candidatos de la celda
          for (const n of lista) {
            const d = Math.hypot(pos[n * 3] - x, pos[n * 3 + 1] - y) + Math.abs(pos[n * 3 + 2] - z) * 2.5;
            if (d < mejorD) { mejorD = d; mejor = n; }
          } // Cerramos bucle de candidatos
        }
      }
    } // Cerramos bucle de radios
    // Abrimos condicional: si está muy lejos de todo, recorremos la red entera
    if (mejor < 0) {
      for (let n = 0; n < cantidad; n++) {
        const d = Math.hypot(pos[n * 3] - x, pos[n * 3 + 1] - y) + Math.abs(pos[n * 3 + 2] - z) * 2.5;
        if (d < mejorD) { mejorD = d; mejor = n; }
      }
    } // Cerramos condicional de búsqueda completa
    return mejor;
  } // Cerramos función nodoCercano

  // Los puntos guardan la altura de los pies; centroNodo da el origen del casco (parado 36, agachado 18)
  // Abrimos función: puntos de la red a menos de "radio" (horizontal) y "alto" (vertical) de una posición de pies
  function nodosCerca(x, y, z, radio, alto = 60) {
    const lista = [];
    const r = Math.ceil(radio / CELDA);
    const cx = Math.floor(x / CELDA), cy = Math.floor(y / CELDA);
    for (let i = cx - r; i <= cx + r; i++) {
      for (let j = cy - r; j <= cy + r; j++) {
        for (const n of grilla.get(`${i},${j}`) || []) {
          const d = Math.hypot(pos[n * 3] - x, pos[n * 3 + 1] - y);
          if (d <= radio && Math.abs(pos[n * 3 + 2] - z) <= alto) lista.push([n, d]);
        }
      }
    }
    lista.sort((p, q) => p[1] - q[1]);
    return lista.map((e) => e[0]);
  } // Cerramos función nodosCerca

  const punto = (n) => [pos[n * 3], pos[n * 3 + 1], pos[n * 3 + 2]];
  const esAgachado = (n) => agachados[n] === 1;
  // (+1: los puntos están redondeados al entero y así el casco no queda rozando el piso)
  const centroNodo = (n) => [pos[n * 3], pos[n * 3 + 1], pos[n * 3 + 2] + (agachados[n] ? 18 : 36) + 1];

  // Tipos de tramo: 0 caminando, 2 agachado, 1/3/4 salto (sin carrera / con 40 / con 80 unidades de carrera)
  const esSalto = (t) => t === 1 || t === 3 || t === 4;
  const carreraDe = (t) => (t === 3 ? 40 : t === 4 ? 80 : 0);

  // Abrimos función A*: devuelve la lista de puntos desde "desde" hasta "hasta" (o null)
  // opciones.semilla + opciones.ruido: cada bot "prefiere" caminos un poco distintos (no van en fila india)
  // opciones.evitar: Set de puntos que ya usan otros (se recargan para que se abran y rodeen)
  function buscarCamino(desde, hasta, opciones = {}) {
    const semilla = opciones.semilla || 0, ruido = opciones.ruido || 0, evitar = opciones.evitar || null;
    if (desde < 0 || hasta < 0) return null;
    if (desde === hasta) return [hasta];
    const g = new Float32Array(cantidad).fill(Infinity);
    const previo = new Int32Array(cantidad).fill(-1);
    const cerrado = new Uint8Array(cantidad);
    const hx = pos[hasta * 3], hy = pos[hasta * 3 + 1], hz = pos[hasta * 3 + 2];
    const h = (n) => Math.hypot(pos[n * 3] - hx, pos[n * 3 + 1] - hy, pos[n * 3 + 2] - hz);
    // Cola de prioridad simple (montículo binario)
    const monticulo = [];
    const empujar = (n, f) => {
      monticulo.push([f, n]);
      let i = monticulo.length - 1;
      while (i > 0) { const p = (i - 1) >> 1; if (monticulo[p][0] <= monticulo[i][0]) break; [monticulo[p], monticulo[i]] = [monticulo[i], monticulo[p]]; i = p; }
    };
    const sacar = () => {
      const top = monticulo[0]; const ult = monticulo.pop();
      if (monticulo.length) {
        monticulo[0] = ult; let i = 0;
        for (;;) { const a = i * 2 + 1, b = a + 1; let m = i; if (a < monticulo.length && monticulo[a][0] < monticulo[m][0]) m = a; if (b < monticulo.length && monticulo[b][0] < monticulo[m][0]) m = b; if (m === i) break; [monticulo[m], monticulo[i]] = [monticulo[i], monticulo[m]]; i = m; }
      }
      return top[1];
    };
    g[desde] = 0;
    empujar(desde, h(desde));
    // Si no se puede llegar, devolvemos el camino al punto alcanzable más cercano al destino
    let masCerca = desde, masCercaH = h(desde);
    // Abrimos bucle principal del A*
    while (monticulo.length) {
      const n = sacar();
      if (cerrado[n]) continue;
      if (n === hasta) break;
      cerrado[n] = 1;
      const hn = h(n);
      if (hn < masCercaH) { masCercaH = hn; masCerca = n; }
      // Abrimos bucle de vecinos
      for (let k = offsets[n]; k < offsets[n + 1]; k++) {
        const v = destinos[k];
        if (cerrado[v]) continue;
        const largo = Math.hypot(pos[v * 3] - pos[n * 3], pos[v * 3 + 1] - pos[n * 3 + 1], pos[v * 3 + 2] - pos[n * 3 + 2]);
        // Saltar cuesta más que caminar (se arriesga a caer y hay que esperar turno): solo saltan si ahorran bastante
        let costo = esSalto(tipos[k]) ? largo * 1.4 + 70 + carreraDe(tipos[k]) * 0.5 : largo * (tipos[k] === 2 ? 1.3 : 1);
        if (ruido) costo += largo * ruido * ((Math.imul(v + 1, 2654435761) ^ semilla) >>> 0) / 4294967296;
        if (evitar && evitar.has(v)) costo += 70;
        if (opciones.prohibir && opciones.prohibir.has(v)) costo += 600;
        if (opciones.tramosProhibidos && opciones.tramosProhibidos.has(n * 65536 + v)) continue;
        const ng = g[n] + costo;
        if (ng < g[v]) { g[v] = ng; previo[v] = n; empujar(v, ng + h(v)); }
      } // Cerramos bucle de vecinos
    } // Cerramos bucle principal del A*
    const final = previo[hasta] >= 0 ? hasta : masCerca;
    if (final === desde) return [];
    const camino = [];
    for (let n = final; n !== desde; n = previo[n]) camino.push(n);
    camino.reverse();
    return camino;
  } // Cerramos función buscarCamino

  // Abrimos función: tipo del tramo de "a" a "b" (0 caminando, 1 salto, 2 agachado, -1 no hay tramo directo)
  function tipoTramo(a, b) {
    if (a < 0) return -1;
    for (let k = offsets[a]; k < offsets[a + 1]; k++) {
      if (destinos[k] === b) return tipos[k];
    }
    return -1;
  } // Cerramos función tipoTramo

  // Abrimos funciones de conversión entre el mundo del juego y las unidades del mapa
  const aMundo = (o) => ({ x: o[0] * escala, y: o[2] * escala, z: -o[1] * escala });
  const desdeMundo = (x, y, z) => [x / escala, -z / escala, y / escala];

  let pisoPrincipal = Infinity;
  for (let n = 0; n < cantidad; n++) pisoPrincipal = Math.min(pisoPrincipal, pos[n * 3 + 2]);

  return { escala, esSalto, carreraDe, pisoPrincipal, col, seVen, nodoCercano, nodosCerca, buscarCamino, tipoTramo, punto, centroNodo, esAgachado, cantidad, spawns, bunkers, aMundo, desdeMundo };
} // Cerramos la función crearNavegacionBots
