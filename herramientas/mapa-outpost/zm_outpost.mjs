// zm_outpost.mjs — Diseño del mapa zm_outpost (puesto militar de noche) en bloques convexos.
// Área jugable 1856 x 1056 unidades (≈25 % más que zm_fox_v2). Z arriba, piso principal en z = 0.
// Zonas: búnker de mando octogonal (con techo transitable), pasarela norte con rampas y puente al búnker,
// túnel sur con trincheras y un nicho escondido, dos búnkeres de esquina, patios de contenedores (uno hueco),
// barreras de hormigón, bloques ochavados y postes de luz.
import { caja, prismaZ, prismaX, prismaY, octogono, rectOchavado } from "./compilar-bsp.mjs";

// Medidas generales
export const LIMITES = { x0: -928, x1: 928, y0: -528, y1: 528 };
const ALTO_MURO = 384, Z_CIELO = 448, Z_BASE = -144;

// Abrimos contenedor objeto con las texturas por zona
const T = {
    piso: { lados: "zo_tunel", arriba: "zo_piso", abajo: "zo_techo" },
    muro: { lados: "zo_muro", arriba: "zo_borde", abajo: "zo_borde" },
    bunker: { lados: "zo_bunker", arriba: "zo_borde", abajo: "zo_techo" },
    losa: { lados: "zo_borde", arriba: "zo_piso", abajo: "zo_techo" },
    borde: "zo_borde",
    metal: { lados: "zo_metal", arriba: "zo_rampa", abajo: "zo_metal" },
    rampa: { lados: "zo_borde", arriba: "zo_rampa", abajo: "zo_techo" },
    rampaPiso: { lados: "zo_tunel", arriba: "zo_piso", abajo: "zo_techo" },
    caja: "zo_caja",
    azul: { lados: "zo_cont_azul", arriba: "zo_metal", abajo: "zo_metal" },
    rojo: { lados: "zo_cont_rojo", arriba: "zo_metal", abajo: "zo_metal" },
    verde: { lados: "zo_cont_verde", arriba: "zo_metal", abajo: "zo_metal" },
    barrera: "zo_barrera",
    pilar: { lados: "zo_pilar", arriba: "zo_borde", abajo: "zo_borde" }
}; // Cerramos contenedor objeto T

