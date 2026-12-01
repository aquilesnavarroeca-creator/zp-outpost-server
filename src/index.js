// Importamos la clase base DurableObject desde el entorno de Cloudflare Workers
import { DurableObject } from "cloudflare:workers";

// Constantes de configuración del modo Zombie Plague
const MAX_PLAYERS = 32;
const MIN_PLAYERS_TO_START = 2;
const PREP_SECONDS = 10; // Tiempo de preparación antes de la infección (zp_delay)
const ROUND_SECONDS = 120; // Duración máxima de cada ronda en segundos
const HUMAN_HP = 100; // Vida inicial de un humano
const FIRST_ZOMBIE_HP = 2000; // Vida inicial del Primer Zombie

// =====================================================================
//  DURABLE OBJECT: SALA ZOMBIE PLAGUE (HASTA 32 JUGADORES)
// =====================================================================
// Abrimos la clase ZombieRoom que controla el estado y las rondas de la sala
export class ZombieRoom extends DurableObject {
  // Abrimos el constructor de la sala
  constructor(ctx, env) {
    // Llamamos al constructor padre de DurableObject
    super(ctx, env);
    // Creamos el contenedor Map que asocia cada WebSocket con los datos del jugador
    this.players = new Map();
    // Contador incremental para asignar IDs únicos por sesión
    this.nextId = 1;
    // Estado actual de la ronda: "WAITING", "COUNTDOWN", "PLAYING" o "ROUND_END"
    this.roundState = "WAITING";
    // Segundos restantes de la fase actual
    this.roundTimer = 0;
    // Referencia al temporizador principal de 1 segundo (null cuando está detenido)
    this.loopId = null;
  } // Cerramos el constructor de la sala

  // Abrimos el método que enciende el reloj de rondas si todavía no está corriendo
  iniciarRelojSala() {
    // Abrimos condicional: solo creamos el intervalo si no existe uno activo
    if (!this.loopId) {
      // Abrimos el temporizador que ejecuta tickRonda cada 1000 ms (1 segundo)
      this.loopId = setInterval(() => {
        // Llamamos a la máquina de estados de la ronda
        this.tickRonda();
      }, 1000); // Cerramos el temporizador setInterval de la sala
    } // Cerramos el condicional de verificación de loopId
  } // Cerramos el método iniciarRelojSala

  // Abrimos el método que apaga el reloj cuando la sala queda vacía para ahorrar CPU
  detenerRelojSala() {
    // Abrimos condicional: si hay un reloj corriendo, lo limpiamos
    if (this.loopId) {
      clearInterval(this.loopId);
      this.loopId = null;
    } // Cerramos el condicional de limpieza de loopId
    // Dejamos la sala reseteada esperando jugadores
    this.roundState = "WAITING";
    this.roundTimer = 0;
  } // Cerramos el método detenerRelojSala

