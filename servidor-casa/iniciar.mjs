// servidor-casa/iniciar.mjs — La ventana del servidor: enciende la sala y el túnel, muestra el estado y los vuelve a abrir si se caen.
// La sala corre en otro proceso (servidor.mjs): en Windows, un clic dentro de la ventana puede pausar al programa que escribe en ella
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const CARPETA = path.dirname(fileURLToPath(import.meta.url));
const config = JSON.parse(fs.readFileSync(path.join(CARPETA, "configuracion.json"), "utf8"));
const PUERTO = Number(process.env.ZP_PUERTO) || config.puerto || 8787;
const MODOS = { infection: "Infección", nemesis: "Nemesis" };
const FASES = { WAITING: "esperando jugadores", COUNTDOWN: "por empezar", PLAYING: "en juego", ROUND_END: "terminó la ronda" };

// Guardamos los mensajes de la última vez que se abrió y los de la anterior
const CARPETA_REGISTRO = path.join(CARPETA, "registro");
fs.mkdirSync(CARPETA_REGISTRO, { recursive: true });
const rutaRegistro = path.join(CARPETA_REGISTRO, "servidor.log");
try { fs.renameSync(rutaRegistro, path.join(CARPETA_REGISTRO, "servidor-anterior.log")); } catch { /* todavía no hay, o lo usa otra ventana */ }
const registro = fs.createWriteStream(rutaRegistro);
registro.on("error", () => {}); // sin registro se puede jugar igual
const TOPE_REGISTRO = 20 * 1024 * 1024;
let bytesRegistro = 0;
function anotar(texto) {
    if (bytesRegistro > TOPE_REGISTRO) return;
    bytesRegistro += texto.length;
    registro.write(texto);
}

let cerrando = false;
let sala = null, tunel = null;
let lineaEstado = "";

// Abrimos función que escribe un mensaje sin pisar la línea de estado, que siempre queda última
function mostrar(texto) {
    if (process.stdout.isTTY) process.stdout.write("\r\x1b[2K" + texto + "\n" + lineaEstado);
    else console.log(texto);
}
function mostrarEstado(texto) {
    if (texto === lineaEstado) return;
    lineaEstado = texto;
    if (process.stdout.isTTY) process.stdout.write("\r\x1b[2K" + texto.slice(0, (process.stdout.columns || 120) - 1));
}

const enlaceJuego = (servidor) => `${config.pagina}?servidor=${servidor}`;

