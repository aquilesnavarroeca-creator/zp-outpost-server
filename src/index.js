// Importamos la clase base DurableObject desde Cloudflare Workers
import { DurableObject } from "cloudflare:workers";

// Constantes de balance del modo Zombie Plague
const MAX_PLAYERS = 32;
const MIN_PLAYERS_TO_START = 2;
const PREP_SECONDS = 10; // Tiempo de preparación (zp_delay)
const ROUND_SECONDS = 120; // Duración máxima de la ronda
const HUMAN_HP = 100; // Vida inicial de un humano
const FIRST_ZOMBIE_HP = 2000; // Vida del Primer Zombie
const ZOMBIE_INFECTED_HP = 1000; // Vida de un humano recién infectado
const RIFLE_DAMAGE = 45; // Daño por bala al cuerpo
const RIFLE_HEADSHOT_DAMAGE = 95; // Daño por bala a la cabeza
const CLAW_MAX_RANGE = 3.5; // Distancia máxima validada en el servidor para la garra (en metros)

// =====================================================================
//  DURABLE OBJECT: SALA ZOMBIE PLAGUE (HASTA 32 JUGADORES)
// =====================================================================
// Abrimos la clase ZombieRoom que administra jugadores, rondas y combate
export class ZombieRoom extends DurableObject {
  // Abrimos el constructor de la sala
  constructor(ctx, env) {
    // Llamamos al constructor padre de DurableObject
    super(ctx, env);
    // Creamos el contenedor Map que relaciona cada WebSocket con su objeto jugador
    this.players = new Map();
    // Contador incremental para asignar IDs únicos
    this.nextId = 1;
    // Estado actual de la ronda: "WAITING", "COUNTDOWN", "PLAYING" o "ROUND_END"
    this.roundState = "WAITING";
    // Segundos restantes de la fase actual
    this.roundTimer = 0;
    // Referencia al temporizador principal de 1 segundo
    this.loopId = null;
  } // Cerramos el constructor de la sala

  // Abrimos el método auxiliar que busca un jugador conectado por su ID numérico
  buscarJugadorPorId(idBuscado) {
    // Abrimos bucle sobre todos los jugadores registrados en el mapa
    for (const p of this.players.values()) {
      // Abrimos condicional: si coincide el ID, devolvemos el objeto del jugador
      if (p.id === idBuscado) {
        return p;
      } // Cerramos condicional de coincidencia de ID
    } // Cerramos el bucle de búsqueda de jugador
    // Si no lo encontramos, devolvemos null
    return null;
  } // Cerramos el método buscarJugadorPorId

  // Abrimos el método que enciende el reloj de rondas si estaba apagado
  iniciarRelojSala() {
    // Abrimos condicional: creamos el intervalo solo si no existe uno corriendo
    if (!this.loopId) {
      // Abrimos el temporizador que llama a tickRonda cada 1000 ms (1 segundo)
      this.loopId = setInterval(() => {
        this.tickRonda();
      }, 1000); // Cerramos el temporizador setInterval de la sala
    } // Cerramos condicional de verificación de loopId
  } // Cerramos el método iniciarRelojSala

  // Abrimos el método que detiene el reloj cuando la sala queda vacía
  detenerRelojSala() {
    // Abrimos condicional: limpiamos el intervalo activo si existe
    if (this.loopId) {
      clearInterval(this.loopId);
      this.loopId = null;
    } // Cerramos condicional de limpieza de loopId
    // Dejamos la sala lista esperando jugadores
    this.roundState = "WAITING";
    this.roundTimer = 0;
  } // Cerramos el método detenerRelojSala