  // Abrimos el método que se ejecuta cada segundo para avanzar el flujo de la ronda
  tickRonda() {
    // Abrimos condicional: si hay menos del mínimo de jugadores, volvemos a esperar
    if (this.players.size < MIN_PLAYERS_TO_START) {
      // Abrimos condicional: si veníamos de una ronda activa, reiniciamos el estado
      if (this.roundState !== "WAITING") {
        this.roundState = "WAITING";
        this.roundTimer = 0;
        // Abrimos bucle: devolvemos a todos los conectados al estado de humano
        for (const p of this.players.values()) {
          p.isZombie = false;
          p.hp = HUMAN_HP;
        } // Cerramos el bucle de reseteo de jugadores
        // Abrimos el contenedor de aviso de espera
        const avisoEspera = {
          type: "round_state",
          state: "WAITING",
          seconds: 0
        }; // Cerramos el contenedor avisoEspera
        // Avisamos a los clientes conectados
        this.broadcast(avisoEspera);
      } // Cerramos condicional de transición a WAITING
      return;
    } // Cerramos condicional de mínimo de jugadores

    // Abrimos condicional: si estábamos esperando y ya somos 2 o más, arrancamos preparación
    if (this.roundState === "WAITING") {
      this.iniciarCuentaRegresiva();
      return;
    } // Cerramos condicional de inicio desde WAITING

    // Abrimos condicional: fase de cuenta regresiva previa a la infección
    if (this.roundState === "COUNTDOWN") {
      // Descontamos 1 segundo del reloj de preparación
      this.roundTimer--;

      // Abrimos condicional: si todavía queda tiempo, informamos el segundo actual
      if (this.roundTimer > 0) {
        // Abrimos el contenedor de estado del contador
        const paqueteTiempo = {
          type: "round_state",
          state: "COUNTDOWN",
          seconds: this.roundTimer
        }; // Cerramos el contenedor paqueteTiempo
        this.broadcast(paqueteTiempo);
      } else {
        // Si llegó a 0, elegimos al Primer Zombie y comienza el combate
        this.elegirPrimerZombie();
      } // Cerramos el condicional de fin de cuenta regresiva
      return;
    } // Cerramos condicional de fase COUNTDOWN

    // Abrimos condicional: fase activa de infección en juego
    if (this.roundState === "PLAYING") {
      // Descontamos 1 segundo del reloj de la ronda
      this.roundTimer--;

      // Verificamos si ya ganó algún bando
      this.verificarFinDeRonda();

      // Abrimos condicional: si la ronda sigue activa y se acabó el tiempo, ganan Humanos
      if (this.roundState === "PLAYING") {
        // Abrimos condicional: si el contador llegó a 0
        if (this.roundTimer <= 0) {
          this.finalizarRonda("HUMANS", "¡LOS HUMANOS SOBREVIVIERON AL TIEMPO!");
        } else {
          // Abrimos el contenedor de sincronización de tiempo restante de ronda
          const paqueteJuego = {
            type: "round_state",
            state: "PLAYING",
            seconds: this.roundTimer
          }; // Cerramos el contenedor paqueteJuego
          this.broadcast(paqueteJuego);
        } // Cerramos el condicional de tiempo agotado
      } // Cerramos el condicional de ronda aún activa
      return;
    } // Cerramos condicional de fase PLAYING

    // Abrimos condicional: pausa breve al terminar una ronda antes de empezar la siguiente
    if (this.roundState === "ROUND_END") {
      this.roundTimer--;
      // Abrimos condicional: al terminar la pausa, arrancamos una ronda nueva
      if (this.roundTimer <= 0) {
        this.iniciarCuentaRegresiva();
      } // Cerramos condicional de reinicio automático
    } // Cerramos condicional de fase ROUND_END
  } // Cerramos el método tickRonda

  // Abrimos el método que resetea a todos como humanos e inicia los 10s de preparación
  iniciarCuentaRegresiva() {
    // Abrimos bucle: curamos y volvemos humanos a todos los jugadores de la sala
    for (const p of this.players.values()) {
      p.isZombie = false;
      p.hp = HUMAN_HP;
    } // Cerramos el bucle de limpieza de jugadores

    // Cambiamos el estado a cuenta regresiva y cargamos los segundos de preparación
    this.roundState = "COUNTDOWN";
    this.roundTimer = PREP_SECONDS;

    // Armamos la lista actualizada de todos los jugadores
    const listaJugadores = Array.from(this.players.values());

    // Abrimos el contenedor de reinicio de ronda
    const paqueteReset = {
      type: "round_reset",
      state: "COUNTDOWN",
      seconds: this.roundTimer,
      players: listaJugadores
    }; // Cerramos el contenedor paqueteReset

    // Avisamos a toda la sala que arrancó una nueva ronda
    this.broadcast(paqueteReset);
    console.log(`[ZP] Nueva ronda en preparación (${PREP_SECONDS}s). Jugadores: ${this.players.size}`);
  } // Cerramos el método iniciarCuentaRegresiva

  // Abrimos el método que elige al azar al Primer Zombie (equivale a zp_round_started)
  elegirPrimerZombie() {
    // Convertimos los jugadores conectados a un array para elegir por índice
    const lista = Array.from(this.players.values());
    // Abrimos condicional: si no hay jugadores, volvemos a espera
    if (lista.length === 0) {
      this.roundState = "WAITING";
      return;
    } // Cerramos condicional de sala vacía

    // Elegimos un índice aleatorio entre los jugadores presentes
    const indiceAzar = Math.floor(Math.random() * lista.length);
    const primerZombie = lista[indiceAzar];

    // Marcamos al elegido como Zombie y le asignamos su vida especial
    primerZombie.isZombie = true;
    primerZombie.hp = FIRST_ZOMBIE_HP;

    // Pasamos la sala a estado PLAYING y cargamos el reloj de la ronda
    this.roundState = "PLAYING";
    this.roundTimer = ROUND_SECONDS;

    // Abrimos el contenedor de evento de infección inicial
    const paqueteInfeccion = {
      type: "infect",
      id: primerZombie.id,
      hp: primerZombie.hp,
      isFirstZombie: true,
      seconds: this.roundTimer
    }; // Cerramos el contenedor paqueteInfeccion

    // Notificamos a todos los clientes quién es el Primer Zombie
    this.broadcast(paqueteInfeccion);
    console.log(`[ZP] ¡Primer Zombie elegido! Jugador ID ${primerZombie.id} (${FIRST_ZOMBIE_HP} HP)`);
  } // Cerramos el método elegirPrimerZombie