// Abrimos función: muro cerrado alrededor de un polígono convexo, con ingletes y aberturas
// aberturas: [{ lado, desde, hasta, z0, z1 }] (distancias sobre el lado medidas desde su primer vértice)
function anillo(pol, grosor, z0, z1, tex, aberturas = [], extra = {}) {
    const n = pol.length;
    const cx = pol.reduce((s, p) => s + p[0], 0) / n, cy = pol.reduce((s, p) => s + p[1], 0) / n;
    // Abrimos mapeo: dirección y normal hacia adentro de cada lado
    const lados = pol.map((a, i) => {
        const b = pol[(i + 1) % n];
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
        let m = [-u[1], u[0]];
        if (m[0] * (cx - a[0]) + m[1] * (cy - a[1]) < 0) m = [-m[0], -m[1]];
        return { a, b, L, u, m };
    }); // Cerramos mapeo
    // Abrimos función: intersección de dos rectas (punto + dirección)
    const cortar = (p, d, q, e) => {
        const det = d[0] * -e[1] + e[0] * d[1];
        const t = ((q[0] - p[0]) * -e[1] + e[0] * (q[1] - p[1])) / det;
        return [p[0] + d[0] * t, p[1] + d[1] * t];
    }; // Cerramos función cortar
    // Abrimos mapeo: vértices interiores (inglete entre lados vecinos)
    const interior = pol.map((_, i) => {
        const l0 = lados[(i - 1 + n) % n], l1 = lados[i];
        const p0 = [l0.a[0] + l0.m[0] * grosor, l0.a[1] + l0.m[1] * grosor];
        const p1 = [l1.a[0] + l1.m[0] * grosor, l1.a[1] + l1.m[1] * grosor];
        return cortar(p0, l0.u, p1, l1.u);
    }); // Cerramos mapeo
    // Abrimos contenedor array de bloques
    const bloques = []; // Cerramos contenedor array
    // Abrimos bucle de lados
    lados.forEach((l, i) => {
        const i0 = interior[i], i1 = interior[(i + 1) % n];
        const sobre = (s) => [l.a[0] + l.u[0] * s, l.a[1] + l.u[1] * s];
        const adentro = (s) => [l.a[0] + l.u[0] * s + l.m[0] * grosor, l.a[1] + l.u[1] * s + l.m[1] * grosor];
        const cortes = aberturas.filter((ab) => ab.lado === i).sort((p, q) => p.desde - q.desde);
        // Abrimos función: tramo del lado entre s0 y s1 con alturas za-zb
        const tramo = (s0, s1, za, zb) => {
            const o0 = s0 <= 0 ? l.a : sobre(s0), o1 = s1 >= l.L ? l.b : sobre(s1);
            const n0 = s0 <= 0 ? i0 : adentro(s0), n1 = s1 >= l.L ? i1 : adentro(s1);
            if (zb - za > 0.5) bloques.push(prismaZ([o0, o1, n1, n0], za, zb, tex, { ...extra }));
        }; // Cerramos función tramo
        let s = 0;
        // Abrimos bucle de aberturas del lado
        for (const ab of cortes) {
            tramo(s, ab.desde, z0, z1);
            tramo(ab.desde, ab.hasta, z0, ab.z0);
            tramo(ab.desde, ab.hasta, ab.z1, z1);
            s = ab.hasta;
        } // Cerramos bucle de aberturas
        tramo(s, l.L, z0, z1);
    }); // Cerramos bucle de lados
    return bloques;
} // Cerramos función anillo

// Abrimos función: resta cajas a una caja grande y devuelve cajas que cubren lo que queda (relleno de piso)
function restarCajas(grande, huecos, tex) {
    // Abrimos contenedores array de cortes por eje
    const cortesEje = [0, 1, 2].map((k) => [...new Set([grande[0][k], grande[1][k], ...huecos.flatMap((h) => [h[0][k], h[1][k]]).filter((v) => v > grande[0][k] && v < grande[1][k])])].sort((a, b) => a - b));
    // Cerramos contenedores array
    const [X, Y, Z] = cortesEje;
    const lleno = new Map();
    const clave = (i, j, k) => `${i},${j},${k}`;
    // Abrimos bucle de celdas: marcamos las que no caen en un hueco
    for (let i = 0; i + 1 < X.length; i++) for (let j = 0; j + 1 < Y.length; j++) for (let k = 0; k + 1 < Z.length; k++) {
        const c = [(X[i] + X[i + 1]) / 2, (Y[j] + Y[j + 1]) / 2, (Z[k] + Z[k + 1]) / 2];
        const hueco = huecos.some((h) => c[0] > h[0][0] && c[0] < h[1][0] && c[1] > h[0][1] && c[1] < h[1][1] && c[2] > h[0][2] && c[2] < h[1][2]);
        if (!hueco) lleno.set(clave(i, j, k), true);
    } // Cerramos bucle de celdas
    // Abrimos contenedor array de cajas resultantes
    const salida = []; // Cerramos contenedor array
    // Abrimos bucle: unimos celdas vecinas (primero en X, luego en Y, luego en Z)
    for (let k = 0; k + 1 < Z.length; k++) for (let j = 0; j + 1 < Y.length; j++) for (let i = 0; i + 1 < X.length; i++) {
        if (!lleno.get(clave(i, j, k))) continue;
        let i1 = i; while (i1 + 2 < X.length && lleno.get(clave(i1 + 1, j, k))) i1++;
        const filaLlena = (jj, kk) => { for (let ii = i; ii <= i1; ii++) if (!lleno.get(clave(ii, jj, kk))) return false; return true; };
        let j1 = j; while (j1 + 2 < Y.length && filaLlena(j1 + 1, k)) j1++;
        const capaLlena = (kk) => { for (let jj = j; jj <= j1; jj++) if (!filaLlena(jj, kk)) return false; return true; };
        let k1 = k; while (k1 + 2 < Z.length && capaLlena(k1 + 1)) k1++;
        for (let kk = k; kk <= k1; kk++) for (let jj = j; jj <= j1; jj++) for (let ii = i; ii <= i1; ii++) lleno.delete(clave(ii, jj, kk));
        salida.push(caja([X[i], Y[j], Z[k]], [X[i1 + 1], Y[j1 + 1], Z[k1 + 1]], tex, { nombre: "piso" }));
    } // Cerramos bucle de unión
    return salida;
} // Cerramos función restarCajas

