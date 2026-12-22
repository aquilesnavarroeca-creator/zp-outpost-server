// servidor-casa/servidor.mjs — Abre la sala en esta PC usando los mismos archivos de src/ que corren en Cloudflare.
// Lo enciende iniciar.mjs. Para probarlo solo: node servidor.mjs
import "./cloudflare-local.mjs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";

const { default: worker, ZombieRoom } = await import("../src/index.js");

const CARPETA = path.dirname(fileURLToPath(import.meta.url));
const CARPETA_PUBLICA = path.resolve(CARPETA, "../public");
const config = JSON.parse(await readFile(path.join(CARPETA, "configuracion.json"), "utf8"));
const PUERTO = Number(process.env.ZP_PUERTO) || config.puerto || 8787;
const SALAS = new Set(process.env.ZP_SALAS ? process.env.ZP_SALAS.split(",") : config.salas);
const MAX_POR_DIRECCION = Number(config.conexionesPorDireccion) || 8;
// Un jugador manda un ping cada 2 s (cada 60 s con la pestaña oculta): si pasa este tiempo sin nada, se fue
const SIN_ACTIVIDAD_MS = 75000;

// Un poco más de prioridad, para que el servidor no se trabe si en la misma PC se está jugando
try { os.setPriority(os.constants.priority.PRIORITY_ABOVE_NORMAL); } catch { /* sin permiso: sigue con la normal */ }

// === INICIO: Lo que en Cloudflare llega en "env" ===
const salas = new Map();
const env = {
    CLAVE_PRUEBAS: process.env.CLAVE_PRUEBAS,
    ZOMBIE_ROOM: {
        idFromName: (nombre) => nombre,
        get(nombre) {
            if (!salas.has(nombre)) salas.set(nombre, new ZombieRoom({}, env));
            return salas.get(nombre);
        }
    },
    ASSETS: {
        // Abrimos el método que sirve archivos de public/ y nada fuera de esa carpeta
        async fetch(pedido) {
            const noEsta = () => new Response("No encontrado", { status: 404 });
            let ruta;
            try { ruta = path.resolve(CARPETA_PUBLICA, "." + decodeURIComponent(new URL(pedido.url).pathname)); } catch { return noEsta(); }
            if (!ruta.startsWith(CARPETA_PUBLICA + path.sep)) return noEsta();
            try { return new Response(await readFile(ruta)); } catch { return noEsta(); }
        } // Cerramos el método fetch de archivos
    }
};
// === FIN: env ===

function aRequest(pedido) {
    return new Request(new URL(pedido.url, "http://127.0.0.1"), { method: pedido.method, headers: { upgrade: pedido.headers.upgrade || "" } });
}

const servidor = http.createServer(async (pedido, respuesta) => {
    try {
        if (pedido.method !== "GET" && pedido.method !== "OPTIONS") {
            respuesta.writeHead(405).end();
            return;
        }
        const r = await worker.fetch(aRequest(pedido), env);
        respuesta.writeHead(r.status, Object.fromEntries(r.headers));
        respuesta.end(Buffer.from(await r.arrayBuffer()));
    } catch (error) {
        console.error("[HTTP]", error);
        if (!respuesta.headersSent) respuesta.writeHead(500);
        respuesta.end();
    }
});

// === INICIO: Conexiones de jugadores ===
const conexiones = new Map(); // SocketSala → { ws, direccion }
const porDireccion = new Map(); // dirección → cantidad de conexiones abiertas
const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024, perMessageDeflate: false });

function rechazar(socket, codigo, texto) {
    const cuerpo = Buffer.from(texto);
    socket.end(`HTTP/1.1 ${codigo} ${http.STATUS_CODES[codigo]}\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: ${cuerpo.length}\r\nConnection: close\r\n\r\n${texto}`);
}

