// herramientas/mapa-outpost/construir.mjs — Compila zm_outpost de punta a punta (desde la carpeta github/):
//   node herramientas/mapa-outpost/construir.mjs            → .bsp + spawns + red de los bots
//   node herramientas/mapa-outpost/construir.mjs --sin-bots → solo el .bsp (para probar cambios rápido)
// Escribe ../zp-outpost-client/maps/zm_outpost.bsp y src/bots/mapa-zm_outpost.js
// (la versión moderna, maps/moderno/zm_outpost/, se arma aparte con el horneado de luz).
import { writeFileSync, readFileSync } from "fs";
import vm from "vm";
import { compilarBsp } from "./compilar-bsp.mjs";
import { armarOutpost } from "./zm_outpost.mjs";
import { texturasOutpost } from "./texturas-clasicas.mjs";

const RAIZ_CLIENTE = new URL("../../../zp-outpost-client/", import.meta.url);
const ARCHIVO_BSP = new URL("maps/zm_outpost.bsp", RAIZ_CLIENTE);
const ARCHIVO_BOTS = new URL("../../src/bots/mapa-zm_outpost.js", import.meta.url);
const sinBots = process.argv.includes("--sin-bots");

// El lector del cliente es un script clásico: lo cargamos en el ámbito global (deja leerBsp30)
vm.runInThisContext(readFileSync(new URL("js/mapas/lector-bsp.js", RAIZ_CLIENTE), "utf8"));
const { crearColisionBsp } = await import("../../src/bots/colision-bsp.js");

// Abrimos función: compila el mapa con los spawns dados y devuelve el .bsp
function compilar(spawns) {
    const { bloques, luces, cajaRaiz } = armarOutpost();
    // Abrimos contenedor array de entidades
    const entidades = [
        { classname: "worldspawn", message: "zm_outpost", skyname: "night", wad: "", mapversion: "220", sounds: "1", MaxRange: "4096" },
        { classname: "light_environment", angles: "-55 35 0", pitch: "-55", _light: "150 170 220 60" },
        ...luces.map((l) => ({ classname: "light", origin: l.o.join(" "), _light: `${l.color.join(" ")} ${Math.round(l.intensidad)}` })),
        ...spawns.map((s, i) => ({ classname: i % 2 ? "info_player_deathmatch" : "info_player_start", origin: `${s[0]} ${s[1]} ${s[2] + 37}`, angle: String(s[3] || 0) }))
    ]; // Cerramos contenedor array
    // Luna: dirección hacia la luz (55° de altura, 35° de rumbo)
    const p = 55 * Math.PI / 180, y = 35 * Math.PI / 180;
    // Abrimos contenedor objeto de opciones del compilador
    return compilarBsp({
        bloques, entidades, texturas: texturasOutpost(), cajaRaiz, luces, ambiente: [10, 12, 18],
        sol: { dir: [Math.cos(p) * Math.cos(y), Math.cos(p) * Math.sin(y), Math.sin(p)], color: [70, 84, 120], cielo: [16, 20, 30] },
        log: (t) => console.log("  " + t)
    }).bsp; // Cerramos contenedor objeto de opciones
} // Cerramos función compilar

// Abrimos función: elige 32 spawns libres, al aire libre y bien separados (con la colisión real del juego)
function elegirSpawns(bsp) {
    // eslint-disable-next-line no-undef
    const datos = leerBsp30(bsp.buffer.slice(bsp.byteOffset, bsp.byteOffset + bsp.byteLength), { escala: 0.025, ajustesTechos: [] });
    datos.ajustesTechos = [];
    const col = crearColisionBsp(datos);
    // Abrimos contenedor array de candidatos
    const cand = []; // Cerramos contenedor array
    // Abrimos bucle de la grilla cada 32 unidades
    for (let x = -880; x <= 880; x += 32) {
        // Abrimos bucle: for (let y = -480; y <= 480; y += 32)
        for (let y = -480; y <= 480; y += 32) {
            const q = [x, y, 37];
            if (!col.hayLugar(1, q)) continue;
            if (Math.abs(col.trazar(1, q, [x, y, -20]).fin[2] - 36) > 1.5) continue; // apoyado en el piso z = 0
            let libre = true;
            // Abrimos bucle: lugar libre alrededor
            for (const [dx, dy] of [[40, 0], [-40, 0], [0, 40], [0, -40], [28, 28], [-28, 28], [28, -28], [-28, -28]]) {
                if (!col.hayLugar(1, [x + dx, y + dy, 37])) { libre = false; break; }
            } // Cerramos bucle de alrededor
            if (libre && col.trazar(1, q, [x, y, 400]).fraccion > 0.95) cand.push([x, y]); // con cielo arriba
        } // Cerramos bucle (for (let y = -480; y <= 480; y += 32))
    } // Cerramos bucle de la grilla
    // Abrimos contenedor array de elegidos (empezamos por el del medio de la lista)
    const elegidos = [cand[Math.floor(cand.length / 2)]]; // Cerramos contenedor array
    // Abrimos bucle: siempre el candidato más lejos de los ya elegidos
    while (elegidos.length < 32) {
        let mejor = null, md = -1;
        for (const c of cand) { const d = Math.min(...elegidos.map((e) => Math.hypot(e[0] - c[0], e[1] - c[1]))); if (d > md) { md = d; mejor = c; } }
        elegidos.push(mejor);
    } // Cerramos bucle de elección
    return elegidos.map(([x, y]) => [x, y, 0, Math.round(Math.atan2(-y, -x) * 180 / Math.PI)]); // mirando al centro
} // Cerramos función elegirSpawns

console.log("1) Compilando sin spawns…");
const spawns = elegirSpawns(compilar([]));
console.log(`2) ${spawns.length} spawns elegidos; compilando el mapa final…`);
const bsp = compilar(spawns);
writeFileSync(ARCHIVO_BSP, bsp);
console.log(`   → ${ARCHIVO_BSP.pathname} (${Math.round(bsp.length / 1024)} KB)`);
// Abrimos condicional: red de caminos de los bots (tarda ~1 minuto)
if (!sinBots) {
    console.log("3) Red de caminos de los bots…");
    // Abrimos función fetch
    globalThis.fetch = async (ruta) => {
        const u = readFileSync(new URL(ruta, RAIZ_CLIENTE));
        return { ok: true, arrayBuffer: async () => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) };
    }; // Cerramos función fetch
    globalThis.btoa = globalThis.btoa || ((s) => Buffer.from(s, "binary").toString("base64"));
    const g = await import("../generar-mapa-bots.js");
    const datos = await g.generarDatosMapaBots("zm_outpost", { rutaMapas: "maps/", log: (t) => console.log("   " + t) });
    writeFileSync(ARCHIVO_BOTS, g.armarArchivoMapaBots(datos, "DATOS_MAPA_ZM_OUTPOST"));
    console.log(`   → ${ARCHIVO_BOTS.pathname}`);
} // Cerramos condicional de bots
console.log("Listo.");