  // Abrimos el método que avanza el estado de la ronda cada segundo
  tickRonda() {
    // Abrimos condicional: si no llegamos al mínimo de jugadores, volvemos a esperar
    if (this.players.size < MIN_PLAYERS_TO_START) {
      // Abrimos condicional: si veníamos de una partida activa, reseteamos a todos
      if (this.roundState !== "WAITING") {
        this.roundState = "WAITING";
        this.roundTimer = 0;
        // Abrimos bucle: devolvemos a todos los jugadores como humanos vivos
        for (const p of this.players.values()) {
          p.isZombie = false;
          p.alive = true;
          p.hp = HUMAN_HP;
        } // Cerramos el bucle de reseteo de jugadores
        // Abrimos el contenedor de aviso de espera
        const avisoEspera = {
          type: "round_state",
          state: "WAITING",
          seconds: 0
        }; // Cerramos el contenedor avisoEspera
        this.broadcast(avisoEspera);
      } // Cerramos condicional de transición a WAITING
      return;
    } // Cerramos condicional de mínimo de jugadores

    // Abrimos condicional: si estábamos esperando y ya hay 2 o más, arranca preparación
    if (this.roundState === "WAITING") {
      this.iniciarCuentaRegresiva();
      return;
    } // Cerramos condicional de inicio desde WAITING

    // Abrimos condicional: fase de cuenta regresiva previa a la infección
    if (this.roundState === "COUNTDOWN") {
      this.roundTimer--;
      // Abrimos condicional: avisamos los segundos o elegimos al Primer Zombie al llegar a 0
      if (this.roundTimer > 0) {
        // Abrimos el contenedor de estado de cuenta regresiva
        const paqueteTiempo = {
          type: "round_state",
          state: "COUNTDOWN",
          seconds: this.roundTimer
        }; // Cerramos el contenedor paqueteTiempo
        this.broadcast(paqueteTiempo);
      } else {
        this.elegirPrimerZombie();
      } // Cerramos condicional de fin de cuenta regresiva
      return;
    } // Cerramos condicional de fase COUNTDOWN

    // Abrimos condicional: fase de combate activo
    if (this.roundState === "PLAYING") {
      this.roundTimer--;
      this.verificarFinDeRonda();

      // Abrimos condicional: si la ronda sigue en curso, verificamos si se agotó el tiempo
      if (this.roundState === "PLAYING") {
        // Abrimos condicional: si el tiempo llegó a 0 ganan los Humanos
        if (this.roundTimer <= 0) {
          this.finalizarRonda("HUMANS", "¡LOS HUMANOS SOBREVIVIERON AL TIEMPO!");
        } else {
          // Abrimos el contenedor de sincronización de reloj de juego
          const paqueteJuego = {
            type: "round_state",
            state: "PLAYING",
            seconds: this.roundTimer
          }; // Cerramos el contenedor paqueteJuego
          this.broadcast(paqueteJuego);
        } // Cerramos condicional de tiempo agotado
      } // Cerramos condicional de ronda activa
      return;
    } // Cerramos condicional de fase PLAYING

    // Abrimos condicional: pausa corta al terminar una ronda antes de iniciar la siguiente
    if (this.roundState === "ROUND_END") {
      this.roundTimer--;
      // Abrimos condicional: al llegar a 0 iniciamos una nueva ronda
      if (this.roundTimer <= 0) {
        this.iniciarCuentaRegresiva();
      } // Cerramos condicional de reinicio automático
    } // Cerramos condicional de fase ROUND_END
  } // Cerramos el método tickRonda

  // Abrimos el método que revive a todos como Humanos e inicia los 10s de preparación
  iniciarCuentaRegresiva() {
    // Abrimos bucle: curamos, revivimos y volvemos humanos a todos los jugadores
    for (const p of this.players.values()) {
      p.isZombie = false;
      p.alive = true;
      p.hp = HUMAN_HP;
    } // Cerramos el bucle de reseteo de jugadores

    this.roundState = "COUNTDOWN";
    this.roundTimer = PREP_SECONDS;

    // Creamos la lista de jugadores actualizada para enviar al cliente
    const listaJugadores = Array.from(this.players.values());

    // Abrimos el contenedor de reinicio de ronda
    const paqueteReset = {
      type: "round_reset",
      state: "COUNTDOWN",
      seconds: this.roundTimer,
      players: listaJugadores
    }; // Cerramos el contenedor paqueteReset

    this.broadcast(paqueteReset);
    console.log(`[ZP] Nueva ronda en preparación (${PREP_SECONDS}s). Jugadores: ${this.players.size}`);
  } // Cerramos el método iniciarCuentaRegresiva

