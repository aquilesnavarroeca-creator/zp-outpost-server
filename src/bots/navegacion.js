// server/src/bots/navegacion.js — Mapa para los bots: colisión, red de caminos (A*) y línea de visión
// Todo trabaja en UNIDADES DE GOLDSRC (Z arriba). Conversión al mundo del juego: x = gx*escala, y = gz*escala, z = -gy*escala
import { crearColisionBsp } from "./colision-bsp.js";
import { AJUSTES_MAPAS } from "../../public/compartido/reglas.js";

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

  // --- Colisión (misma estructura que devuelve el lector BSP del cliente; decodificamos planos una sola vez)
  const clip = decodificar(c.clipnodes, Uint8Array);
  const planos = decodificar(c.planos, Float32Array);
  const tiposPlano = decodificar(c.tiposPlano, Int32Array);
  // Abrimos contenedor objeto (argumento de crearColisionBsp)
  const col = crearColisionBsp({
    // Abrimos contenedor objeto crudo
    crudo: {
      buffer: clip.buffer,
      lumps: { clipnodes: { pos: 0, largo: clip.byteLength } },
      planos,
      tiposPlano,
      modelos: c.modelos
    }, // Cerramos contenedor objeto crudo
    entidades: c.entidades,
    // Techos de túneles levantados (los mismos que aplica el cliente al dibujar el mapa)
    ajustesTechos: ((AJUSTES_MAPAS[datosMapa.mapa] || {}).techos) || []
  }); // Cerramos contenedor objeto (argumento de crearColisionBsp)

  // --- Árbol visual (hull 0) para saber si un punto ve a otro
  const nodos0 = decodificar(c.nodos0, Int32Array);
  const hojas0 = decodificar(c.hojas0, Int8Array);
  const raiz0 = c.modelos[0].nodosCasco[0];


  // Cajas de entidades sólidas (func_wall, func_door, func_train, etc.): también tapan la vista y frenan granadas
  // Abrimos contenedor array (argumento de Set)
  const ENTIDADES_VISTA_SOLIDAS = new Set([
    "func_wall", "func_wall_toggle", "func_breakable", "func_door", "func_door_rotating", "func_pushable",
    "func_rotating", "func_train", "func_tracktrain", "func_plat", "func_button", "func_conveyor", "func_vehicle"
  ]); // Cerramos contenedor array (argumento de Set)
  const cajasVistaTemp = [];
  // Abrimos bucle: for (const ent of c.entidades || [])
  for (const ent of c.entidades || []) {
    if (!ENTIDADES_VISTA_SOLIDAS.has(ent.classname)) continue;
    if (ent.zhlt_noclip === "1" || ent.zhlt_invisible === "1") continue;
    const m = /^\*(\d+)$/.exec(ent.model || "");
    const modelo = m && c.modelos[Number(m[1])];
    if (!modelo) continue;
    // Descartamos entidades no sólidas (zhlt_noclip: cascos 1..3 en -1) para que no creen cajas invisibles
    if (modelo.nodosCasco && modelo.nodosCasco[1] === -1 && modelo.nodosCasco[2] === -1 && modelo.nodosCasco[3] === -1) continue;
    const origen = (ent.origin || "0 0 0").split(/\s+/).map(Number);
    cajasVistaTemp.push(
      modelo.min[0] + origen[0], modelo.min[1] + origen[1], modelo.min[2] + origen[2],
      modelo.max[0] + origen[0], modelo.max[1] + origen[1], modelo.max[2] + origen[2]
    );
  } // Cerramos bucle (for (const ent of c.entidades || []))
  // Cajas planas en Float32Array (6 floats por caja: minX, minY, minZ, maxX, maxY, maxZ) para rechazo AABB ultra rápido
  const cajasFlat = new Float32Array(cajasVistaTemp);
  const numCajasVista = cajasFlat.length / 6;

  // Techos levantados (AJUSTES_MAPAS): en esas zonas el hueco entre techo viejo y techo nuevo es aire en el juego
  const techosMapa = ((AJUSTES_MAPAS[datosMapa.mapa] || {}).techos) || [];
  // Abrimos función auxiliar: verifica si una hoja sólida corresponde al hueco de un techo levantado (sin cierres ni alocaciones extra)
  function revisarHojaTechoLevantado(x1, y1, z1, x2, y2, z2, f1, f2, tieneNormal, enx, eny, enz) {
    // Abrimos bucle: for (let i = 0; i < techosMapa.length; i++)
    for (let i = 0; i < techosMapa.length; i++) {
      const a = techosMapa[i];
      const cj = a.caja;
      const techoNuevo = a.techo + a.subir;
      // Si el tramo entra o transcurre en la caja del techo levantado y arranca por debajo del techo nuevo
      if (x1 < cj[0] || x1 > cj[2] || y1 < cj[1] || y1 > cj[3] || z1 < a.techo - 1 || z1 >= techoNuevo - 0.1) continue;
      // Si el tramo permanece por debajo del techo nuevo (aunque salga lateralmente de la caja) → aire libre en el hueco
      if (z2 < techoNuevo - 0.1) return true;
      // Si sube y cruza el techo nuevo dentro de la caja → choca contra el techo nuevo
      // Abrimos condicional: si z2 >= techoNuevo - 0.1 && z2 > z1 + 1e-5
      if (z2 >= techoNuevo - 0.1 && z2 > z1 + 1e-5) {
        const t = (techoNuevo - 0.1 - z1) / (z2 - z1);
        const ix = x1 + (x2 - x1) * t, iy = y1 + (y2 - y1) * t;
        // Abrimos condicional: si ix >= cj[0] && ix <= cj[2] && iy >= cj[1] && iy <= cj[3]
        if (ix >= cj[0] && ix <= cj[2] && iy >= cj[1] && iy <= cj[3]) {
          return { fraccion: f1 + (f2 - f1) * Math.max(0, Math.min(1, t)), normal: [0, 0, -1], empiezaSolido: false };
        } // Cerramos condicional (ix >= cj[0] && ix <= cj[2] && iy >= cj[…)
      } // Cerramos condicional (z2 >= techoNuevo - 0.1 && z2 > z1 + 1e-5)
    } // Cerramos bucle (for (let i = 0; i < techosMapa.length; i++))
    return { fraccion: f1, normal: tieneNormal ? [enx, eny, enz] : [0, 0, 1], empiezaSolido: !tieneNormal };
  } // Cerramos función revisarHojaTechoLevantado

  // Abrimos función: ¿el segmento p1→p2 cruza algo sólido en el árbol visual? (fast path de planos axiales, 0 alocaciones)
  function segmentoLibre(n, x1, y1, z1, x2, y2, z2) {
    // Abrimos bucle (iteramos mientras el segmento quede de un solo lado; recursión solo al cortar un plano)
    while (n >= 0) {
      const p = nodos0[n * 3];
      const tp = tiposPlano[p];
      const d = planos[p * 4 + 3];
      let t1, t2;
      // Abrimos condicional: si tp === 0
      if (tp === 0) { t1 = x1 - d; t2 = x2 - d; }
      else if (tp === 1) { t1 = y1 - d; t2 = y2 - d; }
      else if (tp === 2) { t1 = z1 - d; t2 = z2 - d; }
      else {
        const nx = planos[p * 4], ny = planos[p * 4 + 1], nz = planos[p * 4 + 2];
        t1 = nx * x1 + ny * y1 + nz * z1 - d;
        t2 = nx * x2 + ny * y2 + nz * z2 - d;
      } // Cerramos condicional (tp === 0)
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
    if (contenido === -6) return false;
    // Abrimos condicional: si contenido === -2
    if (contenido === -2) {
      // Abrimos condicional: si techosMapa.length
      if (techosMapa.length) {
        const rev = revisarHojaTechoLevantado(x1, y1, z1, x2, y2, z2, 0, 1, false, 0, 0, 1);
        if (rev === true) return true;
      } // Cerramos condicional (techosMapa.length)
      return false;
    } // Cerramos condicional (contenido === -2)
    return true;
  } // Cerramos función segmentoLibre

  // Abrimos función: primer choque de un PUNTO de p1 a p2 en el árbol visual (casco 0).
  // Lleva la normal como escalares (sin alocar arrays en cada plano cruzado; solo aloca al tocar sólido)
  function primerChoque(n, x1, y1, z1, x2, y2, z2, f1, f2, tieneNormal, enx, eny, enz) {
    // Abrimos bucle: while (n >= 0)
    while (n >= 0) {
      const p = nodos0[n * 3];
      const tp = tiposPlano[p];
      const d = planos[p * 4 + 3];
      let t1, t2;
      // Abrimos condicional: si tp === 0
      if (tp === 0) { t1 = x1 - d; t2 = x2 - d; }
      else if (tp === 1) { t1 = y1 - d; t2 = y2 - d; }
      else if (tp === 2) { t1 = z1 - d; t2 = z2 - d; }
      else {
        const nx0 = planos[p * 4], ny0 = planos[p * 4 + 1], nz0 = planos[p * 4 + 2];
        t1 = nx0 * x1 + ny0 * y1 + nz0 * z1 - d;
        t2 = nx0 * x2 + ny0 * y2 + nz0 * z2 - d;
      } // Cerramos condicional (tp === 0)
      if (t1 >= 0 && t2 >= 0) { n = nodos0[n * 3 + 1]; continue; }
      if (t1 < 0 && t2 < 0) { n = nodos0[n * 3 + 2]; continue; }
      const f = t1 / (t1 - t2);
      const mx = x1 + (x2 - x1) * f, my = y1 + (y2 - y1) * f, mz = z1 + (z2 - z1) * f;
      const fm = f1 + (f2 - f1) * f;
      const cerca = t1 >= 0 ? nodos0[n * 3 + 1] : nodos0[n * 3 + 2];
      const lejos = t1 >= 0 ? nodos0[n * 3 + 2] : nodos0[n * 3 + 1];
      const choque = primerChoque(cerca, x1, y1, z1, mx, my, mz, f1, fm, tieneNormal, enx, eny, enz);
      if (choque) return choque;
      const s = t1 >= 0 ? 1 : -1;
      enx = planos[p * 4] * s; eny = planos[p * 4 + 1] * s; enz = planos[p * 4 + 2] * s;
      tieneNormal = true;
      n = lejos; x1 = mx; y1 = my; z1 = mz; f1 = fm;
    } // Cerramos bucle
    const contenido = hojas0[-(n + 1)];
    if (contenido === -6) return { fraccion: f1, normal: tieneNormal ? [enx, eny, enz] : [0, 0, 1], empiezaSolido: !tieneNormal };
    // Abrimos condicional: si contenido === -2
    if (contenido === -2) {
      // Abrimos condicional: si techosMapa.length
      if (techosMapa.length) {
        const rev = revisarHojaTechoLevantado(x1, y1, z1, x2, y2, z2, f1, f2, tieneNormal, enx, eny, enz);
        if (rev === true) return null;
        return rev;
      } // Cerramos condicional (techosMapa.length)
      return { fraccion: f1, normal: tieneNormal ? [enx, eny, enz] : [0, 0, 1], empiezaSolido: !tieneNormal };
    } // Cerramos condicional (contenido === -2)
    return null;
  } // Cerramos función primerChoque

  // Abrimos función pública: traza un punto de "a" a "b" (granadas). Mismo formato que col.trazar:
  // { fraccion, fin, normal, todoSolido }
  function trazarPunto(a, b) {
    const ax = a[0], ay = a[1], az = a[2], bx = b[0], by = b[1], bz = b[2];
    // Abrimos condicional: si !Number.isFinite(ax) || !Number.isFinite(ay) || !Number.isF…
    if (!Number.isFinite(ax) || !Number.isFinite(ay) || !Number.isFinite(az) ||
        !Number.isFinite(bx) || !Number.isFinite(by) || !Number.isFinite(bz)) {
      return { fraccion: 0, fin: [0, 0, 0], normal: [0, 0, 1], todoSolido: true };
    } // Cerramos condicional (!Number.isFinite(ax) || !Number.isFinit…)
    let mejor = primerChoque(raiz0, ax, ay, az, bx, by, bz, 0, 1, false, 0, 0, 1);
    let mejorF = mejor ? mejor.fraccion : 2;
    let cajaEje = -1, cajaSigno = 0, cajaSolida = false;
    // Abrimos bucle: las paredes que son entidades (func_wall) también frenan (con rechazo AABB del segmento)
    if (numCajasVista > 0) {
      const rMinX = ax < bx ? ax : bx, rMaxX = ax > bx ? ax : bx;
      const rMinY = ay < by ? ay : by, rMaxY = ay > by ? ay : by;
      const rMinZ = az < bz ? az : bz, rMaxZ = az > bz ? az : bz;
      const dx = bx - ax, dy = by - ay, dz = bz - az;
      const adx = Math.abs(dx) >= 1e-6, ady = Math.abs(dy) >= 1e-6, adz = Math.abs(dz) >= 1e-6;
      const invDx = adx ? 1 / dx : 0, invDy = ady ? 1 / dy : 0, invDz = adz ? 1 / dz : 0;
      // Abrimos bucle: for (let i = 0, o = 0; i < numCajasVista; i++, o += 6)
      for (let i = 0, o = 0; i < numCajasVista; i++, o += 6) {
        const mnX = cajasFlat[o], mnY = cajasFlat[o + 1], mnZ = cajasFlat[o + 2];
        const mxX = cajasFlat[o + 3], mxY = cajasFlat[o + 4], mxZ = cajasFlat[o + 5];
        if (rMaxX < mnX || rMinX > mxX || rMaxY < mnY || rMinY > mxY || rMaxZ < mnZ || rMinZ > mxZ) continue;
        let t0 = 0, t1 = 1, eje = -1, signo = 0;
        // Abrimos condicional: si adx
        if (adx) {
          let ta = (mnX - ax) * invDx, tb = (mxX - ax) * invDx, s = -1;
          if (ta > tb) { const tmp = ta; ta = tb; tb = tmp; s = 1; }
          if (ta > t0) { t0 = ta; eje = 0; signo = s; }
          if (tb < t1) t1 = tb;
          if (t0 > t1) continue;
        } else if (ax < mnX || ax > mxX) continue;
        // Abrimos condicional: si ady
        if (ady) {
          let ta = (mnY - ay) * invDy, tb = (mxY - ay) * invDy, s = -1;
          if (ta > tb) { const tmp = ta; ta = tb; tb = tmp; s = 1; }
          if (ta > t0) { t0 = ta; eje = 1; signo = s; }
          if (tb < t1) t1 = tb;
          if (t0 > t1) continue;
        } else if (ay < mnY || ay > mxY) continue;
        // Abrimos condicional: si adz
        if (adz) {
          let ta = (mnZ - az) * invDz, tb = (mxZ - az) * invDz, s = -1;
          if (ta > tb) { const tmp = ta; ta = tb; tb = tmp; s = 1; }
          if (ta > t0) { t0 = ta; eje = 2; signo = s; }
          if (tb < t1) t1 = tb;
          if (t0 > t1) continue;
        } else if (az < mnZ || az > mxZ) continue;
        const fracCaja = eje < 0 ? 0 : t0;
        // Abrimos condicional: si fracCaja < mejorF
        if (fracCaja < mejorF) {
          mejorF = fracCaja;
          cajaEje = eje;
          cajaSigno = signo;
          cajaSolida = eje < 0;
          mejor = null;
        } // Cerramos condicional (fracCaja < mejorF)
      } // Cerramos bucle (for (let i = 0, o = 0; i < numCajasVista; i+…)
    } // Cerramos condicional (numCajasVista > 0)
    if (mejorF > 1) return { fraccion: 1, fin: [bx, by, bz], normal: [0, 0, 0], todoSolido: false };
    const f = mejorF < 0 ? 0 : mejorF;
    let normal;
    let todoSolido;
    // Abrimos condicional: si mejor
    if (mejor) {
      normal = mejor.normal;
      todoSolido = Boolean(mejor.empiezaSolido);
    } else if (cajaSolida) {
      normal = [0, 0, 1];
      todoSolido = true;
    } else {
      normal = [0, 0, 0];
      normal[cajaEje] = cajaSigno;
      todoSolido = false;
    } // Cerramos condicional (mejor)
    // Abrimos contenedor objeto
    return {
      fraccion: f,
      fin: [ax + (bx - ax) * f, ay + (by - ay) * f, az + (bz - az) * f],
      normal,
      todoSolido
    }; // Cerramos contenedor objeto
  } // Cerramos función trazarPunto

  // Abrimos función: línea de visión entre dos puntos (árbol del mapa + paredes que son entidades)
  function seVen(a, b) {
    const ax = a[0], ay = a[1], az = a[2], bx = b[0], by = b[1], bz = b[2];
    // Abrimos condicional: si !Number.isFinite(ax) || !Number.isFinite(ay) || !Number.isF…
    if (!Number.isFinite(ax) || !Number.isFinite(ay) || !Number.isFinite(az) ||
        !Number.isFinite(bx) || !Number.isFinite(by) || !Number.isFinite(bz)) return false;
    // Abrimos condicional: si numCajasVista > 0
    if (numCajasVista > 0) {
      const rMinX = ax < bx ? ax : bx, rMaxX = ax > bx ? ax : bx;
      const rMinY = ay < by ? ay : by, rMaxY = ay > by ? ay : by;
      const rMinZ = az < bz ? az : bz, rMaxZ = az > bz ? az : bz;
      const dx = bx - ax, dy = by - ay, dz = bz - az;
      const adx = Math.abs(dx) >= 1e-6, ady = Math.abs(dy) >= 1e-6, adz = Math.abs(dz) >= 1e-6;
      const invDx = adx ? 1 / dx : 0, invDy = ady ? 1 / dy : 0, invDz = adz ? 1 / dz : 0;
      // Abrimos bucle: for (let i = 0, o = 0; i < numCajasVista; i++, o += 6)
      for (let i = 0, o = 0; i < numCajasVista; i++, o += 6) {
        const mnX = cajasFlat[o], mnY = cajasFlat[o + 1], mnZ = cajasFlat[o + 2];
        const mxX = cajasFlat[o + 3], mxY = cajasFlat[o + 4], mxZ = cajasFlat[o + 5];
        if (rMaxX < mnX || rMinX > mxX || rMaxY < mnY || rMinY > mxY || rMaxZ < mnZ || rMinZ > mxZ) continue;
        let t0 = 0, t1 = 1;
        // Abrimos condicional: si adx
        if (adx) {
          let ta = (mnX - ax) * invDx, tb = (mxX - ax) * invDx;
          if (ta > tb) { const tmp = ta; ta = tb; tb = tmp; }
          if (ta > t0) t0 = ta; if (tb < t1) t1 = tb;
          if (t0 > t1) continue;
        } else if (ax < mnX || ax > mxX) continue;
        // Abrimos condicional: si ady
        if (ady) {
          let ta = (mnY - ay) * invDy, tb = (mxY - ay) * invDy;
          if (ta > tb) { const tmp = ta; ta = tb; tb = tmp; }
          if (ta > t0) t0 = ta; if (tb < t1) t1 = tb;
          if (t0 > t1) continue;
        } else if (ay < mnY || ay > mxY) continue;
        // Abrimos condicional: si adz
        if (adz) {
          let ta = (mnZ - az) * invDz, tb = (mxZ - az) * invDz;
          if (ta > tb) { const tmp = ta; ta = tb; tb = tmp; }
          if (ta > t0) t0 = ta; if (tb < t1) t1 = tb;
          if (t0 > t1) continue;
        } else if (az < mnZ || az > mxZ) continue;
        return false;
      } // Cerramos bucle (for (let i = 0, o = 0; i < numCajasVista; i+…)
    } // Cerramos condicional (numCajasVista > 0)
    return segmentoLibre(raiz0, ax, ay, az, bx, by, bz);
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

  // Techos levantados: los lugares de esos túneles que ahora tienen lugar para estar parado dejan de ser "agachados"
  // (y los tramos entre dos lugares así dejan de pedir agacharse), para que los bots caminen parados como el jugador
  // Abrimos condicional: solo si el mapa tiene techos levantados
  if (techosMapa.length) {
    // Abrimos bucle sobre los lugares de la red
    for (let n = 0; n < cantidad; n++) {
      if (agachados[n] !== 1) continue;
      const x = pos[n * 3], y = pos[n * 3 + 1], z = pos[n * 3 + 2];
      if (!techosMapa.some((a) => x >= a.caja[0] && x <= a.caja[2] && y >= a.caja[1] && y <= a.caja[3])) continue;
      // Abrimos condicional: entra la caja de parado (pies en el piso + 36, con 1 unidad de margen)
      if (col.hayLugar(1, [x, y, z + 37])) {
        agachados[n] = 0;
      } // Cerramos condicional de lugar para estar parado
    } // Cerramos bucle de lugares
    // Abrimos bucle sobre los tramos: "agachado" (2) entre dos lugares parados pasa a caminar (0)
    for (let n = 0; n < cantidad; n++) {
      // Abrimos bucle: for (let k = offsets[n]; k < offsets[n + 1]; k++)
      for (let k = offsets[n]; k < offsets[n + 1]; k++) {
        if (tipos[k] === 2 && !agachados[n] && !agachados[destinos[k]]) tipos[k] = 0;
      } // Cerramos bucle (for (let k = offsets[n]; k < offsets[n + 1];…)
    } // Cerramos bucle de tramos
  } // Cerramos condicional de techos levantados
  // Bunkers: { ancla, nodos[], altura, entradas, cupo } ordenados del mejor al peor escondite
  const bunkers = nv.bunkers || [];

  // Grilla espacial 2D plana (sin claves string ni Map.get) para encontrar rápido puntos cercanos
  const CELDA = 64;
  let minCx = Infinity, minCy = Infinity, maxCx = -Infinity, maxCy = -Infinity;
  // Abrimos bucle: for (let i = 0; i < cantidad; i++)
  for (let i = 0; i < cantidad; i++) {
    const cx = Math.floor(pos[i * 3] / CELDA), cy = Math.floor(pos[i * 3 + 1] / CELDA);
    if (cx < minCx) minCx = cx;
    if (cy < minCy) minCy = cy;
    if (cx > maxCx) maxCx = cx;
    if (cy > maxCy) maxCy = cy;
  } // Cerramos bucle (for (let i = 0; i < cantidad; i++))
  const gridW = cantidad ? (maxCx - minCx + 1) : 1;
  const gridH = cantidad ? (maxCy - minCy + 1) : 1;
  const grillaCeldas = new Array(gridW * gridH);
  // Abrimos bucle de armado de la grilla plana
  for (let i = 0; i < cantidad; i++) {
    const idx = (Math.floor(pos[i * 3 + 1] / CELDA) - minCy) * gridW + (Math.floor(pos[i * 3] / CELDA) - minCx);
    let celda = grillaCeldas[idx];
    if (!celda) { celda = []; grillaCeldas[idx] = celda; }
    celda.push(i);
  } // Cerramos bucle de armado de la grilla

  // Abrimos función: punto de la red más cercano a una posición (x, y, altura de los PIES, en unidades)
  function nodoCercano(x, y, z) {
    let mejor = -1, mejorD = Infinity;
    const cx = Math.floor(x / CELDA), cy = Math.floor(y / CELDA);
    let prevR = -1;
    // Abrimos bucle por anillos crecientes de celdas (sin re-escanear celdas internas ya revisadas)
    for (let r = 1; r <= 7; r += 2) {
      const i0 = Math.max(minCx, cx - r), i1 = Math.min(maxCx, cx + r);
      const j0 = Math.max(minCy, cy - r), j1 = Math.min(maxCy, cy + r);
      // Abrimos bucle: for (let j = j0; j <= j1; j++)
      for (let j = j0; j <= j1; j++) {
        const fila = (j - minCy) * gridW;
        const jInterno = prevR >= 0 && j >= cy - prevR && j <= cy + prevR;
        // Abrimos bucle: for (let i = i0; i <= i1; i++)
        for (let i = i0; i <= i1; i++) {
          if (jInterno && i >= cx - prevR && i <= cx + prevR) continue;
          const lista = grillaCeldas[fila + (i - minCx)];
          if (!lista) continue;
          // Abrimos bucle: for (let k = 0; k < lista.length; k++)
          for (let k = 0; k < lista.length; k++) {
            const n = lista[k];
            const dzPen = Math.abs(pos[n * 3 + 2] - z) * 2.5;
            if (dzPen >= mejorD) continue;
            const dx = pos[n * 3] - x, dy = pos[n * 3 + 1] - y;
            const d = Math.sqrt(dx * dx + dy * dy) + dzPen;
            if (d < mejorD) { mejorD = d; mejor = n; }
          } // Cerramos bucle (for (let k = 0; k < lista.length; k++))
        } // Cerramos bucle (for (let i = i0; i <= i1; i++))
      } // Cerramos bucle (for (let j = j0; j <= j1; j++))
      prevR = r;
      if (mejor >= 0 && mejorD <= r * CELDA) break;
    } // Cerramos bucle de radios
    // Abrimos condicional: si está muy lejos de todo, recorremos la red entera
    if (mejor < 0) {
      // Abrimos bucle: for (let n = 0; n < cantidad; n++)
      for (let n = 0; n < cantidad; n++) {
        const dzPen = Math.abs(pos[n * 3 + 2] - z) * 2.5;
        if (dzPen >= mejorD) continue;
        const dx = pos[n * 3] - x, dy = pos[n * 3 + 1] - y;
        const d = Math.sqrt(dx * dx + dy * dy) + dzPen;
        if (d < mejorD) { mejorD = d; mejor = n; }
      } // Cerramos bucle (for (let n = 0; n < cantidad; n++))
    } // Cerramos condicional de búsqueda completa
    return mejor;
  } // Cerramos función nodoCercano

  // Los puntos guardan la altura de los pies; centroNodo da el origen del casco (parado 36, agachado 18)
  // Abrimos función: puntos de la red a menos de "radio" (horizontal) y "alto" (vertical) de una posición de pies
  function nodosCerca(x, y, z, radio, alto = 60) {
    const lista = [];
    const radioSq = radio * radio;
    const r = Math.ceil(radio / CELDA);
    const cx = Math.floor(x / CELDA), cy = Math.floor(y / CELDA);
    const i0 = Math.max(minCx, cx - r), i1 = Math.min(maxCx, cx + r);
    const j0 = Math.max(minCy, cy - r), j1 = Math.min(maxCy, cy + r);
    // Abrimos bucle: for (let j = j0; j <= j1; j++)
    for (let j = j0; j <= j1; j++) {
      const fila = (j - minCy) * gridW;
      // Abrimos bucle: for (let i = i0; i <= i1; i++)
      for (let i = i0; i <= i1; i++) {
        const celda = grillaCeldas[fila + (i - minCx)];
        if (!celda) continue;
        // Abrimos bucle: for (let k = 0; k < celda.length; k++)
        for (let k = 0; k < celda.length; k++) {
          const n = celda[k];
          const dz = Math.abs(pos[n * 3 + 2] - z);
          if (dz > alto) continue;
          const dx = pos[n * 3] - x, dy = pos[n * 3 + 1] - y;
          const d2 = dx * dx + dy * dy;
          if (d2 <= radioSq) lista.push([n, Math.sqrt(d2) + dz * 2.5]);
        } // Cerramos bucle (for (let k = 0; k < celda.length; k++))
      } // Cerramos bucle (for (let i = i0; i <= i1; i++))
    } // Cerramos bucle (for (let j = j0; j <= j1; j++))
    lista.sort((p, q) => p[1] - q[1]);
    for (let i = 0; i < lista.length; i++) lista[i] = lista[i][0];
    return lista;
  } // Cerramos función nodosCerca

  const punto = (n) => [pos[n * 3], pos[n * 3 + 1], pos[n * 3 + 2]];
  const esAgachado = (n) => agachados[n] === 1;
  // (+1: los puntos están redondeados al entero y así el casco no queda rozando el piso)
  const centroNodo = (n) => [pos[n * 3], pos[n * 3 + 1], pos[n * 3 + 2] + (agachados[n] ? 18 : 36) + 1];

  // Tipos de tramo: 0 caminando, 2 agachado, 1/3/4 salto (sin carrera / con 40 / con 80 unidades de carrera)
  const esSalto = (t) => t === 1 || t === 3 || t === 4;
  const carreraDe = (t) => (t === 3 ? 40 : t === 4 ? 80 : 0);

  // === Búsqueda de rutas (A*) que se puede pausar entre ticks ===
  // En Cloudflare el reloj no avanza mientras corre el código, así que el "presupuesto" de cada tick se mide
  // en puntos expandidos, no en milisegundos (en pruebas: ~4.500 puntos ≈ 1 ms).
  // Solo hay UNA búsqueda A* activa a la vez: usa arreglos compartidos que se reutilizan con un número de
  // "generación" (así no se crean tres arreglos de 7.138 elementos en cada búsqueda).
  const gCompartido = new Float32Array(cantidad);
  const previoCompartido = new Int32Array(cantidad);
  const genVisto = new Uint32Array(cantidad);   // en qué búsqueda se tocó cada punto por última vez
  const genCerrado = new Uint32Array(cantidad); // en qué búsqueda se cerró cada punto
  let generacion = 0;

  // Abrimos la clase Monticulo: cola de prioridad (montículo binario) con arreglos que se reutilizan
  class Monticulo {
    // Abrimos el constructor
    constructor() {
      this.claves = [];
      this.nodos = [];
    } // Cerramos el constructor

    // Abrimos método vaciar
    vaciar() {
      this.claves.length = 0;
      this.nodos.length = 0;
    } // Cerramos método vaciar

    // Abrimos método largo
    get largo() {
      return this.nodos.length;
    } // Cerramos método largo

    // Abrimos método que agrega un punto con su prioridad
    empujar(n, f) {
      const c = this.claves, d = this.nodos;
      c.push(f); d.push(n);
      let i = d.length - 1;
      // Abrimos bucle: sube el elemento mientras tenga menor prioridad que su padre
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (c[p] <= c[i]) break;
        // Intercambio con variables sueltas (sin crear arreglos temporales que después limpia el recolector)
        const tc = c[p]; c[p] = c[i]; c[i] = tc;
        const td = d[p]; d[p] = d[i]; d[i] = td;
        i = p;
      } // Cerramos bucle de subida
    } // Cerramos método empujar

    // Abrimos método que saca el punto de menor prioridad
    sacar() {
      const c = this.claves, d = this.nodos;
      const arriba = d[0];
      const ultC = c.pop(), ultD = d.pop();
      // Abrimos condicional: si quedan elementos, reacomodamos el montículo
      if (d.length) {
        c[0] = ultC; d[0] = ultD;
        let i = 0;
        // Abrimos bucle: baja el elemento mientras algún hijo tenga menor prioridad
        for (;;) {
          const a = i * 2 + 1, b = a + 1;
          let m = i;
          if (a < d.length && c[a] < c[m]) m = a;
          if (b < d.length && c[b] < c[m]) m = b;
          if (m === i) break;
          const tc = c[m]; c[m] = c[i]; c[i] = tc;
          const td = d[m]; d[m] = d[i]; d[i] = td;
          i = m;
        } // Cerramos bucle de bajada
      } // Cerramos condicional de reacomodo
      return arriba;
    } // Cerramos método sacar
  } // Cerramos la clase Monticulo
  const monticuloCompartido = new Monticulo();

  // Costo estático precalculado por tramo (evita ~640.000 Math.hypot/s en A* y Dijkstra)
  const costosTramo = new Float32Array(destinos.length);
  // Abrimos bucle: for (let n = 0; n < cantidad; n++)
  for (let n = 0; n < cantidad; n++) {
    const nx = pos[n * 3], ny = pos[n * 3 + 1], nz = pos[n * 3 + 2];
    // Abrimos bucle: for (let k = offsets[n]; k < offsets[n + 1]; k++)
    for (let k = offsets[n]; k < offsets[n + 1]; k++) {
      const v = destinos[k];
      const dx = pos[v * 3] - nx, dy = pos[v * 3 + 1] - ny, dz = pos[v * 3 + 2] - nz;
      const largo = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const t = tipos[k];
      costosTramo[k] = esSalto(t) ? largo * 1.4 + 70 + carreraDe(t) * 0.5 : largo * (t === 2 ? 1.3 : 1);
    } // Cerramos bucle (for (let k = offsets[n]; k < offsets[n + 1];…)
  } // Cerramos bucle (for (let n = 0; n < cantidad; n++))

  // Abrimos función: prepara una búsqueda A* (todavía no recorre nada)
  // opciones.semilla + opciones.ruido: cada bot "prefiere" caminos un poco distintos (no van en fila india)
  // opciones.evitar: Set de puntos que ya usan otros (se recargan para que se abran y rodeen)
  // opciones.prohibir: Set de puntos donde se trabó hace poco (muy caros)
  // opciones.tramosProhibidos + opciones.ahora: Map tramo → hasta cuándo está prohibido
  // Abrimos función crearBusqueda
  function crearBusqueda(desde, hasta, opciones = {}) {
    return { desde, hasta, opciones, gen: 0, terminada: false, camino: null, masCerca: desde, masCercaH: Infinity, expandidos: 0 };
  } // Cerramos función crearBusqueda

  // Abrimos función: avanza una búsqueda hasta "maximo" puntos expandidos; devuelve cuántos usó
  function avanzarBusqueda(b, maximo) {
    if (b.terminada) return 0;
    const { desde, hasta, opciones } = b;
    // Abrimos condicional: casos triviales
    if (desde < 0 || hasta < 0) { b.terminada = true; b.camino = null; return 0; }
    if (desde === hasta) { b.terminada = true; b.camino = [hasta]; return 0; }
    // Cerramos condicional de casos triviales
    const hx = pos[hasta * 3], hy = pos[hasta * 3 + 1], hz = pos[hasta * 3 + 2];
    // Heurística "ponderada": empuja la búsqueda hacia el destino (Math.sqrt es 3-5x más rápido que Math.hypot en V8)
    const peso = opciones.pesoHeuristica || 1;
    // Abrimos condicional: si es nueva (o si otra búsqueda le pisó los arreglos compartidos) arranca de cero
    if (b.gen !== generacion || b.gen === 0) {
      generacion++;
      b.gen = generacion;
      monticuloCompartido.vaciar();
      gCompartido[desde] = 0;
      previoCompartido[desde] = -1;
      genVisto[desde] = b.gen;
      const dx0 = pos[desde * 3] - hx, dy0 = pos[desde * 3 + 1] - hy, dz0 = pos[desde * 3 + 2] - hz;
      const h0 = peso * Math.sqrt(dx0 * dx0 + dy0 * dy0 + dz0 * dz0);
      monticuloCompartido.empujar(desde, h0);
      b.masCerca = desde;
      b.masCercaH = h0;
    } // Cerramos condicional de inicio
    const semilla = opciones.semilla || 0;
    const ruido = opciones.ruido || 0;
    const evitar = opciones.evitar && opciones.evitar.size ? opciones.evitar : null;
    const prohibir = opciones.prohibir && opciones.prohibir.size ? opciones.prohibir : null;
    const tramosProhibidos = opciones.tramosProhibidos && opciones.tramosProhibidos.size ? opciones.tramosProhibidos : null;
    const ahoraOp = opciones.ahora || 0;
    const gen = b.gen;
    let usados = 0;
    let llego = false;
    // Abrimos bucle principal del A* (se corta al agotar el presupuesto)
    while (monticuloCompartido.largo && usados < maximo) {
      const n = monticuloCompartido.sacar();
      if (genCerrado[n] === gen) continue;
      if (n === hasta) { llego = true; break; }
      genCerrado[n] = gen;
      usados++;
      const dnx = pos[n * 3] - hx, dny = pos[n * 3 + 1] - hy, dnz = pos[n * 3 + 2] - hz;
      const hn = peso * Math.sqrt(dnx * dnx + dny * dny + dnz * dnz);
      if (hn < b.masCercaH) { b.masCercaH = hn; b.masCerca = n; }
      const baseN = n * 65536;
      const gn = gCompartido[n];
      // Abrimos bucle de vecinos
      for (let k = offsets[n], finK = offsets[n + 1]; k < finK; k++) {
        const v = destinos[k];
        if (genCerrado[v] === gen) continue;
        let costo = costosTramo[k];
        // Un salto que falló varias veces se penaliza fuerte en vez de cortarse del todo (así nunca pierden el único acceso)
        // Abrimos condicional: si tramosProhibidos
        if (tramosProhibidos) {
          const vence = tramosProhibidos.get(baseN + v);
          if (vence !== undefined && vence > ahoraOp) costo += 2500;
        } // Cerramos condicional (tramosProhibidos)
        if (ruido) costo += costo * ruido * ((Math.imul(v + 1, 2654435761) ^ semilla) >>> 0) / 4294967296;
        if (evitar && evitar.has(v)) costo += 70;
        if (prohibir && prohibir.has(v)) costo += 600;
        const ng = gn + costo;
        // Abrimos condicional: camino más corto hasta v (o primera vez que lo tocamos en esta búsqueda)
        if (genVisto[v] !== gen || ng < gCompartido[v]) {
          genVisto[v] = gen;
          gCompartido[v] = ng;
          previoCompartido[v] = n;
          const dvx = pos[v * 3] - hx, dvy = pos[v * 3 + 1] - hy, dvz = pos[v * 3 + 2] - hz;
          monticuloCompartido.empujar(v, ng + peso * Math.sqrt(dvx * dvx + dvy * dvy + dvz * dvz));
        } // Cerramos condicional de mejora
      } // Cerramos bucle de vecinos
    } // Cerramos bucle principal del A*
    b.expandidos += usados;
    // Abrimos condicional: si se cortó por presupuesto (y no llegó ni se vació la cola), sigue en el próximo tick
    if (!llego && monticuloCompartido.largo) return usados;
    // Cerramos condicional de pausa
    b.terminada = true;
    // Si no se puede llegar, devolvemos el camino al punto alcanzable más cercano al destino
    const final = (genVisto[hasta] === gen) ? hasta : b.masCerca;
    if (final === desde) { b.camino = []; return usados; }
    const camino = [];
    // Abrimos bucle: reconstruimos el camino de atrás para adelante
    for (let n = final; n !== desde && n >= 0; n = previoCompartido[n]) camino.push(n);
    // Cerramos bucle de reconstrucción
    camino.reverse();
    b.camino = camino;
    return usados;
  } // Cerramos función avanzarBusqueda

  // Abrimos función: búsqueda completa de una sola vez (para pruebas y herramientas; los bots usan la cola)
  function buscarCamino(desde, hasta, opciones = {}) {
    const b = crearBusqueda(desde, hasta, opciones);
    avanzarBusqueda(b, Infinity);
    return b.camino;
  } // Cerramos función buscarCamino

  // === Campos de distancia compartidos (Dijkstra hacia un punto) ===
  // Cuando 3 o más zombies persiguen al mismo humano, en vez de una búsqueda por zombie se calcula UNA vez la
  // distancia de todo el mapa hacia ese humano; cada zombie después solo "baja la pendiente" desde donde está.
  // Para eso hace falta la red al revés (quién llega a cada punto), que se arma una sola vez acá.
  const entradasOffsets = new Uint32Array(cantidad + 1);
  const entradasOrigen = new Uint16Array(destinos.length);
  const entradasCosto = new Float32Array(destinos.length);
  // Abrimos bloque: armado de la red invertida con costo directo (sin doble indirección en Dijkstra)
  {
    const cuenta = new Uint32Array(cantidad);
    for (let k = 0; k < destinos.length; k++) cuenta[destinos[k]]++;
    for (let v = 0; v < cantidad; v++) entradasOffsets[v + 1] = entradasOffsets[v] + cuenta[v];
    const lleno = new Uint32Array(cantidad);
    // Abrimos bucle por cada punto de salida y sus tramos
    for (let n = 0; n < cantidad; n++) {
      // Abrimos bucle: for (let k = offsets[n]; k < offsets[n + 1]; k++)
      for (let k = offsets[n]; k < offsets[n + 1]; k++) {
        const v = destinos[k];
        const i = entradasOffsets[v] + lleno[v]++;
        entradasOrigen[i] = n;
        entradasCosto[i] = costosTramo[k];
      } // Cerramos bucle (for (let k = offsets[n]; k < offsets[n + 1];…)
    } // Cerramos bucle de la red invertida
  } // Cerramos bloque de armado

  // Campos ya usados que se pueden reciclar (sus arreglos se reutilizan en vez de crear otros nuevos)
  const camposLibres = [];

  // Abrimos función: prepara un campo de distancia hacia "objetivo" (recicla uno libre si hay)
  function crearCampo(objetivo, opciones = {}) {
    let campo = camposLibres.pop();
    // Abrimos condicional: si no hay ninguno para reciclar, creamos uno con sus arreglos
    if (!campo) {
      // Abrimos contenedor objeto campo
      campo = {
        dist: new Float32Array(cantidad),
        siguiente: new Int32Array(cantidad), // por dónde seguir desde cada punto para acercarse al objetivo
        cerrado: new Uint8Array(cantidad),
        monticulo: new Monticulo()
      }; // Cerramos el contenedor objeto campo
    } // Cerramos condicional de creación
    campo.objetivo = objetivo;
    campo.opciones = opciones;
    campo.terminada = false;
    campo.expandidos = 0;
    campo.dist.fill(Infinity);
    campo.siguiente.fill(-1);
    campo.cerrado.fill(0);
    campo.monticulo.vaciar();
    campo.dist[objetivo] = 0;
    campo.monticulo.empujar(objetivo, 0);
    return campo;
  } // Cerramos función crearCampo

  // Abrimos función: avanza el cálculo de un campo hasta "maximo" puntos; devuelve cuántos usó
  function avanzarCampo(campo, maximo) {
    if (campo.terminada) return 0;
    const { dist, siguiente, cerrado, monticulo, opciones } = campo;
    const tramosProhibidos = opciones && opciones.tramosProhibidos && opciones.tramosProhibidos.size ? opciones.tramosProhibidos : null;
    const ahoraOp = (opciones && opciones.ahora) || 0;
    let usados = 0;
    // Abrimos bucle de Dijkstra sobre la red invertida
    while (monticulo.largo && usados < maximo) {
      const v = monticulo.sacar();
      if (cerrado[v]) continue;
      cerrado[v] = 1;
      usados++;
      const dv = dist[v];
      // Abrimos bucle: todos los puntos desde los que se llega a v
      for (let i = entradasOffsets[v], finI = entradasOffsets[v + 1]; i < finI; i++) {
        const n = entradasOrigen[i];
        if (cerrado[n]) continue;
        let paso = entradasCosto[i];
        // Abrimos condicional: si tramosProhibidos
        if (tramosProhibidos) {
          const vence = tramosProhibidos.get(n * 65536 + v);
          if (vence !== undefined && vence > ahoraOp) paso += 2500;
        } // Cerramos condicional (tramosProhibidos)
        const nd = dv + paso;
        if (nd < dist[n]) { dist[n] = nd; siguiente[n] = v; monticulo.empujar(n, nd); }
      } // Cerramos bucle de entradas
    } // Cerramos bucle de Dijkstra
    campo.expandidos += usados;
    if (!monticulo.largo) campo.terminada = true;
    return usados;
  } // Cerramos función avanzarCampo

  // Abrimos función: devuelve un campo que ya no se usa para reciclarlo (hasta 8 guardados)
  function liberarCampo(campo) {
    if (campo && camposLibres.length < 8 && !camposLibres.includes(campo)) camposLibres.push(campo);
  } // Cerramos función liberarCampo

  // Abrimos función: camino desde "desde" siguiendo un campo ya calculado (null si desde ahí no se llega)
  function caminoDesdeCampo(campo, desde) {
    if (desde === campo.objetivo) return [];
    if (campo.siguiente[desde] < 0) return null;
    const camino = [];
    // Abrimos bucle: bajamos por el campo hasta el objetivo (con tope por seguridad)
    for (let n = campo.siguiente[desde], pasos = 0; n >= 0 && pasos < 5000; n = campo.siguiente[n], pasos++) {
      camino.push(n);
      if (n === campo.objetivo) break;
    } // Cerramos bucle de bajada
    return camino;
  } // Cerramos función caminoDesdeCampo

  // Abrimos función: tipo del tramo de "a" a "b" (0 caminando, 1 salto, 2 agachado, -1 no hay tramo directo)
  function tipoTramo(a, b) {
    if (a < 0) return -1;
    // Abrimos bucle: for (let k = offsets[a]; k < offsets[a + 1]; k++)
    for (let k = offsets[a]; k < offsets[a + 1]; k++) {
      if (destinos[k] === b) return tipos[k];
    } // Cerramos bucle (for (let k = offsets[a]; k < offsets[a + 1];…)
    return -1;
  } // Cerramos función tipoTramo

  // Abrimos funciones de conversión entre el mundo del juego y las unidades del mapa
  const invEscala = 1 / escala;
  const aMundo = (o) => ({ x: o[0] * escala, y: o[2] * escala, z: -o[1] * escala });
  const desdeMundo = (x, y, z) => [x * invEscala, -z * invEscala, y * invEscala];

  let pisoPrincipal = Infinity;
  for (let n = 0; n < cantidad; n++) pisoPrincipal = Math.min(pisoPrincipal, pos[n * 3 + 2]);

  // Puntos que forman algún bunker (para saber si alguien está "adentro" o "afuera")
  const nodosDeBunker = new Set();
  for (const b of bunkers) for (const n of b.nodos) nodosDeBunker.add(n);
  const enBunker = (n) => nodosDeBunker.has(n);

  // A qué bunker pertenece cada punto (-1 si a ninguno)
  const bunkerDeNodo = new Int16Array(cantidad).fill(-1);
  bunkers.forEach((b, i) => { for (const n of b.nodos) bunkerDeNodo[n] = i; });
  const bunkerDe = (n) => (n >= 0 && n < cantidad ? bunkerDeNodo[n] : -1);

  // Entradas de cada bunker: tramos que llegan desde afuera a un punto del bunker, agrupados por cercanía
  // (dos tramos a menos de 96 u son la misma entrada). Cada entrada guarda el punto de afuera más central.
  // Abrimos bucle por bunker
  bunkers.forEach((b, i) => {
    const pares = [];
    // Abrimos bucle: tramos que entran al bunker desde un punto que no es suyo
    for (const v of b.nodos) {
      // Abrimos bucle: for (let k = entradasOffsets[v]; k < entradasOffsets[v + 1]; k++)
      for (let k = entradasOffsets[v]; k < entradasOffsets[v + 1]; k++) {
        const n = entradasOrigen[k];
        if (bunkerDeNodo[n] !== i) pares.push({ afuera: n, adentro: v });
      } // Cerramos bucle (for (let k = entradasOffsets[v]; k < entrada…)
    } // Cerramos bucle de tramos de entrada
    const grupos = [];
    // Abrimos bucle: agrupamos los tramos por cercanía
    for (const par of pares) {
      const q = punto(par.adentro);
      let grupo = grupos.find((g) => Math.hypot(g.x - q[0], g.y - q[1], g.z - q[2]) < 96);
      if (!grupo) { grupo = { x: q[0], y: q[1], z: q[2], pares: [] }; grupos.push(grupo); }
      grupo.pares.push(par);
    } // Cerramos bucle de agrupado
    // Abrimos el contenedor array con una entrada por grupo: su punto de afuera más cercano al centro del grupo
    b.listaEntradas = grupos.map((g) => {
      const cx = g.pares.reduce((t, x) => t + punto(x.adentro)[0], 0) / g.pares.length;
      const cy = g.pares.reduce((t, x) => t + punto(x.adentro)[1], 0) / g.pares.length;
      // Abrimos recorrido sort
      const mejor = g.pares.slice().sort((x, y) => {
        const a = punto(x.afuera), c = punto(y.afuera);
        return Math.hypot(a[0] - cx, a[1] - cy) - Math.hypot(c[0] - cx, c[1] - cy);
      })[0]; // Cerramos recorrido sort
      return { afuera: mejor.afuera, adentro: mejor.adentro, centro: [cx, cy, punto(mejor.adentro)[2]] };
    }); // Cerramos el contenedor array listaEntradas
  }); // Cerramos bucle por bunker

  // Abrimos contenedor objeto
  return { escala, esSalto, carreraDe, pisoPrincipal, col, seVen, trazarPunto, nodoCercano, nodosCerca, enBunker, bunkerDe,
    crearBusqueda, avanzarBusqueda, crearCampo, avanzarCampo, caminoDesdeCampo, liberarCampo, buscarCamino, tipoTramo, punto, centroNodo, esAgachado, cantidad, spawns, bunkers, aMundo, desdeMundo };
} // Cerramos la función crearNavegacionBots