  // Abrimos el método que revisa si algún bando ya cumplió la condición de victoria
  verificarFinDeRonda() {
    // Contadores de jugadores por bando
    let humanos = 0;
    let zombies = 0;

    // Abrimos bucle: contamos cuántos humanos y cuántos zombies quedan en la sala
    for (const p of this.players.values()) {
      // Abrimos condicional: clasificamos por bandera isZombie
      if (p.isZombie) {
        zombies++;
      } else {
        humanos++;
      } // Cerramos condicional de conteo por bando
    } // Cerramos el bucle de conteo

    // Abrimos condicional: si no quedan humanos, ganan los zombies
    if (humanos === 0 && zombies > 0) {
      this.finalizarRonda("ZOMBIES", "¡LOS ZOMBIES INFECTARON A TODOS!");
    } else if (zombies === 0 && humanos > 0) {
      // Si el último zombie se desconectó o murió, ganan los humanos
      this.finalizarRonda("HUMANS", "¡LOS HUMANOS ELIMINARON LA PLAGA!");
    } // Cerramos condicional de victoria
  } // Cerramos el método verificarFinDeRonda

  // Abrimos el método que declara ganador y abre una pausa de 5s antes de la próxima ronda
  finalizarRonda(ganador, motivo) {
    this.roundState = "ROUND_END";
    this.roundTimer = 5;

    // Abrimos el contenedor de fin de ronda
    const paqueteFin = {
      type: "round_end",
      winner: ganador,
      reason: motivo,
      nextRoundIn: this.roundTimer
    }; // Cerramos el contenedor paqueteFin

    // Avisamos a toda la sala el resultado de la ronda
    this.broadcast(paqueteFin);
    console.log(`[ZP] Fin de ronda. Ganador: ${ganador} (${motivo})`);
  } // Cerramos el método finalizarRonda

  // Abrimos el método fetch que recibe cada nueva conexión WebSocket
  async fetch(request) {
    // Abrimos condicional: validamos que sea una conexión WebSocket
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("Se esperaba una conexión WebSocket", { status: 426 });
    } // Cerramos condicional de cabecera Upgrade

    // Abrimos condicional: rechazamos si la sala alcanzó los 32 jugadores
    if (this.players.size >= MAX_PLAYERS) {
      return new Response("Sala llena (32/32)", { status: 503 });
    } // Cerramos condicional de cupo máximo