// Abrimos función: arma la lista completa de bloques, luces y lugares clave
export function armarOutpost() {
    const { x0, x1, y0, y1 } = LIMITES;
    // Abrimos contenedor array de bloques del mapa
    const B = []; // Cerramos contenedor array
    // Abrimos contenedor array de luces (para el horneado y como entidades "light")
    const luces = []; // Cerramos contenedor array
    const luz = (x, y, z, color, intensidad, radio) => luces.push({ o: [x, y, z], color, intensidad, radio });
    const CALIDA = [255, 196, 130], FRIA = [170, 205, 255], SODIO = [255, 170, 90], VERDOSA = [190, 255, 210];

    // ---------------- Cascarón exterior (invisible, sólido) y cielo ----------------
    const R = [[-1280, -896, -320], [1280, 896, 768]];
    B.push(caja([R[0][0], R[0][1], R[0][2]], [x0 - 32, R[1][1], R[1][2]], "skip", { invisible: true }));
    B.push(caja([x1 + 32, R[0][1], R[0][2]], [R[1][0], R[1][1], R[1][2]], "skip", { invisible: true }));
    B.push(caja([x0 - 32, R[0][1], R[0][2]], [x1 + 32, y0 - 32, R[1][2]], "skip", { invisible: true }));
    B.push(caja([x0 - 32, y1 + 32, R[0][2]], [x1 + 32, R[1][1], R[1][2]], "skip", { invisible: true }));
    B.push(caja([x0 - 32, y0 - 32, R[0][2]], [x1 + 32, y1 + 32, Z_BASE], "skip", { invisible: true }));
    B.push(caja([x0 - 32, y0 - 32, Z_CIELO], [x1 + 32, y1 + 32, R[1][2]], "sky", { invisible: true }));

    // ---------------- Muros perimetrales con esquinas ochavadas ----------------
    B.push(caja([x0 - 32, y1, Z_BASE], [x1 + 32, y1 + 32, ALTO_MURO], T.muro, { nombre: "muro N" }));
    B.push(caja([x0 - 32, y0 - 32, Z_BASE], [x1 + 32, y0, ALTO_MURO], T.muro, { nombre: "muro S" }));
    B.push(caja([x0 - 32, y0, Z_BASE], [x0, y1, ALTO_MURO], T.muro, { nombre: "muro O" }));
    B.push(caja([x1, y0, Z_BASE], [x1 + 32, y1, ALTO_MURO], T.muro, { nombre: "muro E" }));
    // Abrimos bucle de las 4 esquinas (triángulos de 96)
    for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        const cx = sx > 0 ? x1 : x0, cy = sy > 0 ? y1 : y0;
        B.push(prismaZ([[cx, cy], [cx - sx * 96, cy], [cx, cy - sy * 96]], 0, ALTO_MURO, T.muro, { nombre: "ochava" }));
    } // Cerramos bucle de esquinas
    // Zócalo de hormigón al pie de los muros (rompe la línea recta del piso)
    B.push(caja([x0, y1 - 8, 0], [x1, y1, 12], T.borde, { nombre: "zocalo" }));
    B.push(caja([x0, y0, 0], [x1, y0 + 8, 12], T.borde, { nombre: "zocalo" }));
    B.push(caja([x0, y0 + 8, 0], [x0 + 8, y1 - 8, 12], T.borde, { nombre: "zocalo" }));
    B.push(caja([x1 - 8, y0 + 8, 0], [x1, y1 - 8, 12], T.borde, { nombre: "zocalo" }));

    // ---------------- Piso con el túnel sur, sus trincheras y el nicho escondido ----------------
    const TUN = { y0: -480, y1: -384, x0: -480, x1: 480, z: -112, techo: -16 };
    // Abrimos contenedor array de huecos del piso
    const huecos = [
        [[TUN.x0, TUN.y0, TUN.z], [TUN.x1, TUN.y1, TUN.techo]],          // túnel
        [[-64, -384, TUN.z], [64, -320, -32]],                            // nicho escondido (al norte del túnel)
        [[-672, TUN.y0, TUN.z], [TUN.x0, TUN.y1, 0]],                     // trinchera oeste
        [[TUN.x1, TUN.y0, TUN.z], [672, TUN.y1, 0]]                       // trinchera este
    ]; // Cerramos contenedor array
    B.push(...restarCajas([[x0, y0, Z_BASE], [x1, y1, 0]], huecos, T.piso));
    // Rampas de las trincheras (bajan 112 en 194 → 30°)
    B.push(prismaY([[-672, 0], [-478, TUN.z], [-672, TUN.z]], TUN.y0, TUN.y1, T.rampaPiso, { nombre: "rampa trinchera O" }));
    B.push(prismaY([[672, 0], [478, TUN.z], [672, TUN.z]], TUN.y0, TUN.y1, T.rampaPiso, { nombre: "rampa trinchera E" }));
    // Parapetos de las trincheras
    // Abrimos bucle de los dos lados
    for (const s of [1, -1]) {
        const xa = s > 0 ? -672 : TUN.x1, xb = s > 0 ? TUN.x0 : 672;
        B.push(caja([xa, TUN.y1, 0], [xb, TUN.y1 + 8, 40], T.borde, { nombre: "parapeto trinchera" }));
        B.push(caja([xa, TUN.y0 - 8, 0], [xb, TUN.y0, 40], T.borde, { nombre: "parapeto trinchera" }));
        const xc = s > 0 ? TUN.x0 : TUN.x1 - 8;
        B.push(caja([xc, TUN.y0 - 8, 0], [xc + 8, TUN.y1 + 8, 40], T.borde, { nombre: "parapeto trinchera" }));
    } // Cerramos bucle de lados
    // Vigas en el techo del túnel (lo hacen menos liso; dejan 84 de alto libre)
    // Abrimos bucle de vigas
    for (let x = -448; x <= 448; x += 128) B.push(caja([x - 8, TUN.y0, -28], [x + 8, TUN.y1, TUN.techo], T.metal, { nombre: "viga tunel" }));
    // Cerramos bucle de vigas
    // Luces del túnel y del nicho
    // Abrimos bucle de luces del túnel
    for (const x of [-384, -128, 128, 384]) {
        B.push(caja([x - 16, -436, TUN.techo - 4], [x + 16, -428, TUN.techo], T.metal, { nombre: "lampara tunel" }));
        luz(x, -432, TUN.techo - 10, VERDOSA, 230, 300);
    } // Cerramos bucle de luces del túnel
    B.push(caja([-16, -356, -36], [16, -348, -32], T.metal, { nombre: "lampara nicho" }));
    luz(0, -352, -42, CALIDA, 150, 160);

    // ---------------- Búnker de mando (octógono con dos puertas, ventanas y techo transitable) ----------------
    const OCT = rectOchavado(-208, -144, 208, 144, 48);
    const H_B = 128;
    // Lados: 0 sur (→+x), 1 SE, 2 este (→+y), 3 NE, 4 norte (→-x), 5 NO, 6 oeste (→-y), 7 SO
    // Abrimos contenedor array (argumento de anillo)
    B.push(...anillo(OCT, 24, 0, H_B, T.bunker, [
        { lado: 2, desde: 56, hasta: 136, z0: 0, z1: 96 },     // puerta este
        { lado: 6, desde: 56, hasta: 136, z0: 0, z1: 96 },     // puerta oeste
        { lado: 0, desde: 48, hasta: 96, z0: 56, z1: 80 },     // ventanas sur
        { lado: 0, desde: 224, hasta: 272, z0: 56, z1: 80 },
        { lado: 4, desde: 48, hasta: 96, z0: 56, z1: 80 },     // ventanas norte
        { lado: 4, desde: 224, hasta: 272, z0: 56, z1: 80 }
    ], { nombre: "bunker" })); // Cerramos contenedor array (argumento de anillo)
    B.push(prismaZ(OCT, H_B, H_B + 16, T.losa, { nombre: "techo bunker" }));
    // Parapeto del techo con hueco al norte (puente) y al sur (rampa)
    // Abrimos contenedor array (argumento de anillo)
    B.push(...anillo(OCT, 16, H_B + 16, H_B + 48, T.borde, [
        { lado: 4, desde: 112, hasta: 208, z0: H_B + 16, z1: H_B + 48 },
        { lado: 0, desde: 120, hasta: 200, z0: H_B + 16, z1: H_B + 48 }
    ], { nombre: "parapeto bunker" })); // Cerramos contenedor array (argumento de anillo)
    // Interior: columna central octogonal y cajas
    B.push(prismaZ(octogono(0, 0, 20), 0, H_B, T.pilar, { nombre: "columna bunker" }));
    B.push(caja([88, -112, 0], [136, -64, 48], T.caja, { nombre: "caja" }));
    B.push(caja([-136, 64, 0], [-88, 112, 48], T.caja, { nombre: "caja" }));
    B.push(caja([-128, 72, 48], [-96, 104, 80], T.caja, { nombre: "caja" }));
    // Abrimos bucle de lámparas del búnker
    for (const y of [64, -64]) {
        B.push(caja([-16, y - 4, H_B - 4], [16, y + 4, H_B], T.metal, { nombre: "lampara bunker" }));
        luz(0, y, H_B - 10, CALIDA, 200, 260);
    } // Cerramos bucle de lámparas del búnker
    // Rampa sur al techo (losa inclinada con hueco escondido debajo)
    const H_T = H_B + 16, LARGO = Math.round(H_T / Math.tan(Math.PI / 6));
    B.push(prismaX([[-144 - LARGO, 0], [-144, H_T], [-144, H_T - 16], [-144 - LARGO + 28, 0]], -40, 40, T.rampa, { nombre: "rampa bunker" }));

    // ---------------- Pasarela norte, rampas y puente al búnker ----------------
    const ZP = 160;
    B.push(caja([-384, 416, ZP - 16], [384, y1, ZP], T.metal, { nombre: "pasarela" }));
    B.push(caja([-384, 416, ZP], [-48, 424, ZP + 36], T.metal, { nombre: "baranda" }));
    B.push(caja([48, 416, ZP], [384, 424, ZP + 36], T.metal, { nombre: "baranda" }));
    // Abrimos bucle de pilares de la pasarela
    for (const x of [-320, -160, 160, 320]) B.push(prismaZ(octogono(x, 472, 16), 0, ZP - 16, T.pilar, { nombre: "pilar pasarela" }));
    // Cerramos bucle de pilares
    // Rampas a los dos lados (losas de 16 con lugar debajo)
    const LR = Math.round(ZP / Math.tan(Math.PI / 6));
    B.push(prismaY([[-384 - LR, 0], [-384, ZP], [-384, ZP - 16], [-384 - LR + 28, 0]], 416, y1, T.rampa, { nombre: "rampa pasarela O" }));
    B.push(prismaY([[384 + LR, 0], [384, ZP], [384, ZP - 16], [384 + LR - 28, 0]], 416, y1, T.rampa, { nombre: "rampa pasarela E" }));
    // Puente (sube de 144 a 160) con barandas
    B.push(prismaX([[144, H_T - 16], [416, ZP - 16], [416, ZP], [144, H_T]], -48, 48, T.metal, { nombre: "puente" }));
    B.push(prismaX([[144, H_T], [416, ZP], [416, ZP + 32], [144, H_T + 32]], -56, -48, T.metal, { nombre: "baranda puente" }));
    B.push(prismaX([[144, H_T], [416, ZP], [416, ZP + 32], [144, H_T + 32]], 48, 56, T.metal, { nombre: "baranda puente" }));
    // Abrimos bucle de lámparas bajo la pasarela
    for (const x of [-240, 240]) {
        B.push(caja([x - 16, 468, ZP - 20], [x + 16, 476, ZP - 16], T.metal, { nombre: "lampara pasarela" }));
        luz(x, 472, ZP - 26, SODIO, 160, 260);
    } // Cerramos bucle de lámparas bajo la pasarela

    // ---------------- Grupos que se repiten girados 180° (oeste y este) ----------------
    // Abrimos bucle de los dos lados del mapa (s = 1 oeste/sur, s = -1 este/norte)
    for (const s of [1, -1]) {
        // Abrimos función: caja girada 180° cuando s = -1
        const bx = (ax, bxx, ay, by, az, bz, tex, nombre) => B.push(caja([Math.min(s * ax, s * bxx), Math.min(s * ay, s * by), az], [Math.max(s * ax, s * bxx), Math.max(s * ay, s * by), bz], tex, { nombre }));
        // Cerramos función bx
        const P = (pts) => pts.map(([x, y]) => [s * x, s * y]);

        // Búnker de esquina (sudoeste / noreste): sala de 192 x 192, techo a 96, puerta angosta
        bx(-760, -736, y0, -336, 0, 96, T.bunker, "bunker esquina");
        bx(x0, -840, -360, -336, 0, 96, T.bunker, "bunker esquina");
        bx(-792, -760, -360, -336, 0, 96, T.bunker, "bunker esquina");
        bx(-840, -792, -360, -336, 80, 96, T.bunker, "bunker esquina");
        bx(x0, -736, y0, -336, 96, 112, T.losa, "techo bunker esquina");
        bx(-880, -832, -504, -456, 0, 40, T.caja, "caja");
        bx(-904, -872, -504, -472, 40, 72, T.caja, "caja");
        // Cajas para subir al techo (40 → 80 → 112)
        bx(x0, -872, -336, -280, 0, 80, T.caja, "caja escalon");
        bx(x0, -872, -280, -224, 0, 40, T.caja, "caja escalon");
        bx(-848, -816, -436, -428, 92, 96, T.metal, "lampara sala");
        luz(s * -832, s * -432, 86, CALIDA, 170, 200);

        // Contenedor hueco (escondite sin salida)
        bx(-880, -872, -64, 192, 0, 96, T.azul, "contenedor hueco");
        bx(-792, -784, -64, 192, 0, 96, T.azul, "contenedor hueco");
        bx(-880, -784, 184, 192, 0, 88, T.azul, "contenedor hueco");
        bx(-880, -784, -64, 192, 88, 96, T.azul, "contenedor hueco");
        bx(-848, -816, 146, 154, 84, 88, T.metal, "lampara contenedor");
        luz(s * -832, s * 150, 78, VERDOSA, 90, 140);

        // Patio de contenedores: azul (C1), rojo encima (C2), verde (C3) y rampas
        bx(-640, -384, 160, 256, 0, 96, s > 0 ? T.azul : T.rojo, "contenedor");
        bx(-512, -384, 160, 256, 96, 192, s > 0 ? T.rojo : T.verde, "contenedor alto");
        bx(-640, -544, -96, 112, 0, 96, s > 0 ? T.verde : T.azul, "contenedor");
        B.push(s > 0
            ? prismaY([[-640, 96], [-512, 192], [-512, 96]], 208, 256, T.metal, { nombre: "rampa contenedor" })
            : prismaY([[640, 96], [512, 192], [512, 96]], -256, -208, T.metal, { nombre: "rampa contenedor" }));
        B.push(s > 0
            ? prismaX([[-288, 0], [-96, 96], [-96, 0]], -640, -576, T.metal, { nombre: "rampa contenedor" })
            : prismaX([[288, 0], [96, 96], [96, 0]], 576, 640, T.metal, { nombre: "rampa contenedor" }));

        // Barreras de hormigón (sección trapezoidal)
        // Abrimos función: barrera a lo largo de X centrada en yc
        const barreraX = (xa, xb, yc) => B.push(prismaX([[s * yc - 20, 0], [s * yc + 20, 0], [s * yc + 8, 40], [s * yc - 8, 40]], Math.min(s * xa, s * xb), Math.max(s * xa, s * xb), T.barrera, { nombre: "barrera" }));
        // Cerramos función barreraX
        // Abrimos función: barrera a lo largo de Y centrada en xc
        const barreraY = (ya, yb, xc) => B.push(prismaY([[s * xc - 20, 0], [s * xc + 20, 0], [s * xc + 8, 40], [s * xc - 8, 40]], Math.min(s * ya, s * yb), Math.max(s * ya, s * yb), T.barrera, { nombre: "barrera" }));
        // Cerramos función barreraY
        barreraX(-400, -272, -240);
        barreraY(300, 396, -300);
        barreraX(-880, -760, -160);

        // Bloques ochavados de cobertura
        B.push(prismaZ(P(rectOchavado(-472, -32, -408, 32, 16)), 0, 48, T.borde, { nombre: "bloque" }));
        B.push(prismaZ(P(rectOchavado(-152, -292, -88, -228, 16)), 0, 48, T.borde, { nombre: "bloque" }));

        // Postes de luz octogonales
        // Abrimos bucle de postes
        for (const [px, py] of [[-720, 320], [-224, 260]]) {
            const [qx, qy] = [s * px, s * py];
            B.push(prismaZ(octogono(qx, qy, 10), 0, 256, T.pilar, { nombre: "poste" }));
            B.push(prismaZ(rectOchavado(qx - 20, qy - 20, qx + 20, qy + 20, 8), 256, 268, T.metal, { nombre: "farol" }));
            luz(qx, qy, 244, SODIO, 260, 460);
        } // Cerramos bucle de postes

        // Faroles de pared (cajitas sobre el muro)
        // Abrimos bucle de faroles de pared
        for (const fx of [-768, -256]) {
            bx(fx - 16, fx + 16, y0, y0 + 12, 296, 312, T.metal, "farol pared");
            luz(s * fx, s * (y0 + 6), 290, FRIA, 200, 420);
        } // Cerramos bucle de faroles de pared
        bx(x0, x0 + 12, 64, 96, 296, 312, T.metal, "farol pared");
        luz(s * (x0 + 6), s * 80, 290, FRIA, 200, 420);
    } // Cerramos bucle de lados del mapa

    // Abrimos contenedor array de zonas para spawns (rectángulos de piso abierto)
    const zonasSpawn = [
        [-720, -320, -400, -200], [-400, 320, -240, 400], [240, -400, 400, -320], [400, 200, 720, 320],
        [-360, -160, -240, 100], [240, -100, 360, 160], [-700, 330, -560, 400], [560, -400, 700, -330],
        [-930, 220, -700, 300], [700, -300, 930, -220], [-100, 180, 100, 380], [-100, -100, 100, 100]
    ]; // Cerramos contenedor array
    return { bloques: B, luces, zonasSpawn, cajaRaiz: R };
} // Cerramos función armarOutpost
