// compilar-bsp.mjs — Mini compilador BSP30 (GoldSrc) para mapas hechos con bloques convexos.
// Entrada: lista de bloques (cada uno = planos con normal hacia afuera) + entidades + texturas.
// Salida: ArrayBuffer .bsp con caras visibles, árbol visual (casco 0), clipnodes (cascos 1-3), luz horneada.
// Todo en unidades de GoldSrc (Z arriba).

const EPS = 0.01;

// Abrimos contenedor array CASCOS: medias medidas de cada casco (0 = punto, 1 = parado, 2 = grande, 3 = agachado)
export const CASCOS = [[0, 0, 0], [16, 16, 36], [32, 32, 32], [16, 16, 18]]; // Cerramos contenedor array CASCOS

// ------------------------------------------------------------------------------------------
// Geometría básica
// ------------------------------------------------------------------------------------------
const punto = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cruz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const normalizar = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

// Abrimos función: polígono enorme sobre un plano (punto de partida para recortar)
function poligonoBase(n, d) {
    // Abrimos condicional: eje más alineado con la normal para armar la base
    let arriba = Math.abs(n[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1];
    // Cerramos condicional
    const u = normalizar(cruz(arriba, n));
    const v = cruz(n, u);
    const c = [n[0] * d, n[1] * d, n[2] * d];
    const R = 65536;
    // Abrimos contenedor array (4 esquinas en sentido horario visto desde el frente)
    return [
        [c[0] - u[0] * R + v[0] * R, c[1] - u[1] * R + v[1] * R, c[2] - u[2] * R + v[2] * R],
        [c[0] + u[0] * R + v[0] * R, c[1] + u[1] * R + v[1] * R, c[2] + u[2] * R + v[2] * R],
        [c[0] + u[0] * R - v[0] * R, c[1] + u[1] * R - v[1] * R, c[2] + u[2] * R - v[2] * R],
        [c[0] - u[0] * R - v[0] * R, c[1] - u[1] * R - v[1] * R, c[2] - u[2] * R - v[2] * R]
    ]; // Cerramos contenedor array
} // Cerramos función poligonoBase

// Abrimos función: parte un polígono con un plano → { frente, atras } (null si no queda nada)
export function partirPoligono(w, n, d, eps = EPS) {
    const dist = w.map((p) => punto(p, n) - d);
    let hayF = false, hayA = false;
    // Abrimos bucle de clasificación
    for (const x of dist) { if (x > eps) hayF = true; if (x < -eps) hayA = true; }
    // Cerramos bucle de clasificación
    if (!hayF && !hayA) return { frente: null, atras: null, coplanar: true };
    if (!hayA) return { frente: w, atras: null };
    if (!hayF) return { frente: null, atras: w };
    // Abrimos contenedores array de los dos pedazos
    const f = [], a = []; // Cerramos contenedores array
    // Abrimos bucle de aristas del polígono
    for (let i = 0; i < w.length; i++) {
        const p = w[i], q = w[(i + 1) % w.length];
        const dp = dist[i], dq = dist[(i + 1) % w.length];
        if (dp >= -eps) f.push(p);
        if (dp <= eps) a.push(p);
        // Abrimos condicional: la arista cruza el plano
        if ((dp > eps && dq < -eps) || (dp < -eps && dq > eps)) {
            const t = dp / (dp - dq);
            const m = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
            f.push(m); a.push(m);
        } // Cerramos condicional de cruce
    } // Cerramos bucle de aristas
    return { frente: f.length >= 3 ? f : null, atras: a.length >= 3 ? a : null };
} // Cerramos función partirPoligono

// Abrimos función: polígonos (caras) de un bloque convexo definido por planos
export function carasDeBloque(planos) {
    // Abrimos mapeo de planos a polígonos
    return planos.map((p, i) => {
        let w = poligonoBase(p.n, p.d);
        // Abrimos bucle: recortamos con los demás planos (nos quedamos con lo de atrás)
        for (let j = 0; j < planos.length && w; j++) {
            if (j === i) continue;
            w = partirPoligono(w, planos[j].n, planos[j].d, 0.001).atras;
        } // Cerramos bucle de recorte
        return w;
    }); // Cerramos mapeo
} // Cerramos función carasDeBloque

// Abrimos función area
const area = (w) => {
    let s = [0, 0, 0];
    // Abrimos bucle de triángulos del abanico
    for (let i = 1; i + 1 < w.length; i++) {
        const c = cruz([w[i][0] - w[0][0], w[i][1] - w[0][1], w[i][2] - w[0][2]], [w[i + 1][0] - w[0][0], w[i + 1][1] - w[0][1], w[i + 1][2] - w[0][2]]);
        s = [s[0] + c[0], s[1] + c[1], s[2] + c[2]];
    } // Cerramos bucle de triángulos
    return Math.hypot(s[0], s[1], s[2]) / 2;
}; // Cerramos función area
// Abrimos función centroide
const centroide = (w) => {
    const c = [0, 0, 0];
    for (const p of w) { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; }
    return [c[0] / w.length, c[1] / w.length, c[2] / w.length];
}; // Cerramos función centroide

// Abrimos función: vértices únicos de una lista de polígonos
function verticesDe(polis) {
    const mapa = new Map();
    // Abrimos bucle de polígonos
    for (const w of polis) {
        if (!w) continue;
        for (const p of w) mapa.set(p.map((x) => Math.round(x * 64)).join(","), p);
    } // Cerramos bucle de polígonos
    return [...mapa.values()];
} // Cerramos función verticesDe

// ------------------------------------------------------------------------------------------
// Bloques para un casco: planos corridos por la caja del jugador + biseles en los 6 ejes
// ------------------------------------------------------------------------------------------
// Abrimos función: prepara un bloque (planos, vértices y caja) para el casco indicado
function bloqueParaCasco(b, casco) {
    const [hx, hy, hz] = CASCOS[casco];
    // Abrimos mapeo de planos corridos (suma de Minkowski con la caja del casco)
    const planos = b.planos.map((p) => ({ n: p.n, d: p.d + hx * Math.abs(p.n[0]) + hy * Math.abs(p.n[1]) + hz * Math.abs(p.n[2]) }));
    // Cerramos mapeo
    const vb = verticesDe(carasDeBloque(b.planos));
    const min = [0, 1, 2].map((k) => Math.min(...vb.map((v) => v[k])) - CASCOS[casco][k]);
    const max = [0, 1, 2].map((k) => Math.max(...vb.map((v) => v[k])) + CASCOS[casco][k]);
    // Abrimos bucle: biseles en los ejes (si el bloque no tiene ya ese plano)
    for (let k = 0; k < 3; k++) {
        // Abrimos bucle sobre los dos sentidos del eje
        for (const s of [1, -1]) {
            const n = [0, 0, 0]; n[k] = s;
            const d = s > 0 ? max[k] : -min[k];
            if (!planos.some((p) => Math.abs(p.n[k] - s) < 1e-6 && Math.abs(p.d - d) < 1e-3)) planos.push({ n, d });
        } // Cerramos bucle de sentidos
    } // Cerramos bucle de ejes
    const vertices = verticesDe(carasDeBloque(planos));
    return { planos, vertices, min, max, contenido: b.contenido ?? -2 };
} // Cerramos función bloqueParaCasco

// ------------------------------------------------------------------------------------------
// Tabla de planos del .bsp (con los planos de eje siempre con normal positiva)
// ------------------------------------------------------------------------------------------
// Abrimos clase TablaPlanos
class TablaPlanos {
    // Abrimos constructor
    constructor() {
        this.lista = []; // { n, d, tipo }
        this.indice = new Map();
    } // Cerramos constructor

    // Abrimos método: devuelve { i, invertido } para un plano (n, d)
    buscar(n, d) {
        let nn = n.slice(), dd = d, invertido = false;
        const ax = [Math.abs(n[0]), Math.abs(n[1]), Math.abs(n[2])];
        let tipo;
        // Abrimos condicional: plano alineado con un eje o general
        if (ax[0] > 0.99999) tipo = 0; else if (ax[1] > 0.99999) tipo = 1; else if (ax[2] > 0.99999) tipo = 2;
        else tipo = 3 + (ax[0] >= ax[1] && ax[0] >= ax[2] ? 0 : (ax[1] >= ax[2] ? 1 : 2));
        // Cerramos condicional
        const dominante = tipo < 3 ? tipo : tipo - 3;
        // Abrimos condicional: normal "positiva" en su eje dominante
        if (nn[dominante] < 0) { nn = nn.map((x) => -x); dd = -dd; invertido = true; }
        // Cerramos condicional
        if (tipo < 3) { nn = [0, 0, 0]; nn[tipo] = 1; }
        const clave = nn.map((x) => Math.round(x * 1e5)).join(",") + "|" + Math.round(dd * 100);
        // Abrimos condicional: plano nuevo
        if (!this.indice.has(clave)) {
            this.indice.set(clave, this.lista.length);
            this.lista.push({ n: nn, d: dd, tipo });
        } // Cerramos condicional de plano nuevo
        return { i: this.indice.get(clave), invertido };
    } // Cerramos método buscar
} // Cerramos clase TablaPlanos

// ------------------------------------------------------------------------------------------
// Árbol BSP de sólidos (mismo algoritmo para el casco 0 y los clipnodes)
// ------------------------------------------------------------------------------------------
// Abrimos función: parte un poliedro convexo (lista de caras {n, d, w}) en frente/atrás de un plano
function partirPoliedro(poli, n, d) {
    // Abrimos contenedores array de los dos poliedros
    const fr = [], at = []; // Cerramos contenedores array
    // Abrimos bucle de caras
    for (const c of poli) {
        const r = partirPoligono(c.w, n, d);
        if (r.frente) fr.push({ n: c.n, d: c.d, w: r.frente });
        if (r.atras) at.push({ n: c.n, d: c.d, w: r.atras });
    } // Cerramos bucle de caras
    let tapa = poligonoBase(n, d);
    // Abrimos bucle: la tapa queda dentro del poliedro original
    for (const c of poli) { if (!tapa) break; tapa = partirPoligono(tapa, c.n, c.d, 0.001).atras; }
    // Cerramos bucle de tapa
    // Abrimos condicional: agregamos la tapa a los dos lados
    if (tapa) {
        at.push({ n, d, w: tapa });
        fr.push({ n: n.map((x) => -x), d: -d, w: tapa.slice().reverse() });
    } // Cerramos condicional de tapa
    return { frente: fr, atras: at };
} // Cerramos función partirPoliedro

// Abrimos función: arma el árbol de un casco. emitirNodo(plano, frente, atras) y emitirHoja(contenido) devuelven índices
function armarArbol(bloques, cajaRaiz, tabla, emitirNodo, emitirHoja, estad) {
    const [mn, mx] = cajaRaiz;
    // Abrimos contenedor array: poliedro raíz (caja)
    const raiz = [
        { n: [1, 0, 0], d: mx[0] }, { n: [-1, 0, 0], d: -mn[0] },
        { n: [0, 1, 0], d: mx[1] }, { n: [0, -1, 0], d: -mn[1] },
        { n: [0, 0, 1], d: mx[2] }, { n: [0, 0, -1], d: -mn[2] }
    ]; // Cerramos contenedor array
    const carasRaiz = carasDeBloque(raiz);
    raiz.forEach((p, i) => { p.w = carasRaiz[i]; });

    // Abrimos función recursiva
    const construir = (lista, poli, prof) => {
        estad.nodos++;
        const VR = verticesDe(poli.map((c) => c.w));
        // Abrimos filtro: bloques que de verdad se tocan con la región
        const vivos = [];
        // Abrimos bucle de bloques
        for (const b of lista) {
            let separado = false;
            // Abrimos bucle: ¿la región queda toda delante de un plano del bloque?
            for (const p of b.planos) {
                let todos = true;
                for (const v of VR) if (punto(v, p.n) - p.d < -EPS) { todos = false; break; }
                if (todos) { separado = true; break; }
            } // Cerramos bucle de planos del bloque
            // Abrimos condicional: ¿el bloque queda todo delante de una cara de la región?
            if (!separado) {
                // Abrimos bucle: for (const c of poli)
                for (const c of poli) {
                    let todos = true;
                    for (const v of b.vertices) if (punto(v, c.n) - c.d < -EPS) { todos = false; break; }
                    if (todos) { separado = true; break; }
                } // Cerramos bucle (for (const c of poli))
            } // Cerramos condicional
            if (!separado) vivos.push(b);
        } // Cerramos bucle de bloques
        if (!vivos.length) return emitirHoja(-1);
        // Abrimos bucle: ¿algún bloque contiene toda la región? → hoja sólida
        for (const b of vivos) {
            let contiene = true;
            // Abrimos bucle: for (const p of b.planos)
            for (const p of b.planos) {
                for (const v of VR) if (punto(v, p.n) - p.d > EPS) { contiene = false; break; }
                if (!contiene) break;
            } // Cerramos bucle (for (const p of b.planos))
            if (contiene) return emitirHoja(b.contenido);
        } // Cerramos bucle de contención

        // Candidatos: planos de los bloques vivos que cortan la región
        const candidatos = new Map();
        // Abrimos bucle de bloques vivos
        for (const b of vivos) {
            // Abrimos bucle de planos
            for (const p of b.planos) {
                const { i, invertido } = tabla.buscar(p.n, p.d);
                if (candidatos.has(i)) continue;
                const pl = tabla.lista[i];
                let f = false, a = false;
                for (const v of VR) { const x = punto(v, pl.n) - pl.d; if (x > EPS) f = true; else if (x < -EPS) a = true; if (f && a) break; }
                if (f && a) candidatos.set(i, pl);
            } // Cerramos bucle de planos
        } // Cerramos bucle de bloques vivos
        // Elegimos el que menos bloques corta (y mejor balancea); preferimos los de eje
        let mejor = -1, mejorPuntaje = Infinity;
        const lista2 = [...candidatos.entries()];
        // Abrimos bucle de candidatos
        for (const [i, pl] of lista2) {
            let fr = 0, at = 0, cortes = 0;
            // Abrimos bucle de bloques vivos
            for (const b of vivos) {
                let f = false, a = false;
                for (const v of b.vertices) { const x = punto(v, pl.n) - pl.d; if (x > EPS) f = true; else if (x < -EPS) a = true; if (f && a) break; }
                if (f && a) cortes++; else if (f) fr++; else at++;
            } // Cerramos bucle de bloques vivos
            const puntaje = cortes * 5 + Math.abs(fr - at) + (pl.tipo < 3 ? 0 : 12);
            if (puntaje < mejorPuntaje) { mejorPuntaje = puntaje; mejor = i; }
        } // Cerramos bucle de candidatos
        if (mejor < 0) throw new Error("sin plano para partir (región degenerada)");
        const pl = tabla.lista[mejor];
        const { frente, atras } = partirPoliedro(poli, pl.n, pl.d);
        const lf = [], la = [];
        // Abrimos bucle: repartimos los bloques a cada lado
        for (const b of vivos) {
            let f = false, a = false;
            for (const v of b.vertices) { const x = punto(v, pl.n) - pl.d; if (x > EPS) f = true; else if (x < -EPS) a = true; }
            if (f) lf.push(b);
            if (a) la.push(b);
        } // Cerramos bucle de reparto
        // Abrimos función cajaReg
        const cajaReg = (pp) => {
            const vs = verticesDe(pp.map((c) => c.w));
            return [[0, 1, 2].map((k) => Math.min(...vs.map((v) => v[k]))), [0, 1, 2].map((k) => Math.max(...vs.map((v) => v[k])))];
        }; // Cerramos función cajaReg
        return emitirNodo(mejor, () => construir(lf, frente, prof + 1), () => construir(la, atras, prof + 1), cajaReg(poli));
    }; // Cerramos función recursiva construir
    return construir(bloques, raiz, 0);
} // Cerramos función armarArbol

// ------------------------------------------------------------------------------------------
// Texturas: cuantización a 256 colores (corte por la mediana) y miptex con 4 niveles
// ------------------------------------------------------------------------------------------
// Abrimos función: paleta de hasta 256 colores para una imagen RGB
function paletaMediana(rgb, cantidad = 256) {
    const pix = [];
    for (let i = 0; i < rgb.length; i += 3) pix.push([rgb[i], rgb[i + 1], rgb[i + 2]]);
    // Abrimos contenedor array de cajas a partir
    let cajas = [pix]; // Cerramos contenedor array
    // Abrimos bucle: partimos la caja con más rango hasta llegar a la cantidad
    while (cajas.length < cantidad) {
        let mejor = -1, rango = 0, eje = 0;
        // Abrimos bucle de cajas
        cajas.forEach((c, i) => {
            if (c.length < 2) return;
            // Abrimos bucle: for (let k = 0; k < 3; k++)
            for (let k = 0; k < 3; k++) {
                let lo = 255, hi = 0;
                for (const p of c) { if (p[k] < lo) lo = p[k]; if (p[k] > hi) hi = p[k]; }
                if (hi - lo > rango) { rango = hi - lo; mejor = i; eje = k; }
            } // Cerramos bucle (for (let k = 0; k < 3; k++))
        }); // Cerramos bucle de cajas
        if (mejor < 0 || rango < 1) break;
        const c = cajas[mejor].sort((a, b) => a[eje] - b[eje]);
        const m = c.length >> 1;
        cajas.splice(mejor, 1, c.slice(0, m), c.slice(m));
    } // Cerramos bucle de cortes
    // Abrimos mapeo: color promedio de cada caja
    const paleta = cajas.map((c) => [0, 1, 2].map((k) => Math.round(c.reduce((s, p) => s + p[k], 0) / c.length)));
    // Cerramos mapeo
    while (paleta.length < 256) paleta.push([0, 0, 0]);
    return paleta;
} // Cerramos función paletaMediana

// Abrimos función: índice del color más cercano (con caché)
function cuantizador(paleta) {
    const cache = new Map();
    // Abrimos función anónima
    return (r, g, b) => {
        const k = (r << 16) | (g << 8) | b;
        let i = cache.get(k);
        // Abrimos condicional: buscamos el más cercano
        if (i === undefined) {
            let md = Infinity;
            for (let j = 0; j < 255; j++) { const p = paleta[j]; const d = (p[0] - r) ** 2 + (p[1] - g) ** 2 + (p[2] - b) ** 2; if (d < md) { md = d; i = j; } }
            cache.set(k, i);
        } // Cerramos condicional
        return i;
    }; // Cerramos función anónima
} // Cerramos función cuantizador

// Abrimos función: miptex embebido (nombre, ancho, alto, rgb Uint8Array) → bytes
function armarMiptex(nombre, ancho, alto, rgb) {
    const paleta = paletaMediana(rgb, 255);
    const q = cuantizador(paleta);
    // Abrimos contenedor array con los 4 niveles
    const niveles = []; // Cerramos contenedor array
    // Abrimos bucle de niveles mip (promedio de bloques 2^k)
    for (let k = 0; k < 4; k++) {
        const s = 1 << k, w = ancho >> k, h = alto >> k;
        const datos = new Uint8Array(w * h);
        // Abrimos bucle de píxeles del nivel
        for (let y = 0; y < h; y++) {
            // Abrimos bucle: for (let x = 0; x < w; x++)
            for (let x = 0; x < w; x++) {
                let r = 0, g = 0, b = 0;
                for (let yy = 0; yy < s; yy++) for (let xx = 0; xx < s; xx++) { const i = ((y * s + yy) * ancho + x * s + xx) * 3; r += rgb[i]; g += rgb[i + 1]; b += rgb[i + 2]; }
                const n = s * s;
                datos[y * w + x] = q(Math.round(r / n), Math.round(g / n), Math.round(b / n));
            } // Cerramos bucle (for (let x = 0; x < w; x++))
        } // Cerramos bucle de píxeles
        niveles.push(datos);
    } // Cerramos bucle de niveles
    const cab = 40;
    const tam = cab + niveles.reduce((s, n) => s + n.length, 0) + 2 + 768 + 2;
    const buf = new Uint8Array(tam);
    const dv = new DataView(buf.buffer);
    for (let i = 0; i < Math.min(15, nombre.length); i++) buf[i] = nombre.charCodeAt(i);
    dv.setUint32(16, ancho, true); dv.setUint32(20, alto, true);
    let off = cab;
    // Abrimos bucle: copiamos niveles y guardamos su offset
    niveles.forEach((n, k) => { dv.setUint32(24 + k * 4, off, true); buf.set(n, off); off += n.length; });
    // Cerramos bucle de niveles
    dv.setUint16(off, 256, true); off += 2;
    for (let j = 0; j < 256; j++) { buf[off++] = paleta[j][0]; buf[off++] = paleta[j][1]; buf[off++] = paleta[j][2]; }
    return buf;
} // Cerramos función armarMiptex

// ------------------------------------------------------------------------------------------
// Ejes de textura alineados al mundo (como el formato clásico de Valve)
// ------------------------------------------------------------------------------------------
// Abrimos función: ejes S/T para una normal
function ejesTextura(n, escala = 1) {
    const a = [Math.abs(n[0]), Math.abs(n[1]), Math.abs(n[2])];
    let s, t;
    // Abrimos condicional: eje dominante
    if (a[2] >= a[0] && a[2] >= a[1]) { s = [1, 0, 0]; t = [0, -1, 0]; }
    else if (a[0] >= a[1]) { s = [0, 1, 0]; t = [0, 0, -1]; }
    else { s = [1, 0, 0]; t = [0, 0, -1]; }
    // Cerramos condicional
    return { s: s.map((x) => x / escala), t: t.map((x) => x / escala) };
} // Cerramos función ejesTextura

// ------------------------------------------------------------------------------------------
// Compilador principal
// ------------------------------------------------------------------------------------------
// Abrimos función principal: compila el mapa
// opciones: { bloques, entidades, texturas: [{nombre, ancho, alto, rgb, escala}], luces, ambiente, sol, cajaRaiz, log }
export function compilarBsp(op) {
    const log = op.log || (() => {});
    const tabla = new TablaPlanos();
    const bloques = op.bloques;
    // Vértices y caras de cada bloque en el casco 0
    // Abrimos bucle de preparación de bloques
    bloques.forEach((b, i) => {
        b.indice = i;
        b.caras = carasDeBloque(b.planos);
        b.vertices = verticesDe(b.caras);
        b.min = [0, 1, 2].map((k) => Math.min(...b.vertices.map((v) => v[k])));
        b.max = [0, 1, 2].map((k) => Math.max(...b.vertices.map((v) => v[k])));
        // Abrimos condicional: bloque degenerado
        if (b.vertices.length < 4 || b.caras.filter(Boolean).length < 4) throw new Error(`bloque ${i} (${b.nombre || ""}) degenerado`);
        // Cerramos condicional
    }); // Cerramos bucle de preparación

    // === 1) Caras visibles ===
    const nombresTex = op.texturas.map((t) => t.nombre);
    // Abrimos contenedor array de caras finales
    const caras = []; // Cerramos contenedor array
    const solapan = (a, b, m = 1) => a.min[0] <= b.max[0] + m && a.max[0] >= b.min[0] - m && a.min[1] <= b.max[1] + m && a.max[1] >= b.min[1] - m && a.min[2] <= b.max[2] + m && a.max[2] >= b.min[2] - m;
    // Abrimos bucle de bloques visibles
    for (const A of bloques) {
        if (A.invisible) continue;
        const otros = bloques.filter((B) => B !== A && solapan(A, B));
        // Abrimos bucle de caras del bloque
        A.planos.forEach((p, k) => {
            const tex = p.tex;
            if (!tex || tex === "skip" || !A.caras[k]) return;
            let piezas = [A.caras[k]];
            // Abrimos bucle: recortamos contra cada bloque vecino
            for (const B of otros) {
                // Abrimos contenedor array de piezas que siguen
                const siguen = []; // Cerramos contenedor array
                // Abrimos bucle de piezas
                for (const w0 of piezas) {
                    let w = w0;
                    // Abrimos bucle de planos de B: lo de adelante queda afuera de B (se conserva)
                    for (const q of B.planos) {
                        const r = partirPoligono(w, q.n, q.d);
                        if (r.coplanar) continue;
                        if (r.frente) siguen.push(r.frente);
                        w = r.atras;
                        if (!w) break;
                    } // Cerramos bucle de planos de B
                    if (!w) continue;
                    // w está dentro (o sobre) B: ¿lo tapamos?
                    const c = centroide(w);
                    const adelante = [c[0] + p.n[0] * 0.5, c[1] + p.n[1] * 0.5, c[2] + p.n[2] * 0.5];
                    const dentro = B.planos.every((q) => punto(adelante, q.n) - q.d < -EPS);
                    const coplanarIgual = B.planos.some((q) => punto(q.n, p.n) > 0.9999 && Math.abs(q.d - p.d) < 0.01);
                    if (dentro || (coplanarIgual && B.indice < A.indice && !B.invisible)) continue;
                    siguen.push(w);
                } // Cerramos bucle de piezas
                piezas = siguen;
                if (!piezas.length) break;
            } // Cerramos bucle de vecinos
            // Subdividimos en una grilla de 224 unidades sobre los ejes de textura
            const escala = (op.texturas.find((t) => t.nombre === tex) || {}).escala || 1;
            const ejes = ejesTextura(p.n, escala);
            // Abrimos bucle sobre los ejes S y T
            for (const eje of [ejes.s, ejes.t]) {
                const e = normalizar(eje);
                const div = [];
                // Abrimos bucle de piezas
                for (const w of piezas) {
                    const proy = w.map((v) => punto(v, e));
                    const lo = Math.min(...proy), hi = Math.max(...proy);
                    let resto = w;
                    // Abrimos bucle de cortes cada 224
                    for (let x = (Math.floor(lo / 224) + 1) * 224; x < hi - 0.5 && resto; x += 224) {
                        const r = partirPoligono(resto, e, x);
                        if (r.atras) div.push(r.atras);
                        resto = r.frente;
                    } // Cerramos bucle de cortes
                    if (resto) div.push(resto);
                } // Cerramos bucle de piezas
                piezas = div;
            } // Cerramos bucle de ejes
            // Abrimos bucle: caras finales (descartamos astillas)
            for (const w of piezas) if (area(w) > 0.5) caras.push({ w, n: p.n, d: p.d, tex, ejes, bloque: A.indice });
            // Cerramos bucle de caras finales
        }); // Cerramos bucle de caras del bloque
    } // Cerramos bucle de bloques visibles
    log(`caras visibles: ${caras.length}`);

    // === 2) Árbol visual (casco 0) ===
    // Abrimos contenedores array de nodos y hojas del casco 0
    const nodos = [], hojas = [{ contenido: -2, min: [0, 0, 0], max: [0, 0, 0] }]; // Cerramos contenedores array
    const estad0 = { nodos: 0 };
    const b0 = bloques.map((b) => ({ planos: b.planos.map((p) => ({ n: p.n, d: p.d })), vertices: b.vertices, contenido: b.contenido ?? -2 }));
    const raiz0 = armarArbol(b0, op.cajaRaiz, tabla,
        // Abrimos función emitirNodo (casco 0)
        (plano, fFrente, fAtras, caja) => {
            const i = nodos.length;
            nodos.push({ plano, hijos: [0, 0], caja });
            nodos[i].hijos[0] = fFrente();
            nodos[i].hijos[1] = fAtras();
            return i;
        }, // Cerramos función emitirNodo
        // Abrimos función emitirHoja (casco 0): la hoja 0 es la sólida compartida
        (contenido) => {
            if (contenido === -2) return -1;
            hojas.push({ contenido, min: [0, 0, 0], max: [0, 0, 0] });
            return -hojas.length;
        }, // Cerramos función emitirHoja
        estad0);
    log(`casco 0: ${nodos.length} nodos, ${hojas.length} hojas`);

    // === 3) Clipnodes (cascos 1, 2 y 3) ===
    // Abrimos contenedor array de clipnodes
    const clipnodes = []; // Cerramos contenedor array
    // Abrimos contenedor array de raíces
    const raices = [raiz0 >= 0 ? raiz0 : 0, -1, -1, -1]; // Cerramos contenedor array
    // Abrimos bucle de cascos de colisión
    for (const casco of [1, 2, 3]) {
        const bc = bloques.filter((b) => !b.noColision).map((b) => bloqueParaCasco(b, casco));
        const est = { nodos: 0 };
        const ini = clipnodes.length;
        const r = armarArbol(bc, op.cajaRaiz, tabla,
            // Abrimos función emitirNodo (clipnode)
            (plano, fFrente, fAtras) => {
                const i = clipnodes.length;
                clipnodes.push({ plano, hijos: [0, 0] });
                clipnodes[i].hijos[0] = fFrente();
                clipnodes[i].hijos[1] = fAtras();
                return i;
            }, // Cerramos función emitirNodo
            (contenido) => (contenido === -2 || contenido === -6 ? -2 : -1),
            est);
        raices[casco] = r;
        log(`casco ${casco}: ${clipnodes.length - ini} clipnodes`);
    } // Cerramos bucle de cascos
    // Abrimos condicional: límite del formato
    if (clipnodes.length > 32767 || nodos.length > 32767) throw new Error("demasiados nodos para el formato BSP30");
    // Cerramos condicional

    // Corregimos el sentido de los hijos: el árbol se armó con el plano tal cual (tabla.lista ya es canónica)
    // (armarArbol parte siempre con el plano canónico, así que frente = hijos[0])

    // === 4) Luz horneada (luna + lámparas, con sombras trazando el árbol del casco 0) ===
    // Abrimos función: ¿el segmento a→b cruza algo sólido? (árbol del casco 0)
    const cruzaSolido = (a, b) => {
        // Abrimos función recursiva
        const rec = (n, p, q) => {
            // Abrimos bucle iterativo por el árbol
            while (n >= 0) {
                const pl = tabla.lista[nodos[n].plano];
                const t1 = punto(p, pl.n) - pl.d, t2 = punto(q, pl.n) - pl.d;
                if (t1 >= -0.01 && t2 >= -0.01) { n = nodos[n].hijos[0]; continue; }
                if (t1 < 0.01 && t2 < 0.01) { n = nodos[n].hijos[1]; continue; }
                const f = t1 / (t1 - t2);
                const m = [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, p[2] + (q[2] - p[2]) * f];
                const cerca = t1 >= 0 ? 0 : 1;
                if (rec(nodos[n].hijos[cerca], p, m)) return true;
                n = nodos[n].hijos[1 - cerca]; p = m;
            } // Cerramos bucle iterativo
            return hojas[-(n + 1)].contenido === -2;
        }; // Cerramos función recursiva
        return rec(raices[0], a, b);
    }; // Cerramos función cruzaSolido

    // Abrimos contenedor array de bytes de iluminación
    const luz = []; // Cerramos contenedor array
    const amb = op.ambiente || [18, 20, 26];
    const sol = op.sol; // { dir (hacia la luz), color [r,g,b] 0-255 }
    const luces = op.luces || [];
    // Abrimos bucle de caras: lightmap de cada una
    for (const c of caras) {
        const S = c.ejes.s, T = c.ejes.t;
        let minS = Infinity, maxS = -Infinity, minT = Infinity, maxT = -Infinity;
        // Abrimos bucle de vértices de la cara
        for (const v of c.w) {
            const s = punto(v, S), t = punto(v, T);
            minS = Math.min(minS, s); maxS = Math.max(maxS, s); minT = Math.min(minT, t); maxT = Math.max(maxT, t);
        } // Cerramos bucle de vértices
        const bS = Math.floor(minS / 16), bT = Math.floor(minT / 16);
        const anchoL = Math.ceil(maxS / 16) - bS + 1, altoL = Math.ceil(maxT / 16) - bT + 1;
        c.offLuz = luz.length;
        // Resolvemos el punto del plano con (s, t) dados: [S; T; n] p = [s, t, d]
        const M = [S, T, c.n];
        const det = punto(M[0], cruz(M[1], M[2]));
        const inv = [cruz(M[1], M[2]), cruz(M[2], M[0]), cruz(M[0], M[1])].map((r) => r.map((x) => x / det));
        // inv son columnas de la inversa
        const desde = (s, t) => [0, 1, 2].map((k) => inv[0][k] * s + inv[1][k] * t + inv[2][k] * c.d);
        const cc = centroide(c.w);
        // Abrimos bucle de texels de luz
        for (let j = 0; j < altoL; j++) {
            // Abrimos bucle: for (let i = 0; i < anchoL; i++)
            for (let i = 0; i < anchoL; i++) {
                let p = desde((bS + i) * 16, (bT + j) * 16);
                // Empujamos el texel hacia el centro de la cara si quedó afuera (evita sombras falsas en los bordes)
                p = [p[0] + (cc[0] - p[0]) * 0.02, p[1] + (cc[1] - p[1]) * 0.02, p[2] + (cc[2] - p[2]) * 0.02];
                const pe = [p[0] + c.n[0] * 2, p[1] + c.n[1] * 2, p[2] + c.n[2] * 2];
                let r = amb[0], g = amb[1], b = amb[2];
                // Abrimos condicional: luz de la luna
                if (sol) {
                    const nd = punto(c.n, sol.dir);
                    // Abrimos condicional: si nd > 0 && !cruzaSolido(pe, [pe[0] + sol.dir[0] * 4000, pe[1…
                    if (nd > 0 && !cruzaSolido(pe, [pe[0] + sol.dir[0] * 4000, pe[1] + sol.dir[1] * 4000, pe[2] + sol.dir[2] * 4000])) {
                        r += sol.color[0] * nd; g += sol.color[1] * nd; b += sol.color[2] * nd;
                    } // Cerramos condicional (nd > 0 && !cruzaSolido(pe, [pe[0] + sol…)
                    // Cielo: un poco de luz de arriba aunque haya sombra
                    const cielo = Math.max(0, c.n[2]) * 0.5 + 0.5;
                    r += (sol.cielo || [0, 0, 0])[0] * cielo; g += (sol.cielo || [0, 0, 0])[1] * cielo; b += (sol.cielo || [0, 0, 0])[2] * cielo;
                } // Cerramos condicional de luna
                // Abrimos bucle de lámparas
                for (const L of luces) {
                    const dx = L.o[0] - pe[0], dy = L.o[1] - pe[1], dz = L.o[2] - pe[2];
                    const d2 = dx * dx + dy * dy + dz * dz;
                    if (d2 > L.radio * L.radio) continue;
                    const d = Math.sqrt(d2) || 1;
                    const nd = (dx * c.n[0] + dy * c.n[1] + dz * c.n[2]) / d;
                    if (nd <= 0) continue;
                    const caida = Math.max(0, 1 - d / L.radio);
                    const k = nd * caida * caida * L.intensidad;
                    if (k < 1) continue;
                    if (cruzaSolido(pe, L.o)) continue;
                    r += L.color[0] * k / 255; g += L.color[1] * k / 255; b += L.color[2] * k / 255;
                } // Cerramos bucle de lámparas
                luz.push(Math.min(255, Math.round(r)), Math.min(255, Math.round(g)), Math.min(255, Math.round(b)));
            } // Cerramos bucle (for (let i = 0; i < anchoL; i++))
        } // Cerramos bucle de texels
    } // Cerramos bucle de caras
    log(`luz: ${luz.length / 3} texels`);

    // === 5) Armado de lumps ===
    // Vértices, aristas y surfedges
    // Abrimos contenedores array de geometría
    const verts = [], aristas = [[0, 0]], surfedges = []; // Cerramos contenedores array
    const idxVert = new Map();
    // Abrimos función vertice
    const vertice = (p) => {
        const k = p.map((x) => Math.round(x * 8)).join(",");
        if (!idxVert.has(k)) { idxVert.set(k, verts.length); verts.push(p); }
        return idxVert.get(k);
    }; // Cerramos función vertice
    // Texinfos (uno por textura y juego de ejes)
    // Abrimos contenedor array de texinfo
    const texinfos = []; // Cerramos contenedor array
    const idxTi = new Map();
    // Abrimos contenedor array de caras del lump
    const carasLump = []; // Cerramos contenedor array
    // Abrimos bucle de caras
    for (const c of caras) {
        const { i: iPlano, invertido } = tabla.buscar(c.n, c.d);
        const primera = surfedges.length;
        // Limpiamos vértices repetidos consecutivos
        const ws = [];
        for (const p of c.w) { const iv = vertice(p); if (ws[ws.length - 1] !== iv) ws.push(iv); }
        if (ws.length > 1 && ws[0] === ws[ws.length - 1]) ws.pop();
        if (ws.length < 3) continue;
        // Abrimos bucle de aristas de la cara
        for (let k = 0; k < ws.length; k++) {
            aristas.push([ws[k], ws[(k + 1) % ws.length]]);
            surfedges.push(aristas.length - 1);
        } // Cerramos bucle de aristas
        const mt = nombresTex.indexOf(c.tex);
        if (mt < 0) throw new Error("textura sin definir: " + c.tex);
        const clave = mt + "|" + c.ejes.s.join(",") + "|" + c.ejes.t.join(",");
        // Abrimos condicional: texinfo nuevo
        if (!idxTi.has(clave)) { idxTi.set(clave, texinfos.length); texinfos.push({ s: [...c.ejes.s, 0], t: [...c.ejes.t, 0], mt }); }
        // Cerramos condicional
        carasLump.push({ plano: iPlano, lado: invertido ? 1 : 0, primera, cant: ws.length, ti: idxTi.get(clave), offLuz: c.offLuz });
    } // Cerramos bucle de caras
    if (verts.length > 65535) throw new Error("demasiados vértices");

    // Entidades como texto
    const textoEnt = op.entidades.map((e) => "{\n" + Object.entries(e).map(([k, v]) => `"${k}" "${v}"\n`).join("") + "}\n").join("") + "\0";
    const bEnt = new TextEncoder().encode(textoEnt);

    // Abrimos función auxiliar: buffer con DataView de un tamaño dado
    const nuevo = (n) => { const u = new Uint8Array(n); return [u, new DataView(u.buffer)]; };
    // Cerramos función auxiliar
    // Planos (20 bytes)
    const [bPl, dPl] = nuevo(tabla.lista.length * 20);
    tabla.lista.forEach((p, i) => { dPl.setFloat32(i * 20, p.n[0], true); dPl.setFloat32(i * 20 + 4, p.n[1], true); dPl.setFloat32(i * 20 + 8, p.n[2], true); dPl.setFloat32(i * 20 + 12, p.d, true); dPl.setInt32(i * 20 + 16, p.tipo, true); });
    // Texturas
    const mips = op.texturas.map((t) => armarMiptex(t.nombre, t.ancho, t.alto, t.rgb));
    let tamTex = 4 + mips.length * 4;
    const offs = mips.map((m) => { const o = tamTex; tamTex += m.length; tamTex = (tamTex + 3) & ~3; return o; });
    const [bTx, dTx] = nuevo(tamTex);
    dTx.setInt32(0, mips.length, true);
    mips.forEach((m, i) => { dTx.setInt32(4 + i * 4, offs[i], true); bTx.set(m, offs[i]); });
    // Vértices
    const [bV, dV] = nuevo(verts.length * 12);
    verts.forEach((v, i) => { dV.setFloat32(i * 12, v[0], true); dV.setFloat32(i * 12 + 4, v[1], true); dV.setFloat32(i * 12 + 8, v[2], true); });
    // Nodos del casco 0 (24 bytes)
    const corto = (x) => Math.max(-32767, Math.min(32767, Math.round(x)));
    const [bN, dN] = nuevo(nodos.length * 24);
    // Abrimos bucle de nodos
    nodos.forEach((n, i) => {
        const b = i * 24;
        dN.setInt32(b, n.plano, true); dN.setInt16(b + 4, n.hijos[0], true); dN.setInt16(b + 6, n.hijos[1], true);
        for (let k = 0; k < 3; k++) { dN.setInt16(b + 8 + k * 2, corto(Math.floor(n.caja[0][k])), true); dN.setInt16(b + 14 + k * 2, corto(Math.ceil(n.caja[1][k])), true); }
        dN.setUint16(b + 20, 0, true); dN.setUint16(b + 22, 0, true);
    }); // Cerramos bucle de nodos
    // Texinfo (40 bytes)
    const [bTi, dTi] = nuevo(texinfos.length * 40);
    texinfos.forEach((t, i) => { for (let k = 0; k < 4; k++) { dTi.setFloat32(i * 40 + k * 4, t.s[k], true); dTi.setFloat32(i * 40 + 16 + k * 4, t.t[k], true); } dTi.setInt32(i * 40 + 32, t.mt, true); dTi.setInt32(i * 40 + 36, 0, true); });
    // Caras (20 bytes)
    const [bF, dF] = nuevo(carasLump.length * 20);
    // Abrimos bucle de caras del lump
    carasLump.forEach((c, i) => {
        const b = i * 20;
        dF.setUint16(b, c.plano, true); dF.setUint16(b + 2, c.lado, true); dF.setInt32(b + 4, c.primera, true); dF.setUint16(b + 8, c.cant, true); dF.setUint16(b + 10, c.ti, true);
        dF.setUint8(b + 12, 0); dF.setUint8(b + 13, 255); dF.setUint8(b + 14, 255); dF.setUint8(b + 15, 255);
        dF.setInt32(b + 16, c.offLuz, true);
    }); // Cerramos bucle de caras del lump
    // Iluminación
    const bL = new Uint8Array(luz);
    // Clipnodes (8 bytes)
    const [bC, dC] = nuevo(clipnodes.length * 8);
    clipnodes.forEach((c, i) => { dC.setInt32(i * 8, c.plano, true); dC.setInt16(i * 8 + 4, c.hijos[0], true); dC.setInt16(i * 8 + 6, c.hijos[1], true); });
    // Hojas (28 bytes)
    const [bH, dH] = nuevo(hojas.length * 28);
    hojas.forEach((h, i) => { dH.setInt32(i * 28, h.contenido, true); dH.setInt32(i * 28 + 4, -1, true); });
    // Aristas y surfedges
    const [bA, dA] = nuevo(aristas.length * 4);
    aristas.forEach((a, i) => { dA.setUint16(i * 4, a[0], true); dA.setUint16(i * 4 + 2, a[1], true); });
    const [bS, dS] = nuevo(surfedges.length * 4);
    surfedges.forEach((s, i) => dS.setInt32(i * 4, s, true));
    // Modelo 0 (64 bytes)
    const [bM, dM] = nuevo(64);
    const mins = [0, 1, 2].map((k) => Math.min(...bloques.filter((b) => !b.invisible).map((b) => b.min[k])));
    const maxs = [0, 1, 2].map((k) => Math.max(...bloques.filter((b) => !b.invisible).map((b) => b.max[k])));
    for (let k = 0; k < 3; k++) { dM.setFloat32(k * 4, mins[k] - 1, true); dM.setFloat32(12 + k * 4, maxs[k] + 1, true); }
    for (let k = 0; k < 4; k++) dM.setInt32(36 + k * 4, raices[k], true);
    dM.setInt32(52, hojas.length - 1, true); dM.setInt32(56, 0, true); dM.setInt32(60, carasLump.length, true);

    // Abrimos contenedor array de lumps en el orden de BSP30
    const lumps = [bEnt, bPl, bTx, bV, new Uint8Array(0), bN, bTi, bF, bL, bC, bH, new Uint8Array(0), bA, bS, bM]; // Cerramos contenedor array
    let tam = 4 + 15 * 8;
    const pos = lumps.map((l) => { const p = tam; tam += l.length; tam = (tam + 3) & ~3; return p; });
    const salida = new Uint8Array(tam);
    const ds = new DataView(salida.buffer);
    ds.setInt32(0, 30, true);
    // Abrimos bucle: directorio y datos de cada lump
    lumps.forEach((l, i) => { ds.setInt32(4 + i * 8, pos[i], true); ds.setInt32(8 + i * 8, l.length, true); salida.set(l, pos[i]); });
    // Cerramos bucle de lumps
    log(`bsp: ${(tam / 1024).toFixed(0)} KB, ${tabla.lista.length} planos, ${verts.length} vértices, ${carasLump.length} caras`);
    return { bsp: salida, caras, estad: { nodos: nodos.length, clipnodes: clipnodes.length } };
} // Cerramos función compilarBsp

// ------------------------------------------------------------------------------------------
// Primitivas de bloques
// ------------------------------------------------------------------------------------------
// Abrimos función: plano a partir de 3 puntos (orden antihorario visto desde afuera)
export function planoDe3(a, b, c) {
    const n = normalizar(cruz([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]));
    return { n, d: punto(n, a) };
} // Cerramos función planoDe3

// Abrimos función: elige la textura de una cara según hacia dónde mira
const texPara = (tex, n) => {
    if (typeof tex === "string") return tex;
    if (n[2] > 0.7) return tex.arriba || tex.lados;
    if (n[2] < -0.7) return tex.abajo || tex.lados;
    return tex.lados;
}; // Cerramos función texPara

// Abrimos función: centro de un polígono 2D
const centro2 = (pol) => [pol.reduce((s, p) => s + p[0], 0) / pol.length, pol.reduce((s, p) => s + p[1], 0) / pol.length];
// Cerramos función centro2

// Abrimos función: caja alineada a los ejes
export function caja(min, max, tex, extra = {}) {
    // Abrimos contenedor array de planos
    const planos = [
        { n: [1, 0, 0], d: max[0] }, { n: [-1, 0, 0], d: -min[0] },
        { n: [0, 1, 0], d: max[1] }, { n: [0, -1, 0], d: -min[1] },
        { n: [0, 0, 1], d: max[2] }, { n: [0, 0, -1], d: -min[2] }
    ]; // Cerramos contenedor array
    for (const p of planos) p.tex = texPara(tex, p.n);
    return { planos, ...extra };
} // Cerramos función caja

// Abrimos función: prisma vertical a partir de un polígono convexo en XY (antihorario visto desde arriba)
export function prismaZ(pol, z0, z1, tex, extra = {}) {
    // Abrimos contenedor array de planos (tapa y fondo)
    const planos = [{ n: [0, 0, 1], d: z1 }, { n: [0, 0, -1], d: -z0 }]; // Cerramos contenedor array
    const cen = centro2(pol);
    // Abrimos bucle de lados del polígono
    for (let i = 0; i < pol.length; i++) {
        const a = pol[i], b = pol[(i + 1) % pol.length];
        let n = normalizar([b[1] - a[1], -(b[0] - a[0]), 0]);
        if (n[0] * (cen[0] - a[0]) + n[1] * (cen[1] - a[1]) > 0) n = n.map((x) => -x); // la normal apunta hacia afuera
        planos.push({ n, d: n[0] * a[0] + n[1] * a[1] });
    } // Cerramos bucle de lados
    for (const p of planos) p.tex = texPara(tex, p.n);
    return { planos, ...extra };
} // Cerramos función prismaZ

// Abrimos función: prisma a lo largo de X con un polígono convexo en (Y, Z) (antihorario visto desde +X)
export function prismaX(pol, x0, x1, tex, extra = {}) {
    const planos = [{ n: [1, 0, 0], d: x1 }, { n: [-1, 0, 0], d: -x0 }];
    const cen = centro2(pol);
    // Abrimos bucle de lados
    for (let i = 0; i < pol.length; i++) {
        const a = pol[i], b = pol[(i + 1) % pol.length];
        let n = normalizar([0, b[1] - a[1], -(b[0] - a[0])]);
        if (n[1] * (cen[0] - a[0]) + n[2] * (cen[1] - a[1]) > 0) n = n.map((x) => -x); // la normal apunta hacia afuera
        planos.push({ n, d: n[1] * a[0] + n[2] * a[1] });
    } // Cerramos bucle de lados
    for (const p of planos) p.tex = texPara(tex, p.n);
    return { planos, ...extra };
} // Cerramos función prismaX

// Abrimos función: prisma a lo largo de Y con un polígono convexo en (X, Z) (antihorario visto desde -Y)
export function prismaY(pol, y0, y1, tex, extra = {}) {
    const planos = [{ n: [0, 1, 0], d: y1 }, { n: [0, -1, 0], d: -y0 }];
    const cen = centro2(pol);
    // Abrimos bucle de lados
    for (let i = 0; i < pol.length; i++) {
        const a = pol[i], b = pol[(i + 1) % pol.length];
        let n = normalizar([b[1] - a[1], 0, -(b[0] - a[0])]);
        if (n[0] * (cen[0] - a[0]) + n[2] * (cen[1] - a[1]) > 0) n = n.map((x) => -x); // la normal apunta hacia afuera
        planos.push({ n, d: n[0] * a[0] + n[2] * a[1] });
    } // Cerramos bucle de lados
    for (const p of planos) p.tex = texPara(tex, p.n);
    return { planos, ...extra };
} // Cerramos función prismaY

// Abrimos función: octágono regular (para pilares) centrado en (cx, cy) con "radio" al lado
export function octogono(cx, cy, r) {
    const a = r * Math.tan(Math.PI / 8);
    // Abrimos contenedor array de vértices antihorarios
    return [[cx + r, cy - a], [cx + r, cy + a], [cx + a, cy + r], [cx - a, cy + r], [cx - r, cy + a], [cx - r, cy - a], [cx - a, cy - r], [cx + a, cy - r]];
    // Cerramos contenedor array
} // Cerramos función octogono

// Abrimos función: rectángulo con esquinas ochavadas (antihorario)
export function rectOchavado(x0, y0, x1, y1, ch) {
    // Abrimos contenedor array
    return [[x0 + ch, y0], [x1 - ch, y0], [x1, y0 + ch], [x1, y1 - ch], [x1 - ch, y1], [x0 + ch, y1], [x0, y1 - ch], [x0, y0 + ch]];
    // Cerramos contenedor array
} // Cerramos función rectOchavado
