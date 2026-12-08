// texturas-clasicas.mjs — Texturas procedurales de 128x128 para el .bsp de zm_outpost (modo clásico).
// La versión moderna usa materiales PBR aparte; estas son las que ve el modo ?clasico=1 y los editores.

// Abrimos función: ruido de valor suave con semilla (0..1)
function ruido(semilla) {
    const h = (x, y) => { let n = x * 374761393 + y * 668265263 + semilla * 1442695041; n = (n ^ (n >>> 13)) * 1274126177; return ((n ^ (n >>> 16)) >>> 0) / 4294967295; };
    // Abrimos función devuelta: interpolación bilineal suave con repetición cada "per"
    return (x, y, per) => {
        const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
        const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
        const m = (a) => ((a % per) + per) % per;
        const a = h(m(xi), m(yi)), b = h(m(xi + 1), m(yi)), c = h(m(xi), m(yi + 1)), d = h(m(xi + 1), m(yi + 1));
        return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
    }; // Cerramos función devuelta
} // Cerramos función ruido

// Abrimos función: ruido fractal que repite cada 128 píxeles
function fbm(semilla) {
    const r = ruido(semilla);
    // Abrimos función devuelta
    return (x, y, octavas = 4, base = 8) => {
        let v = 0, amp = 0.5, tot = 0;
        for (let o = 0; o < octavas; o++) { const f = base << o; v += r(x * f / 128, y * f / 128, f) * amp; tot += amp; amp *= 0.5; }
        return v / tot;
    }; // Cerramos función devuelta
} // Cerramos función fbm

const L = 128;
// Abrimos función: arma una textura a partir de una función de color por píxel
function textura(nombre, fn) {
    const rgb = new Uint8Array(L * L * 3);
    // Abrimos bucle de píxeles
    for (let y = 0; y < L; y++) for (let x = 0; x < L; x++) {
        const c = fn(x, y);
        for (let k = 0; k < 3; k++) rgb[(y * L + x) * 3 + k] = Math.max(0, Math.min(255, Math.round(c[k])));
    } // Cerramos bucle de píxeles
    return { nombre, ancho: L, alto: L, rgb };
} // Cerramos función textura

const mezcla = (c, k) => c.map((v) => v * k);

