// servidor-casa/cloudflare-local.mjs — Imita en Node las tres piezas de Cloudflare que usa src/index.js:
// el módulo "cloudflare:workers", WebSocketPair y la respuesta 101. Así src/ corre igual acá y en Cloudflare, sin cambios.
import { registerHooks } from "node:module";

// === INICIO: Carga de módulos ===
const MODULO_WORKERS = "data:text/javascript," + encodeURIComponent(
    "export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }"
);

registerHooks({
    resolve(nombre, contexto, siguiente) {
        if (nombre === "cloudflare:workers") return { url: MODULO_WORKERS, format: "module", shortCircuit: true };
        const resultado = siguiente(nombre, contexto);
        // src/ y public/ no tienen package.json: le decimos a Node que sus .js son módulos
        if (/\/(src|public)\/.*\.js$/.test(resultado.url) && !resultado.url.includes("/node_modules/")) {
            return { ...resultado, format: "module" };
        }
        return resultado;
    }
}); // Cerramos los ganchos de carga
// === FIN: Carga de módulos ===

// === INICIO: Conexiones ===
// Si un jugador no llega a recibir los datos se le acumulan en memoria: pasado este tope lo damos por desconectado
const TOPE_PENDIENTE_BYTES = 2 * 1024 * 1024;

// Abrimos la clase del extremo que usa la sala: guarda lo que se envía hasta que la conexión real está lista
export class SocketSala extends EventTarget {
    constructor() {
        super();
        this._ws = null;
        this._pendientes = [];
        this._cerrado = false;
        this.ultimaActividad = Date.now();
    }

    accept() {}

    send(datos) {
        if (this._cerrado) throw new Error("La conexión está cerrada");
        // La sala reutiliza el mismo buffer en cada tick: copiamos para no pisar datos que todavía no salieron
        const salida = typeof datos === "string"
            ? datos
            : Buffer.from(ArrayBuffer.isView(datos) ? new Uint8Array(datos.buffer, datos.byteOffset, datos.byteLength) : new Uint8Array(datos));
        if (!this._ws) {
            this._pendientes.push(salida);
            return;
        }
        if (this._ws.bufferedAmount > TOPE_PENDIENTE_BYTES) {
            this._ws.terminate();
            return;
        }
        this._ws.send(salida);
    }

    close(codigo = 1000, motivo = "") {
        if (this._ws) this._ws.close(codigo, motivo);
        else this._avisarCierre(codigo, motivo);
    }

    // Abrimos el método que engancha la conexión real (paquete "ws") y le manda lo que quedó esperando
    conectar(ws) {
        this._ws = ws;
        ws.on("message", (datos, esBinario) => {
            this.ultimaActividad = Date.now();
            const evento = new Event("message");
            evento.data = esBinario ? new Uint8Array(datos).buffer : datos.toString();
            this.dispatchEvent(evento);
        });
        ws.on("pong", () => { this.ultimaActividad = Date.now(); });
        // "ws" siempre dispara close después de error: con close alcanza
        ws.on("error", () => {});
        ws.on("close", (codigo, motivo) => this._avisarCierre(codigo, String(motivo)));
        for (const salida of this._pendientes.splice(0)) ws.send(salida);
    } // Cerramos el método conectar

    _avisarCierre(codigo, motivo) {
        if (this._cerrado) return;
        this._cerrado = true;
        const evento = new Event("close");
        evento.code = codigo;
        evento.reason = motivo;
        this.dispatchEvent(evento);
    }
} // Cerramos la clase SocketSala

globalThis.WebSocketPair = class WebSocketPair {
    constructor() {
        const sala = new SocketSala();
        this[0] = { sala };
        this[1] = sala;
    }
};

// Node no permite crear una Response con código 101: guardamos el socket en una respuesta común
const RespuestaNode = globalThis.Response;
globalThis.Response = class Response extends RespuestaNode {
    constructor(cuerpo, opciones = {}) {
        const esSocket = opciones.status === 101;
        super(esSocket ? null : cuerpo, esSocket ? {} : opciones);
        this.webSocket = opciones.webSocket || null;
    }
};
// === FIN: Conexiones ===

// === INICIO: Reloj ===
// La sala avanza 50 ms fijos por tick. El temporizador de Windows se atrasa hasta 15 ms en cada vuelta y los bots irían más
// lento que en Cloudflare: este setInterval apunta a la hora en que tocaba cada vuelta y recupera el atraso en la siguiente
globalThis.setInterval = (funcion, ms = 1, ...argumentos) => {
    const reloj = { timer: null, activo: true };
    let toca = performance.now() + ms;
    const vuelta = () => {
        if (!reloj.activo) return;
        toca += ms;
        const ahora = performance.now();
        // Si la PC se trabó un rato, seguimos desde ahora en vez de correr todas las vueltas perdidas juntas
        if (ahora - toca > ms * 3) toca = ahora + ms;
        reloj.timer = setTimeout(vuelta, Math.max(0, toca - ahora));
        funcion(...argumentos);
    };
    reloj.timer = setTimeout(vuelta, ms);
    return reloj;
};
const clearIntervalNode = globalThis.clearInterval;
globalThis.clearInterval = (reloj) => {
    if (reloj && "activo" in Object(reloj)) {
        reloj.activo = false;
        clearTimeout(reloj.timer);
    } else {
        clearIntervalNode(reloj);
    }
};
// === FIN: Reloj ===