    // Creamos el par de sockets cliente/servidor
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];

    // Aceptamos la conexión en el servidor
    server.accept();

    // Abrimos el contenedor objeto con el estado inicial del jugador recién llegado
    const player = {
      id: this.nextId++,
      x: 0,
      y: 2,
      z: 24,
      yaw: 0,
      pitch: 0,
      isZombie: false,
      hp: HUMAN_HP
    }; // Cerramos el contenedor player

    // Guardamos al jugador en el mapa de conectados
    this.players.set(server, player);

    // Nos aseguramos de que el reloj de rondas esté encendido
    this.iniciarRelojSala();

    // Armamos la foto actual de jugadores y estado de ronda para el recién llegado
    const snapshot = Array.from(this.players.values());
    // Abrimos el contenedor de bienvenida con info de ronda incluida
    const paqueteWelcome = {
      type: "welcome",
      id: player.id,
      players: snapshot,
      roundState: this.roundState,
      seconds: this.roundTimer
    }; // Cerramos el contenedor paqueteWelcome

    // Enviamos el welcome únicamente al cliente que acaba de entrar
    server.send(JSON.stringify(paqueteWelcome));

    // Abrimos el contenedor de aviso de entrada para el resto de la sala
    const paqueteJoin = {
      type: "join",
      player: player
    }; // Cerramos el contenedor paqueteJoin
    this.broadcast(paqueteJoin, server);

    // Registramos el ingreso en los logs de Cloudflare
    console.log(`[JOIN] Jugador ID ${player.id} conectado. Total en sala: ${this.players.size}/${MAX_PLAYERS}`);

    // Abrimos el listener 'message' para procesar los paquetes del cliente
    server.addEventListener("message", (event) => {
      // Abrimos bloque try para parsear JSON de forma segura
      try {
        // Convertimos el texto recibido a objeto
        const msg = JSON.parse(event.data);

        // Abrimos condicional: respuesta de ping/pong solo al emisor
        if (msg.type === "ping") {
          // Abrimos el contenedor de respuesta pong
          const respuestaPong = {
            type: "pong",
            t: msg.t
          }; // Cerramos el contenedor respuestaPong
          server.send(JSON.stringify(respuestaPong));
          return;
        } // Cerramos condicional 'ping'

        // Abrimos condicional: actualización de posición y rotación
        if (msg.type === "move") {
          player.x = msg.x;
          player.y = msg.y;
          player.z = msg.z;
          player.yaw = msg.yaw;
          player.pitch = msg.pitch;

          // Abrimos el contenedor de retransmisión de movimiento
          const paqueteMove = {
            type: "move",
            id: player.id,
            x: player.x,
            y: player.y,
            z: player.z,
            yaw: player.yaw,
            pitch: player.pitch
          }; // Cerramos el contenedor paqueteMove

          this.broadcast(paqueteMove, server);
        } // Cerramos condicional 'move'
      } catch (err) {
        console.error(`[ERROR] Paquete inválido del jugador ID ${player.id}:`, err.message, "| Crudo:", event.data);
      } // Cerramos el bloque try/catch
    }); // Cerramos el listener 'message'

    // Abrimos el listener 'close' cuando el jugador cierra la pestaña o pierde red
    server.addEventListener("close", () => {
      // Quitamos al jugador del mapa
      this.players.delete(server);

      // Abrimos el contenedor de aviso de salida
      const paqueteLeave = {
        type: "leave",
        id: player.id
      }; // Cerramos el contenedor paqueteLeave
      this.broadcast(paqueteLeave);

      console.log(`[LEAVE] Jugador ID ${player.id} desconectado. Restantes: ${this.players.size}/${MAX_PLAYERS}`);

      // Abrimos condicional: si no queda nadie apagamos el reloj; si estábamos jugando chequeamos victoria
      if (this.players.size === 0) {
        this.detenerRelojSala();
      } else if (this.roundState === "PLAYING") {
        this.verificarFinDeRonda();
      } // Cerramos el condicional de limpieza post-desconexión
    }); // Cerramos el listener 'close'

    // Devolvemos la respuesta de cambio de protocolo WebSocket al navegador
    return new Response(null, { status: 101, webSocket: client });
  } // Cerramos el método fetch

  // Abrimos el método broadcast para enviar un paquete JSON a toda la sala
  broadcast(data, excludeSocket = null) {
    // Convertimos el objeto a texto JSON una sola vez
    const payload = JSON.stringify(data);
    // Abrimos bucle sobre cada WebSocket conectado
    for (const socket of this.players.keys()) {
      // Saltamos al emisor si fue excluido
      if (socket === excludeSocket) continue;
      // Abrimos bloque try para que un socket caído no corte el envío al resto
      try {
        socket.send(payload);
      } catch (e) {
        // El socket roto se limpiará en el evento close
      } // Cerramos bloque try/catch de envío individual
    } // Cerramos el bucle de envío broadcast
  } // Cerramos el método broadcast
} // Cerramos la clase ZombieRoom

// =====================================================================
//  WORKER PRINCIPAL: ENRUTA AL DURABLE OBJECT DE LA SALA
// =====================================================================
// Abrimos el objeto exportado del Worker principal
export default {
  // Abrimos la función fetch principal que redirige a la sala correspondiente
  async fetch(request, env) {
    // Parseamos la URL entrante
    const url = new URL(request.url);
    // Leemos el parámetro ?room= (por defecto usamos "principal")
    const roomName = url.searchParams.get("room") || "principal";
    // Obtenemos el ID del Durable Object para esa sala
    const id = env.ZOMBIE_ROOM.idFromName(roomName);
    // Obtenemos la referencia a la sala
    const room = env.ZOMBIE_ROOM.get(id);
    // Reenviamos la conexión WebSocket a la sala
    return room.fetch(request);
  } // Cerramos la función fetch principal del Worker
}; // Cerramos el objeto exportado del Worker principal