// Abrimos función principal: lista de texturas del mapa
export function texturasOutpost() {
    const n1 = fbm(1), n2 = fbm(2), n3 = fbm(3), n4 = fbm(4), n5 = fbm(5);
    // Abrimos contenedor array de texturas
    return [
        // Piso: hormigón oscuro con losas de 64 y juntas
        // Abrimos función pasada a textura
        textura("zo_piso", (x, y) => {
            const j = (x % 64 < 2 || y % 64 < 2) ? 0.62 : 1;
            const v = 0.55 + n1(x, y) * 0.35 + (n2(x, y, 3, 32) - 0.5) * 0.25;
            return mezcla([118, 116, 112], v * j);
        }), // Cerramos función pasada a textura
        // Muro: paneles de hormigón con juntas verticales y agujeros de encofrado
        // Abrimos función pasada a textura
        textura("zo_muro", (x, y) => {
            const junta = x % 128 < 3 ? 0.6 : 1;
            const agujero = Math.hypot((x % 64) - 32, (y % 64) - 32) < 3 ? 0.45 : 1;
            const v = 0.62 + n3(x, y) * 0.3 + (n4(x, y, 2, 4) - 0.5) * 0.2;
            return mezcla([132, 130, 124], v * junta * agujero);
        }), // Cerramos función pasada a textura
        // Búnker: hormigón con marcas de tablas horizontales
        // Abrimos función pasada a textura
        textura("zo_bunker", (x, y) => {
            const tabla = 0.9 + 0.1 * Math.sin((y % 16) / 16 * Math.PI) + (y % 16 === 0 ? -0.2 : 0);
            const v = 0.55 + n2(x, y) * 0.3 + (n5(x * 0.25, y * 4, 3, 8) - 0.5) * 0.15;
            return mezcla([120, 118, 108], v * tabla);
        }), // Cerramos función pasada a textura
        // Techo: losa lisa
        textura("zo_techo", (x, y) => mezcla([96, 96, 98], 0.7 + n4(x, y) * 0.3)),
        // Borde: hormigón claro
        textura("zo_borde", (x, y) => mezcla([150, 148, 140], 0.62 + n5(x, y) * 0.3 + (n1(x, y, 2, 32) - 0.5) * 0.2)),
        // Metal: chapas de 64 con remaches
        // Abrimos función pasada a textura
        textura("zo_metal", (x, y) => {
            const borde = (x % 64 < 2 || y % 64 < 2) ? 0.55 : 1;
            const rem = ((x % 64 === 6 || x % 64 === 58) && (y % 16 === 8)) ? 1.35 : 1;
            const v = 0.6 + n3(x, y, 3, 16) * 0.25 + (n1(x * 0.2, y * 3, 2, 8) - 0.5) * 0.1;
            return mezcla([104, 110, 116], v * borde * rem);
        }), // Cerramos función pasada a textura
        // Rampa: chapa antideslizante (rombos)
        // Abrimos función pasada a textura
        textura("zo_rampa", (x, y) => {
            const u = ((x + y) % 16) - 8, w = ((x - y + 128) % 16) - 8;
            const rombo = (Math.abs(u) < 2 && Math.abs(w) < 6) ? 1.3 : 1;
            return mezcla([112, 114, 116], (0.62 + n2(x, y, 3, 16) * 0.2) * rombo);
        }), // Cerramos función pasada a textura
        // Caja de madera con marco y diagonal
        // Abrimos función pasada a textura
        textura("zo_caja", (x, y) => {
            const marco = x < 10 || x > 117 || y < 10 || y > 117;
            const diag = Math.abs(x - y) < 7 || Math.abs(x + y - 127) < 7;
            const vetas = 0.85 + 0.15 * Math.sin(y * 0.9 + n1(x, y, 2, 8) * 6);
            const v = (marco || diag ? 1.05 : 0.82) * vetas * (0.75 + n4(x, y) * 0.3);
            const sombra = (x === 10 || y === 10 || x === 117 || y === 117) ? 0.5 : 1;
            return mezcla([150, 108, 62], v * sombra);
        }), // Cerramos función pasada a textura
        // Contenedores: chapa ondulada vertical
        ...[["zo_cont_azul", [52, 84, 128]], ["zo_cont_rojo", [140, 52, 40]], ["zo_cont_verde", [56, 104, 70]]].map(([nom, c], i) =>
            // Abrimos función pasada a textura
            textura(nom, (x, y) => {
                const onda = 0.78 + 0.22 * Math.cos((x % 32) / 32 * Math.PI * 2);
                const oxido = n2(x + i * 31, y, 4, 8) > 0.68 ? 0.7 : 1;
                const v = onda * (0.75 + n3(x, y + i * 17) * 0.3) * oxido;
                return [c[0] * v + (oxido < 1 ? 30 : 0), c[1] * v + (oxido < 1 ? 8 : 0), c[2] * v];
            })), // Cerramos función pasada a textura
        // Barrera: hormigón con franjas amarillas/negras arriba
        // Abrimos función pasada a textura
        textura("zo_barrera", (x, y) => {
            const franja = y < 24 ? (((x + y) % 32) < 16 ? [200, 160, 30] : [30, 30, 30]) : null;
            const v = 0.65 + n5(x, y) * 0.3;
            return franja ? mezcla(franja, v + 0.2) : mezcla([156, 154, 146], v);
        }), // Cerramos función pasada a textura
        // Pilar: hormigón con estrías verticales y franja de peligro abajo
        // Abrimos función pasada a textura
        textura("zo_pilar", (x, y) => {
            const estria = x % 16 < 2 ? 0.75 : 1;
            const v = 0.6 + n1(x, y) * 0.3;
            if (y > 104) return mezcla((((x + y) % 32) < 16 ? [190, 150, 30] : [32, 32, 32]), v + 0.2);
            return mezcla([140, 138, 132], v * estria);
        }), // Cerramos función pasada a textura
        // Túnel: azulejos verdosos gastados
        // Abrimos función pasada a textura
        textura("zo_tunel", (x, y) => {
            const junta = (x % 32 < 2 || y % 16 < 2) ? 0.55 : 1;
            const v = (0.7 + n4(x, y) * 0.25) * (n2(x, y, 3, 8) > 0.7 ? 0.8 : 1);
            return mezcla([132, 150, 138], v * junta);
        }), // Cerramos función pasada a textura
        textura("sky", () => [12, 16, 30])
    ]; // Cerramos contenedor array
} // Cerramos función texturasOutpost