  // Abrimos el método que elige al azar al Primer Zombie de la ronda
  elegirPrimerZombie() {
    // Convertimos el mapa de jugadores a array
    const lista = Array.from(this.players.values());
    // Abrimos condicional: verificamos que haya jugadores presentes
    if (lista.length === 0) {
      this.roundState = "WAITING";
      return;
    } // Cerramos condicional de lista vacía

    // Elegimos al azar un jugador para ser el Primer Zombie
    const indiceAzar = Math.floor(Math.random() * lista.length);
    const primerZombie = lista[indiceAzar];

    // Asignamos estado Zombie, vivo y vida inicial especial
    primerZombie.isZombie = true;
    primerZombie.alive = true;
    primerZombie.hp = FIRST_ZOMBIE_HP;

    this.roundState = "PLAYING";
    this.roundTimer = ROUND_SECONDS;

    // Abrimos el contenedor de infección inicial
    const paqueteInfeccion = {
      type: "infect",
      id: primerZombie.id,
      attackerId: null,
      hp: primerZombie.hp,
      isFirstZombie: true,
      seconds: this.roundTimer
    }; // Cerramos el contenedor paqueteInfeccion

    this.broadcast(paqueteInfeccion);
    console.log(`[ZP] ¡Primer Zombie elegido! Jugador ID ${primerZombie.id} (${FIRST_ZOMBIE_HP} HP)`);
  } // Cerramos el método elegirPrimerZombie

  // Abrimos el método que verifica si algún bando ya ganó contando solo jugadores vivos
  verificarFinDeRonda() {
    let humanosVivos = 0;
    let zombiesVivos = 0;

    // Abrimos bucle: contamos cuántos humanos y zombies siguen vivos en la ronda
    for (const p of this.players.values()) {
      // Saltamos a los jugadores que ya murieron en esta ronda
      if (!p.alive) continue;
      // Abrimos condicional: sumamos según bando
      if (p.isZombie) {
        zombiesVivos++;
      } else {
        humanosVivos++;
      } // Cerramos condicional de conteo por bando
    } // Cerramos el bucle de conteo de vivos

    // Abrimos condicional: declaramos ganador si uno de los dos bandos quedó en cero
    if (humanosVivos === 0 && zombiesVivos > 0) {
      this.finalizarRonda("ZOMBIES", "¡LOS ZOMBIES INFECTARON A TODOS!");
    } else if (zombiesVivos === 0 && humanosVivos > 0) {
      this.finalizarRonda("HUMANS", "¡LOS HUMANOS ELIMINARON LA PLAGA!");
    } else if (humanosVivos === 0 && zombiesVivos === 0) {
      this.finalizarRonda("HUMANS", "RONDA EMPATADA");
    } // Cerramos condicional de condición de victoria
  } // Cerramos el método verificarFinDeRonda

  // Abrimos el método que cierra la ronda y abre una pausa de 5s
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

