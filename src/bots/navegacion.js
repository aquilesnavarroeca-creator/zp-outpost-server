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
    entidades: c.entidades,
    // Techos de túneles levantados (los mismos que aplica el cliente al dibujar el mapa)
    ajustesTechos: ((AJUSTES_MAPAS[datosMapa.mapa] || {}).techos) || []
  });

  // --- Árbol visual (hull 0) para saber si un punto ve a otro
  const planos = decodificar(c.planos, Float32Array);
  const nodos0 = decodificar(c.nodos0, Int32Array);
  const hojas0 = decodificar(c.hojas0, Int8Array);
  const raiz0 = c.modelos[0].nodosCasco[0];


  // Cajas de entidades sólidas (func_wall, func_door, func_train, etc.): también tapan la vista y frenan granadas
  const ENTIDADES_VISTA_SOLIDAS = new Set([
    "func_wall", "func_wall_toggle", "func_breakable", "func_door", "func_door_rotating", "func_pushable",
    "func_rotating", "func_train", "func_tracktrain", "func_plat", "func_button", "func_conveyor", "func_vehicle"
  ]);
  const cajasVista = [];
  for (const ent of c.entidades || []) {
    if (!ENTIDADES_VISTA_SOLIDAS.has(ent.classname)) continue;
    if (ent.zhlt_noclip === "1" || ent.zhlt_invisible === "1") continue;
    const m = /^\*(\d+)$/.exec(ent.model || "");
    const modelo = m && c.modelos[Number(m[1])];
    if (!modelo) continue;
    // Descartamos entidades no sólidas (zhlt_noclip: cascos 1..3 en -1) para que no creen cajas invisibles
    if (modelo.nodosCasco && modelo.nodosCasco[1] === -1 && modelo.nodosCasco[2] === -1 && modelo.nodosCasco[3] === -1) continue;
    const origen = (ent.origin || "0 0 0").split(/\s+/).map(Number);
    cajasVista.push({ min: modelo.min.map((v, k) => v + origen[k]), max: modelo.max.map((v, k) => v + origen[k]) });
  }
  // Techos levantados (AJUSTES_MAPAS): en esas zonas el hueco entre techo viejo y techo nuevo es aire en el juego
  const techosMapa = ((AJUSTES_MAPAS[datosMapa.mapa] || {}).techos) || [];
  // Abrimos función auxiliar: verifica si una hoja sólida corresponde al hueco de un techo levantado.
  // Devuelve null si es aire libre, o { fraccion, normal, empiezaSolido } si choca contra el techo nuevo arriba.
  function revisarHojaTechoLevantado(x1, y1, z1, x2, y2, z2, f1, f2, normalEntrada) {
    for (const a of techosMapa) {
      const enXY = (x, y) => x >= a.caja[0] && x <= a.caja[2] && y >= a.caja[1] && y <= a.caja[3];
      const techoNuevo = a.techo + a.subir;
      // Si el tramo entra o transcurre en la caja del techo levantado y arranca por debajo del techo nuevo
      if (!enXY(x1, y1) || z1 < a.techo - 1 || z1 >= techoNuevo - 0.1) continue;
      // Si el tramo permanece por debajo del techo nuevo (aunque salga lateralmente de la caja) → aire libre en el hueco
      if (z2 < techoNuevo - 0.1) return { aire: true };
      // Si sube y cruza el techo nuevo dentro de la caja → choca contra el techo nuevo
      if (z2 >= techoNuevo - 0.1 && z2 > z1 + 1e-5) {
        const t = (techoNuevo - 0.1 - z1) / (z2 - z1);
        const ix = x1 + (x2 - x1) * t, iy = y1 + (y2 - y1) * t;
        if (enXY(ix, iy)) {
          return { aire: false, choque: { fraccion: f1 + (f2 - f1) * Math.max(0, Math.min(1, t)), normal: [0, 0, -1], empiezaSolido: false } };
        }
      }
    }
    return { aire: false, choque: { fraccion: f1, normal: normalEntrada || [0, 0, 1], empiezaSolido: !normalEntrada } };
  } // Cerramos función revisarHojaTechoLevantado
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
    if (!Number.isFinite(x1) || !Number.isFinite(y1) || !Number.isFinite(z1) ||
        !Number.isFinite(x2) || !Number.isFinite(y2) || !Number.isFinite(z2)) return false;
    // Abrimos bucle (iteramos mientras el segmento quede de un solo lado; recursión solo al cortar un plano)
    while (n >= 0) {
      const p = nodos0[n * 3];
      const nx = planos[p * 4], ny = planos[p * 4 + 1], nz = planos[p * 4 + 2], d = planos[p * 4 + 3];
      const t1 = nx * x1 + ny * y1 + nz * z1 - d;
      const t2 = nx * x2 + ny * y2 + nz * z2 - d;
      if (!Number.isFinite(t1) || !Number.isFinite(t2)) return false;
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
    if (contenido === -2) {
      if (techosMapa.length) {
        const rev = revisarHojaTechoLevantado(x1, y1, z1, x2, y2, z2, 0, 1, null);
        if (rev.aire) return true;
      }
      return false;
    }
    return true;
  } // Cerramos función segmentoLibre

  // Abrimos función: primer choque de un PUNTO que va de p1 a p2 por el árbol visual (casco 0, el de las balas y
  // las granadas). Devuelve { fraccion, normal } del primer sólido, o null si el camino está libre.
  // "normalEntrada" es la cara por la que entró a la hoja actual (la del último plano que cruzó)
  function primerChoque(n, x1, y1, z1, x2, y2, z2, f1, f2, normalEntrada) {
    if (!Number.isFinite(x1) || !Number.isFinite(y1) || !Number.isFinite(z1) ||
        !Number.isFinite(x2) || !Number.isFinite(y2) || !Number.isFinite(z2)) {
      return { fraccion: f1, normal: normalEntrada || [0, 0, 1], empiezaSolido: !normalEntrada };
    }
    // Abrimos bucle (igual que segmentoLibre, pero llevando la fracción recorrida)
    while (n >= 0) {
      const p = nodos0[n * 3];
      const nx = planos[p * 4], ny = planos[p * 4 + 1], nz = planos[p * 4 + 2], d = planos[p * 4 + 3];
      const t1 = nx * x1 + ny * y1 + nz * z1 - d;
      const t2 = nx * x2 + ny * y2 + nz * z2 - d;
      if (!Number.isFinite(t1) || !Number.isFinite(t2)) {
        return { fraccion: f1, normal: normalEntrada || [0, 0, 1], empiezaSolido: !normalEntrada };
      }
      if (t1 >= 0 && t2 >= 0) { n = nodos0[n * 3 + 1]; continue; }
      if (t1 < 0 && t2 < 0) { n = nodos0[n * 3 + 2]; continue; }
      const f = t1 / (t1 - t2);
      const mx = x1 + (x2 - x1) * f, my = y1 + (y2 - y1) * f, mz = z1 + (z2 - z1) * f;
      const fm = f1 + (f2 - f1) * f;
      const cerca = t1 >= 0 ? nodos0[n * 3 + 1] : nodos0[n * 3 + 2];
      const lejos = t1 >= 0 ? nodos0[n * 3 + 2] : nodos0[n * 3 + 1];
      const choque = primerChoque(cerca, x1, y1, z1, mx, my, mz, f1, fm, normalEntrada);
      if (choque) return choque;
      // Pasamos al otro lado del plano: si ahí hay sólido, esta cara es la del choque
      normalEntrada = t1 >= 0 ? [nx, ny, nz] : [-nx, -ny, -nz];
      n = lejos; x1 = mx; y1 = my; z1 = mz; f1 = fm;
    } // Cerramos bucle
    const contenido = hojas0[-(n + 1)];
    // Abrimos condicional: hoja sólida (o cielo) → choque al entrar a ella (respetando techos levantados)
    if (contenido === -6) return { fraccion: f1, normal: normalEntrada || [0, 0, 1], empiezaSolido: !normalEntrada };
    if (contenido === -2) {
      if (techosMapa.length) {
        const rev = revisarHojaTechoLevantado(x1, y1, z1, x2, y2, z2, f1, f2, normalEntrada);
        if (rev.aire) return null;
        return rev.choque;
      }
      return { fraccion: f1, normal: normalEntrada || [0, 0, 1], empiezaSolido: !normalEntrada };
    } // Cerramos condicional de hoja sólida
    return null;
  } // Cerramos función primerChoque

  // Abrimos función: fracción de entrada de un segmento a una caja y la cara por la que entra (null si no la cruza)
  function entradaCaja(a, b, caja) {
    let t0 = 0, t1 = 1, eje = -1, signo = 0;
    // Abrimos bucle por los tres ejes (método de las franjas)
    for (let k = 0; k < 3; k++) {
      const d = b[k] - a[k];
      if (Math.abs(d) < 1e-6) { if (a[k] < caja.min[k] || a[k] > caja.max[k]) return null; continue; }
      let ta = (caja.min[k] - a[k]) / d, tb = (caja.max[k] - a[k]) / d;
      let s = -1;
      if (ta > tb) { [ta, tb] = [tb, ta]; s = 1; }
      if (ta > t0) { t0 = ta; eje = k; signo = s; }
      t1 = Math.min(t1, tb);
      if (t0 > t1) return null;
    } // Cerramos bucle de ejes
    if (eje < 0) return { fraccion: 0, normal: [0, 0, 1], empiezaSolido: true };
    const normal = [0, 0, 0];
    normal[eje] = signo;
    return { fraccion: t0, normal, empiezaSolido: false };
  } // Cerramos función entradaCaja

  // Abrimos función pública: traza un punto de "a" a "b" (granadas). Mismo formato que col.trazar:
  // { fraccion, fin, normal, todoSolido }
  function trazarPunto(a, b) {
    let mejor = primerChoque(raiz0, a[0], a[1], a[2], b[0], b[1], b[2], 0, 1, null);
    // Abrimos bucle: las paredes que son entidades (func_wall) también frenan
    for (const caja of cajasVista) {
      const c = entradaCaja(a, b, caja);
      if (c && (!mejor || c.fraccion < mejor.fraccion)) mejor = c;
    } // Cerramos bucle de cajas
    if (!mejor) return { fraccion: 1, fin: [b[0], b[1], b[2]], normal: [0, 0, 0], todoSolido: false };
    const f = Math.max(0, mejor.fraccion);
    // Abrimos el contenedor objeto resultado del trazado
    return {
      fraccion: f,
      fin: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f],
      normal: mejor.normal,
      todoSolido: Boolean(mejor.empiezaSolido)
    }; // Cerramos el contenedor objeto resultado
  } // Cerramos función trazarPunto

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
      for (let k = offsets[n]; k < offsets[n + 1]; k++) {
        if (tipos[k] === 2 && !agachados[n] && !agachados[destinos[k]]) tipos[k] = 0;
      }
    } // Cerramos bucle de tramos
  } // Cerramos condicional de techos levantados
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
    // Abrimos bucle por radios crecientes de celdas (sigue expandiendo si el mejor candidato está más lejos por diferencia en Z)
    for (let r = 0; r <= 6; r += 2) {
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
      if (mejor >= 0 && mejorD <= (r + 1) * CELDA) break;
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
          const dz = Math.abs(pos[n * 3 + 2] - z);
          if (dz > alto) continue;
          const d = Math.hypot(pos[n * 3] - x, pos[n * 3 + 1] - y);
          if (d <= radio) lista.push([n, d + dz * 2.5]);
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

    vaciar() {
      this.claves.length = 0;
      this.nodos.length = 0;
    }

    get largo() {
      return this.nodos.length;
    }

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

  // Abrimos función: costo de recorrer el tramo k (de n a v), igual para A* y para los campos de distancia
  function costoTramo(n, v, k) {
    const largo = Math.hypot(pos[v * 3] - pos[n * 3], pos[v * 3 + 1] - pos[n * 3 + 1], pos[v * 3 + 2] - pos[n * 3 + 2]);
    // Saltar cuesta más que caminar (se arriesga a caer y hay que esperar turno): solo saltan si ahorran bastante
    return esSalto(tipos[k]) ? largo * 1.4 + 70 + carreraDe(tipos[k]) * 0.5 : largo * (tipos[k] === 2 ? 1.3 : 1);
  } // Cerramos función costoTramo

  // Abrimos función: ¿este tramo está prohibido ahora? (saltos que fallaron varias veces; vencen solos)
  function tramoProhibido(opciones, n, v) {
    const mapa = opciones.tramosProhibidos;
    if (!mapa) return false;
    const vence = mapa.get(n * 65536 + v);
    return vence !== undefined && vence > (opciones.ahora || 0);
  } // Cerramos función tramoProhibido

  // Abrimos función: prepara una búsqueda A* (todavía no recorre nada)
  // opciones.semilla + opciones.ruido: cada bot "prefiere" caminos un poco distintos (no van en fila india)
  // opciones.evitar: Set de puntos que ya usan otros (se recargan para que se abran y rodeen)
  // opciones.prohibir: Set de puntos donde se trabó hace poco (muy caros)
  // opciones.tramosProhibidos + opciones.ahora: Map tramo → hasta cuándo está prohibido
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
    // Heurística "ponderada": empuja la búsqueda hacia el destino (recorre muchos menos puntos a cambio de
    // caminos apenas más largos; con el ruido personal de cada bot no se nota)
    const peso = opciones.pesoHeuristica || 1;
    const h = (n) => peso * Math.hypot(pos[n * 3] - hx, pos[n * 3 + 1] - hy, pos[n * 3 + 2] - hz);
    // Abrimos condicional: si es nueva (o si otra búsqueda le pisó los arreglos compartidos) arranca de cero
    if (b.gen !== generacion || b.gen === 0) {
      generacion++;
      b.gen = generacion;
      monticuloCompartido.vaciar();
      gCompartido[desde] = 0;
      previoCompartido[desde] = -1;
      genVisto[desde] = b.gen;
      monticuloCompartido.empujar(desde, h(desde));
      b.masCerca = desde;
      b.masCercaH = h(desde);
    } // Cerramos condicional de inicio
    const semilla = opciones.semilla || 0, ruido = opciones.ruido || 0, evitar = opciones.evitar || null, prohibir = opciones.prohibir || null;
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
      const hn = h(n);
      if (hn < b.masCercaH) { b.masCercaH = hn; b.masCerca = n; }
      // Abrimos bucle de vecinos
      for (let k = offsets[n]; k < offsets[n + 1]; k++) {
        const v = destinos[k];
        if (genCerrado[v] === gen) continue;
        let costo = costoTramo(n, v, k);
        // Un salto que falló varias veces se penaliza fuerte en vez de cortarse del todo (así nunca pierden el único acceso)
        if (tramoProhibido(opciones, n, v)) costo += 2500;
        if (ruido) costo += costo * ruido * ((Math.imul(v + 1, 2654435761) ^ semilla) >>> 0) / 4294967296;
        if (evitar && evitar.has(v)) costo += 70;
        if (prohibir && prohibir.has(v)) costo += 600;
        const ng = gCompartido[n] + costo;
        // Abrimos condicional: camino más corto hasta v (o primera vez que lo tocamos en esta búsqueda)
        if (genVisto[v] !== gen || ng < gCompartido[v]) {
          genVisto[v] = gen;
          gCompartido[v] = ng;
          previoCompartido[v] = n;
          monticuloCompartido.empujar(v, ng + h(v));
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
  const entradasTramo = new Uint32Array(destinos.length);
  // Abrimos bloque: armado de la red invertida (formato compacto por punto de llegada)
  {
    const cuenta = new Uint32Array(cantidad);
    for (let k = 0; k < destinos.length; k++) cuenta[destinos[k]]++;
    for (let v = 0; v < cantidad; v++) entradasOffsets[v + 1] = entradasOffsets[v] + cuenta[v];
    const lleno = new Uint32Array(cantidad);
    // Abrimos bucle por cada punto de salida y sus tramos
    for (let n = 0; n < cantidad; n++) {
      for (let k = offsets[n]; k < offsets[n + 1]; k++) {
        const v = destinos[k];
        const i = entradasOffsets[v] + lleno[v]++;
        entradasOrigen[i] = n;
        entradasTramo[i] = k;
      }
    } // Cerramos bucle de la red invertida
  } // Cerramos bloque de armado

  // Campos ya usados que se pueden reciclar (sus arreglos se reutilizan en vez de crear otros nuevos)
  const camposLibres = [];

  // Abrimos función: prepara un campo de distancia hacia "objetivo" (recicla uno libre si hay)
  function crearCampo(objetivo, opciones = {}) {
    let campo = camposLibres.pop();
    // Abrimos condicional: si no hay ninguno para reciclar, creamos uno con sus arreglos
    if (!campo) {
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
    let usados = 0;
    // Abrimos bucle de Dijkstra sobre la red invertida
    while (monticulo.largo && usados < maximo) {
      const v = monticulo.sacar();
      if (cerrado[v]) continue;
      cerrado[v] = 1;
      usados++;
      // Abrimos bucle: todos los puntos desde los que se llega a v
      for (let i = entradasOffsets[v]; i < entradasOffsets[v + 1]; i++) {
        const n = entradasOrigen[i];
        if (cerrado[n]) continue;
        let paso = costoTramo(n, v, entradasTramo[i]);
        if (tramoProhibido(opciones, n, v)) paso += 2500;
        const nd = dist[v] + paso;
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
      for (let k = entradasOffsets[v]; k < entradasOffsets[v + 1]; k++) {
        const n = entradasOrigen[k];
        if (bunkerDeNodo[n] !== i) pares.push({ afuera: n, adentro: v });
      }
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
      const mejor = g.pares.slice().sort((x, y) => {
        const a = punto(x.afuera), c = punto(y.afuera);
        return Math.hypot(a[0] - cx, a[1] - cy) - Math.hypot(c[0] - cx, c[1] - cy);
      })[0];
      return { afuera: mejor.afuera, adentro: mejor.adentro, centro: [cx, cy, punto(mejor.adentro)[2]] };
    }); // Cerramos el contenedor array listaEntradas
  }); // Cerramos bucle por bunker

  return { escala, esSalto, carreraDe, pisoPrincipal, col, seVen, trazarPunto, nodoCercano, nodosCerca, enBunker, bunkerDe,
    crearBusqueda, avanzarBusqueda, crearCampo, avanzarCampo, caminoDesdeCampo, liberarCampo, buscarCamino, tipoTramo, punto, centroNodo, esAgachado, cantidad, spawns, bunkers, aMundo, desdeMundo };
} // Cerramos la función crearNavegacionBots