// === INICIO: Sala ===
let caidasSala = 0;
function abrirSala() {
    const abiertaEn = Date.now();
    let motivo = "";
    sala = spawn(process.execPath, [path.join(CARPETA, "servidor.mjs")], { stdio: ["ignore", "pipe", "pipe", "ipc"], windowsHide: true });
    sala.stdout.on("data", (d) => anotar(String(d)));
    sala.stderr.on("data", (d) => anotar(String(d)));
    sala.on("message", (m) => {
        if (m.tipo === "listo") {
            mostrar(`Servidor encendido.\n\n  Para jugar vos en esta PC:\n  ${enlaceJuego(`ws://127.0.0.1:${m.puerto}`)}\n`);
            if (config.abrirAInternet && !tunel) abrirTunel();
        } else if (m.tipo === "error") {
            motivo = m.codigo;
        } else if (m.tipo === "estado") {
            const partes = m.salas.filter((s) => s.jugadores > 0).map((s) =>
                `${m.salas.length > 1 ? s.nombre + ": " : ""}Jugadores: ${s.jugadores} | Bots: ${s.bots} | ${MODOS[s.modo] || s.modo}, ${FASES[s.estado] || s.estado}`);
            mostrarEstado(`${partes.join("  ") || "Jugadores: 0 (la sala arranca cuando entra el primero)"} | Procesador: ${m.usoCpu.toFixed(0)}% de un núcleo | Memoria: ${m.memoriaMB.toFixed(0)} MB`);
        }
    });
    sala.on("exit", (codigo) => {
        sala = null;
        if (cerrando) return;
        if (motivo === "EADDRINUSE") {
            mostrar(`El puerto ${PUERTO} ya está en uso: seguramente el servidor ya está abierto en otra ventana.`);
            cerrar(1);
            return;
        }
        // Si se cae apenas abre, esperamos cada vez más; si venía andando bien, lo abrimos enseguida
        caidasSala = Date.now() - abiertaEn > 60000 ? 1 : caidasSala + 1;
        if (caidasSala > 5) {
            mostrar(`El servidor se cae apenas abre. El motivo está en: ${rutaRegistro}`);
            cerrar(1);
            return;
        }
        mostrar(`El servidor se cerró solo (código ${codigo}). Lo abro de nuevo...`);
        setTimeout(() => { if (!cerrando) abrirSala(); }, 1000 * caidasSala);
    });
}
// === FIN: Sala ===

// === INICIO: Túnel de Cloudflare (la dirección para entrar desde afuera) ===
function buscarCloudflared() {
    const enCarpeta = path.join(CARPETA, process.platform === "win32" ? "cloudflared.exe" : "cloudflared");
    return process.env.ZP_CLOUDFLARED || (fs.existsSync(enCarpeta) ? enCarpeta : "cloudflared");
}

let caidasTunel = 0;
function abrirTunel() {
    let direccion = null, resto = "";
    mostrar("Pidiendo la dirección para tus amigos...");
    const esteTunel = tunel = spawn(buscarCloudflared(), ["tunnel", "--no-autoupdate", "--url", `http://127.0.0.1:${PUERTO}`], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    const leer = (d) => {
        const texto = String(d);
        anotar(texto);
        if (direccion) return;
        resto = (resto + texto).slice(-4000);
        const hallada = resto.match(/https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/);
        if (!hallada) return;
        direccion = hallada[0];
        caidasTunel = 0;
        const enlace = enlaceJuego(direccion.replace("https:", "wss:"));
        mostrar(`\n  PARA TUS AMIGOS (cambia cada vez que abrís el servidor):\n  ${enlace}\n\nPuede tardar unos segundos en funcionar. Para apagar todo, cerrá esta ventana.\n`);
        fs.writeFileSync(path.join(CARPETA_REGISTRO, "enlace-para-amigos.txt"), enlace + "\n");
    };
    tunel.stdout.on("data", leer);
    tunel.stderr.on("data", leer);
    let terminado = false;
    const alTerminar = (error) => {
        if (terminado) return;
        terminado = true;
        if (tunel === esteTunel) tunel = null;
        if (cerrando) return;
        if (error && error.code === "ENOENT") {
            mostrar("No encontré Cloudflare Tunnel: solo se puede jugar desde esta PC. Abrí \"Instalar.bat\" para instalarlo.");
            return;
        }
        caidasTunel++;
        const espera = Math.min(60, 5 * caidasTunel);
        mostrar(direccion
            ? "Se cortó la dirección de tus amigos. Pido una nueva: vas a tener que pasarles el enlace otra vez."
            : `No pude conseguir la dirección para tus amigos. Reintento en ${espera} s (¿hay internet?).`);
        setTimeout(() => { if (!cerrando && !tunel) abrirTunel(); }, espera * 1000);
    };
    tunel.on("error", alTerminar);
    tunel.on("exit", () => alTerminar(null));
}
// === FIN: Túnel ===

function cerrar(codigo = 0) {
    if (cerrando) return;
    cerrando = true;
    if (tunel) tunel.kill();
    // Al cortar este canal la sala avisa a los jugadores y se apaga
    if (sala && sala.connected) sala.disconnect();
    process.exitCode = codigo;
    setTimeout(() => process.exit(codigo), 800);
}
for (const senal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(senal, () => cerrar(0));

mostrar("=== ZOMBIE PLAGUE OUTPOST - Servidor en esta PC ===\n");
abrirSala();