    this.broadcast(paqueteFin);
    console.log(`[ZP] Fin de ronda. Ganador: ${ganador} (${motivo})`);
  } // Cerramos el método finalizarRonda

  // Abrimos el método fetch que recibe cada conexión WebSocket nueva
  async fetch(request) {
    // Abrimos condicional: validamos cabecera WebSocket
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("Se esperaba una conexión WebSocket", { status: 426 });
    } // Cerramos condicional de cabecera Upgrade

    // Abrimos condicional: validamos el tope de 32 jugadores
    if (this.players.size >= MAX_PLAYERS) {
      return new Response("Sala llena (32/32)", { status: 503 });
    } // Cerramos condicional de sala llena

    // Creamos el par de sockets cliente/servidor y aceptamos el del servidor
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    server.accept();

    // Abrimos el contenedor objeto con el estado inicial del jugador
    const player = {
      id: this.nextId++,
      x: 0,
      y: 2,
      z: 24,
      yaw: 0,
      pitch: 0,
      isZombie: false,
      alive: true,
      hp: HUMAN_HP
    }; // Cerramos el contenedor player

    // Registramos al jugador y encendemos el reloj de rondas
    this.players.set(server, player);
    this.iniciarRelojSala();

    // Armamos el snapshot de jugadores y el paquete de bienvenida
    const snapshot = Array.from(this.players.values());
    // Abrimos el contenedor paqueteWelcome
    const paqueteWelcome = {
      type: "welcome",
      id: player.id,
      players: snapshot,
      roundState: this.roundState,
      seconds: this.roundTimer
    }; // Cerramos el contenedor paqueteWelcome
    server.send(JSON.stringify(paqueteWelcome));

    // Abrimos el contenedor paqueteJoin para notificar al resto
    const paqueteJoin = {
      type: "join",
      player: player
    }; // Cerramos el contenedor paqueteJoin
    this.broadcast(paqueteJoin, server);

    console.log(`[JOIN] Jugador ID ${player.id} conectado. Total en sala: ${this.players.size}/${MAX_PLAYERS}`);

    // Abrimos el listener 'message' para procesar todos los paquetes del cliente
    server.addEventListener("message", (event) => {
      // Abrimos bloque try para parsear el JSON con seguridad
      try {
        const msg = JSON.parse(event.data);

        // 1. Ping/Pong: devolvemos latencia únicamente al emisor
        // Abrimos condicional 'ping'
        if (msg.type === "ping") {
          // Abrimos el contenedor respuestaPong
          const respuestaPong = {
            type: "pong",
            t: msg.t
          }; // Cerramos el contenedor respuestaPong
          server.send(JSON.stringify(respuestaPong));
          return;
        } // Cerramos condicional 'ping'

        // 2. Movimiento: solo aceptamos movimiento si el jugador está vivo
        // Abrimos condicional 'move'
        if (msg.type === "move" && player.alive) {
          player.x = msg.x;
          player.y = msg.y;
          player.z = msg.z;
          player.yaw = msg.yaw;
          player.pitch = msg.pitch;

          // Abrimos el contenedor paqueteMove para retransmitir al resto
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
          return;
        } // Cerramos condicional 'move'

        // 3. Disparo de Humano a Zombie (daño + knockback + muerte)
        // Abrimos condicional 'shoot_hit'
        if (msg.type === "shoot_hit") {
          // Validamos que estemos en ronda activa y que el atacante sea un Humano vivo
          if (this.roundState !== "PLAYING" || player.isZombie || !player.alive) return;

          // Buscamos a la víctima por ID y verificamos que sea un Zombie vivo
          const victima = this.buscarJugadorPorId(msg.targetId);
          if (!victima || !victima.alive || !victima.isZombie) return;

          // Calculamos el daño en el servidor (evita que un cliente modifique su daño)
          const esCabeza = !!msg.isHeadshot;
          const danio = esCabeza ? RIFLE_HEADSHOT_DAMAGE : RIFLE_DAMAGE;
          victima.hp = Math.max(0, victima.hp - danio);

          // Abrimos el contenedor paqueteDanio con la nueva vida y el vector de empuje (knockback)
          const paqueteDanio = {
            type: "damage",
            attackerId: player.id,
            targetId: victima.id,
            hp: victima.hp,
            dmg: danio,
            isHeadshot: esCabeza,
            dx: Number(msg.dx) || 0,
            dy: Number(msg.dy) || 0,
            dz: Number(msg.dz) || 0
          }; // Cerramos el contenedor paqueteDanio

          // Avisamos a toda la sala el impacto (la víctima aplica el knockback y el atacante ve el hit)
          this.broadcast(paqueteDanio);

          // Abrimos condicional: si el Zombie se quedó sin vida, lo marcamos muerto y revisamos victoria
          if (victima.hp <= 0) {
            victima.alive = false;
            // Abrimos el contenedor paqueteMuerte
            const paqueteMuerte = {
              type: "player_kill",
              id: victima.id,
              killerId: player.id,
              isHeadshot: esCabeza
            }; // Cerramos el contenedor paqueteMuerte
            this.broadcast(paqueteMuerte);
            console.log(`[KILL] Humano #${player.id} eliminó al Zombie #${victima.id}${esCabeza ? " (HEADSHOT)" : ""}`);
            this.verificarFinDeRonda();
          } // Cerramos condicional de muerte de zombie
          return;
        } // Cerramos condicional 'shoot_hit'

        // 4. Garra de Zombie a Humano (infección cuerpo a cuerpo)
        // Abrimos condicional 'zombie_claw'
        if (msg.type === "zombie_claw") {
          // Validamos ronda activa y que el atacante sea un Zombie vivo
          if (this.roundState !== "PLAYING" || !player.isZombie || !player.alive) return;

          // Buscamos a la víctima y validamos que sea un Humano vivo
          const victima = this.buscarJugadorPorId(msg.targetId);
          if (!victima || !victima.alive || victima.isZombie) return;

          // Calculamos la distancia 3D real en el servidor para validar que esté a rango de garra
          const distancia = Math.hypot(
            player.x - victima.x,
            player.y - victima.y,
            player.z - victima.z
          );

          // Abrimos condicional: si está dentro del rango permitido, contagiamos al humano
          if (distancia <= CLAW_MAX_RANGE) {
            victima.isZombie = true;
            victima.hp = ZOMBIE_INFECTED_HP;

            // Abrimos el contenedor paqueteContagio
            const paqueteContagio = {
              type: "infect",
              id: victima.id,
              attackerId: player.id,
              hp: victima.hp,
              isFirstZombie: false,
              seconds: this.roundTimer
            }; // Cerramos el contenedor paqueteContagio

            // Notificamos la infección a toda la sala
            this.broadcast(paqueteContagio);
            console.log(`[INFECT] Zombie #${player.id} infectó al Humano #${victima.id} (dist: ${distancia.toFixed(2)}m)`);

            // Revisamos si era el último humano vivo para terminar la ronda al instante
            this.verificarFinDeRonda();
          } // Cerramos condicional de rango de garra
          return;
        } // Cerramos condicional 'zombie_claw'
      } catch (err) {
        console.error(`[ERROR] Paquete inválido del jugador ID ${player.id}:`, err.message, "| Crudo:", event.data);
      } // Cerramos bloque try/catch
    }); // Cerramos el listener 'message'

    // Abrimos el listener 'close' cuando se desconecta el jugador
    server.addEventListener("close", () => {
      this.players.delete(server);

      // Abrimos el contenedor paqueteLeave
      const paqueteLeave = {
        type: "leave",
        id: player.id
      }; // Cerramos el contenedor paqueteLeave
      this.broadcast(paqueteLeave);

      console.log(`[LEAVE] Jugador ID ${player.id} desconectado. Restantes: ${this.players.size}/${MAX_PLAYERS}`);

      // Abrimos condicional: apagamos el reloj si no queda nadie o verificamos victoria
      if (this.players.size === 0) {
        this.detenerRelojSala();
      } else if (this.roundState === "PLAYING") {
        this.verificarFinDeRonda();
      } // Cerramos condicional post-desconexión
    }); // Cerramos el listener 'close'

    return new Response(null, { status: 101, webSocket: client });
  } // Cerramos el método fetch

  // Abrimos el método broadcast para enviar un JSON a todos los clientes
  broadcast(data, excludeSocket = null) {
    const payload = JSON.stringify(data);
    // Abrimos bucle sobre cada socket activo
    for (const socket of this.players.keys()) {
      if (socket === excludeSocket) continue;
      // Abrimos bloque try para ignorar sockets caídos
      try {
        socket.send(payload);
      } catch (e) {
        // Se limpiará en el evento close
      } // Cerramos bloque try/catch
    } // Cerramos el bucle broadcast
  } // Cerramos el método broadcast
} // Cerramos la clase ZombieRoom

// =====================================================================
//  WORKER PRINCIPAL: ENRUTA AL DURABLE OBJECT DE LA SALA
// =====================================================================
// Abrimos el objeto exportado del Worker principal
export default {
  // Abrimos la función fetch principal del Worker
  async fetch(request, env) {
    const url = new URL(request.url);
    const roomName = url.searchParams.get("room") || "principal";
    const id = env.ZOMBIE_ROOM.idFromName(roomName);
    const room = env.ZOMBIE_ROOM.get(id);
    return room.fetch(request);
  } // Cerramos la función fetch principal del Worker
}; // Cerramos el objeto exportado del Worker principal