servidor.on("upgrade", async (pedido, socket, cabeza) => {
    socket.on("error", () => {});
    try {
        // El túnel corre en esta misma PC: la dirección real del jugador viene en esta cabecera
        const direccion = pedido.headers["cf-connecting-ip"] || socket.remoteAddress || "?";
        const sala = new URL(pedido.url, "http://127.0.0.1").searchParams.get("room") || "principal";
        // En Cloudflare cada sala tiene su propia máquina. Acá comparten la PC, y cualquiera podría abrir cientos con ?room=
        if (!SALAS.has(sala)) return rechazar(socket, 403, "Esa sala no existe");
        if ((porDireccion.get(direccion) || 0) >= MAX_POR_DIRECCION) return rechazar(socket, 429, "Demasiadas conexiones desde la misma dirección");
        // La sala da de alta al jugador antes de completar la conexión: comprobamos primero que el pedido sea válido
        if (!pedido.headers["sec-websocket-key"] || pedido.headers["sec-websocket-version"] !== "13") return rechazar(socket, 400, "Pedido inválido");

        const r = await worker.fetch(aRequest(pedido), env);
        if (!r.webSocket) return rechazar(socket, r.status, await r.text());
        const extremo = r.webSocket.sala;
        // Abrimos condicional: se fue mientras la sala lo daba de alta
        if (socket.destroyed) return extremo.close(1006);
        let conectado = false;
        socket.once("close", () => { if (!conectado) extremo.close(1006); });
        wss.handleUpgrade(pedido, socket, cabeza, (ws) => {
            conectado = true;
            porDireccion.set(direccion, (porDireccion.get(direccion) || 0) + 1);
            conexiones.set(extremo, ws);
            extremo.addEventListener("close", () => {
                conexiones.delete(extremo);
                const quedan = porDireccion.get(direccion) - 1;
                if (quedan > 0) porDireccion.set(direccion, quedan);
                else porDireccion.delete(direccion);
            });
            extremo.conectar(ws);
        });
    } catch (error) {
        console.error("[CONEXIÓN]", error);
        socket.destroy();
    }
});

// Quitamos a quien perdió la conexión sin avisar (se cortó el Wi-Fi): si no, su personaje queda parado en la sala
setInterval(() => {
    const ahora = Date.now();
    for (const [extremo, ws] of conexiones) {
        if (ahora - extremo.ultimaActividad > SIN_ACTIVIDAD_MS) ws.terminate();
        else ws.ping();
    }
}, 15000);
// === FIN: Conexiones de jugadores ===

// === INICIO: Estado para la ventana y apagado ===
let cpuAnterior = process.cpuUsage(), momentoAnterior = performance.now();
setInterval(() => {
    if (!process.send) return;
    const cpu = process.cpuUsage(cpuAnterior), ahora = performance.now();
    const usoCpu = (cpu.user + cpu.system) / 10 / (ahora - momentoAnterior);
    cpuAnterior = process.cpuUsage();
    momentoAnterior = ahora;
    const lista = [...salas].map(([nombre, s]) => ({
        nombre,
        jugadores: s.contarJugadoresReales(),
        bots: s.players.size - s.contarJugadoresReales(),
        estado: s.roundState,
        modo: s.roundMode
    }));
    process.send({ tipo: "estado", salas: lista, usoCpu, memoriaMB: process.memoryUsage().rss / 1e6 });
}, 2000);

let apagando = false;
function apagar() {
    if (apagando) return;
    apagando = true;
    // 1012 = "el servicio se reinicia": el juego muestra SIN CONEXIÓN y reintenta solo
    for (const ws of conexiones.values()) ws.close(1012, "Servidor apagado");
    servidor.close();
    setTimeout(() => process.exit(0), 300);
}
process.on("SIGINT", apagar);
process.on("SIGTERM", apagar);
process.on("disconnect", apagar); // se cerró la ventana

servidor.on("error", (error) => {
    if (process.send) process.send({ tipo: "error", codigo: error.code, texto: error.message });
    console.error("[SERVIDOR]", error.message);
    setTimeout(() => process.exit(error.code === "EADDRINUSE" ? 98 : 1), 100);
});
// Solo escucha dentro de esta PC: de afuera se entra por el túnel, sin abrir puertos ni tocar el firewall
servidor.listen(PUERTO, "127.0.0.1", () => {
    console.log(`Servidor encendido en http://127.0.0.1:${PUERTO}`);
    if (process.send) process.send({ tipo: "listo", puerto: PUERTO });
});
// === FIN: Estado y apagado ===
