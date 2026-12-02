var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// src/index.js
import { DurableObject } from "cloudflare:workers";
var MAX_PLAYERS = 32;
var MIN_PLAYERS_TO_START = 2;
var PREP_SECONDS = 10;
var ROUND_SECONDS = 120;
var HUMAN_HP = 100;
var FIRST_ZOMBIE_HP = 2e3;
var ZOMBIE_INFECTED_HP = 1e3;
var RIFLE_DAMAGE = 45;
var RIFLE_HEADSHOT_DAMAGE = 95;
var CLAW_MAX_RANGE = 3.5;
var COMBO_WINDOW_MS = 3500;
var DAMAGE_PER_AP = 200;
var AP_KILL_BONUS = 3;
var AP_INFECT_BONUS = 2;
var XP_PER_LEVEL_BASE = 10;
var ZombieRoom = class extends DurableObject {
  static {
    __name(this, "ZombieRoom");
  }
  // Abrimos el constructor de la sala
  constructor(ctx, env) {
    super(ctx, env);
    this.players = /* @__PURE__ */ new Map();
    this.nextId = 1;
    this.roundState = "WAITING";
    this.roundTimer = 0;
    this.loopId = null;
  }
  // Cerramos el constructor de la sala
  // Abrimos el método auxiliar que busca un jugador conectado por su ID numérico
  buscarJugadorPorId(idBuscado) {
    for (const p of this.players.values()) {
      if (p.id === idBuscado) {
        return p;
      }
    }
    return null;
  }
  // Cerramos el método buscarJugadorPorId
  // Abrimos el método que entrega Ammo Packs y XP a un jugador y verifica si subió de nivel
  otorgarRecompensa(socket, player, apGanados, motivo = "") {
    if (apGanados <= 0) {
      return;
    }
    player.ammoPacks += apGanados;
    player.xp += apGanados;
    let subioDeNivel = false;
    let xpNecesaria = player.level * XP_PER_LEVEL_BASE;
    while (player.xp >= xpNecesaria) {
      player.xp -= xpNecesaria;
      player.level++;
      subioDeNivel = true;
      xpNecesaria = player.level * XP_PER_LEVEL_BASE;
    }
    const paqueteStats = {
      type: "stats_update",
      level: player.level,
      xp: player.xp,
      xpNext: xpNecesaria,
      ammoPacks: player.ammoPacks,
      apGanados,
      motivo,
      levelUp: subioDeNivel
    };
    try {
      socket.send(JSON.stringify(paqueteStats));
    } catch (e) {
    }
    if (subioDeNivel) {
      const avisoNivel = {
        type: "level_up_global",
        id: player.id,
        level: player.level
      };
      this.broadcast(avisoNivel, socket);
      console.log(`[LVL] Jugador ID ${player.id} subi\xF3 al Nivel ${player.level}!`);
    }
  }
  // Cerramos el método otorgarRecompensa
  // Abrimos el método que cierra el combo activo de un jugador y convierte el daño en Ammo Packs
  cerrarComboJugador(socket, player) {
    if (player.comboDamage <= 0) {
      return;
    }
    let apGanados = Math.floor(player.comboDamage / DAMAGE_PER_AP);
    if (player.comboDamage >= 1e3) {
      apGanados += 2;
    }
    const danioFinal = player.comboDamage;
    const golpesFinal = player.comboHits;
    player.comboDamage = 0;
    player.comboHits = 0;
    player.comboEndTime = 0;
    const paqueteFinCombo = {
      type: "combo_end",
      damage: danioFinal,
      hits: golpesFinal,
      apGanados
    };
    try {
      socket.send(JSON.stringify(paqueteFinCombo));
    } catch (e) {
    }
    if (apGanados > 0) {
      this.otorgarRecompensa(socket, player, apGanados, `COMBO (${danioFinal} DMG)`);
    }
  }
  // Cerramos el método cerrarComboJugador
  // Abrimos el método que revisa cada segundo si algún jugador terminó su ventana de combo
  revisarCombosVencidos() {
    const ahora = Date.now();
    for (const [socket, player] of this.players.entries()) {
      if (player.comboDamage > 0 && ahora >= player.comboEndTime) {
        this.cerrarComboJugador(socket, player);
      }
    }
  }
  // Cerramos el método revisarCombosVencidos
  // Abrimos el método que enciende el reloj de rondas si estaba apagado
  // Abrimos el método iniciarRelojSala: reinicia de forma limpia el intervalo de 1 segundo de la sala
  iniciarRelojSala() {
    // Abrimos condicional: si ya existía un loopId previo, lo limpiamos para evitar duplicados o intervalos muertos
    if (this.loopId) {
      clearInterval(this.loopId);
      this.loopId = null;
    } // Cerramos condicional de limpieza previa de loopId

    this.loopId = setInterval(() => {
      this.tickRonda();
    }, 1e3);
  } // Cerramos el método iniciarRelojSala
  // Cerramos el método iniciarRelojSala
  // Abrimos el método que detiene el reloj cuando la sala queda vacía
  detenerRelojSala() {
    if (this.loopId) {
      clearInterval(this.loopId);
      this.loopId = null;
    }
    this.roundState = "WAITING";
    this.roundTimer = 0;
  }
  // Cerramos el método detenerRelojSala
  // Abrimos el método que avanza el estado de la ronda cada segundo
  tickRonda() {
    this.revisarCombosVencidos();
    if (this.players.size < MIN_PLAYERS_TO_START) {
      if (this.roundState !== "WAITING") {
        this.roundState = "WAITING";
        this.roundTimer = 0;
        for (const p of this.players.values()) {
          p.isZombie = false;
          p.alive = true;
          p.hp = HUMAN_HP;
        }
        this.broadcast({
          type: "round_state",
          state: "WAITING",
          seconds: 0
        });
      } // Cerramos condicional de cambio a WAITING
      return;
    } // Cerramos condicional de pocos jugadores

    // Abrimos condicional: si ya somos 2 o más y está en WAITING, disparamos el conteo regresivo de inmediato
    if (this.roundState === "WAITING") {
      this.iniciarCuentaRegresiva();
      return;
    } // Cerramos condicional de inicio desde WAITING
    if (this.roundState === "COUNTDOWN") {
      this.roundTimer--;
      if (this.roundTimer > 0) {
        const paqueteTiempo = {
          type: "round_state",
          state: "COUNTDOWN",
          seconds: this.roundTimer
        };
        this.broadcast(paqueteTiempo);
      } else {
        this.elegirPrimerZombie();
      }
      return;
    }
    if (this.roundState === "PLAYING") {
      this.roundTimer--;
      this.verificarFinDeRonda();
      if (this.roundState === "PLAYING") {
        if (this.roundTimer <= 0) {
          this.finalizarRonda("HUMANS", "\xA1LOS HUMANOS SOBREVIVIERON AL TIEMPO!");
        } else {
          const paqueteJuego = {
            type: "round_state",
            state: "PLAYING",
            seconds: this.roundTimer
          };
          this.broadcast(paqueteJuego);
        }
      }
      return;
    }
    if (this.roundState === "ROUND_END") {
      this.roundTimer--;
      if (this.roundTimer <= 0) {
        this.iniciarCuentaRegresiva();
      }
    }
  }
  // Cerramos el método tickRonda
  // Abrimos el método que revive a todos como Humanos e inicia los 10s de preparación
  iniciarCuentaRegresiva() {
    for (const p of this.players.values()) {
      p.isZombie = false;
      p.alive = true;
      p.hp = HUMAN_HP;
      p.crouch = false;   // ✅ adentro del bucle
    }
    this.roundState = "COUNTDOWN";
    this.roundTimer = PREP_SECONDS;
    const listaJugadores = Array.from(this.players.values());
    const paqueteReset = {
      type: "round_reset",
      state: "COUNTDOWN",
      seconds: this.roundTimer,
      players: listaJugadores
    };
    this.broadcast(paqueteReset);
    console.log(`[ZP] Nueva ronda en preparaci\xF3n (${PREP_SECONDS}s). Jugadores: ${this.players.size}`);
  }
  // Cerramos el método iniciarCuentaRegresiva
  // Abrimos el método que elige al azar al Primer Zombie de la ronda
  elegirPrimerZombie() {
    const lista = Array.from(this.players.values());
    if (lista.length === 0) {
      this.roundState = "WAITING";
      return;
    }
    const indiceAzar = Math.floor(Math.random() * lista.length);
    const primerZombie = lista[indiceAzar];
    primerZombie.isZombie = true;
    primerZombie.alive = true;
    primerZombie.hp = FIRST_ZOMBIE_HP;
    this.roundState = "PLAYING";
    this.roundTimer = ROUND_SECONDS;
    const paqueteInfeccion = {
      type: "infect",
      id: primerZombie.id,
      attackerId: null,
      hp: primerZombie.hp,
      isFirstZombie: true,
      seconds: this.roundTimer
    };
    this.broadcast(paqueteInfeccion);
    console.log(`[ZP] \xA1Primer Zombie elegido! Jugador ID ${primerZombie.id} (${FIRST_ZOMBIE_HP} HP)`);
  }
  // Cerramos el método elegirPrimerZombie
  // Abrimos el método que verifica si algún bando ya ganó contando solo jugadores vivos
  verificarFinDeRonda() {
    let humanosVivos = 0;
    let zombiesVivos = 0;
    for (const p of this.players.values()) {
      if (!p.alive) continue;
      if (p.isZombie) {
        zombiesVivos++;
      } else {
        humanosVivos++;
      }
    }
    if (humanosVivos === 0 && zombiesVivos > 0) {
      this.finalizarRonda("ZOMBIES", "\xA1LOS ZOMBIES INFECTARON A TODOS!");
    } else if (zombiesVivos === 0 && humanosVivos > 0) {
      this.finalizarRonda("HUMANS", "\xA1LOS HUMANOS ELIMINARON LA PLAGA!");
    } else if (humanosVivos === 0 && zombiesVivos === 0) {
      this.finalizarRonda("HUMANS", "RONDA EMPATADA");
    }
  }
  // Cerramos el método verificarFinDeRonda
  // Abrimos el método que cierra la ronda y abre una pausa de 5s
  finalizarRonda(ganador, motivo) {
    this.roundState = "ROUND_END";
    this.roundTimer = 5;
    const paqueteFin = {
      type: "round_end",
      winner: ganador,
      reason: motivo,
      nextRoundIn: this.roundTimer
    };
    this.broadcast(paqueteFin);
    console.log(`[ZP] Fin de ronda. Ganador: ${ganador} (${motivo})`);
  }
  // Cerramos el método finalizarRonda
  // Abrimos el método fetch que recibe cada conexión WebSocket nueva
  async fetch(request) {
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("Se esperaba una conexi\xF3n WebSocket", { status: 426 });
    }
    if (this.players.size >= MAX_PLAYERS) {
      return new Response("Sala llena (32/32)", { status: 503 });
    }
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    server.accept();
    const player = {
      id: this.nextId++,
      x: 0,
      y: 2,
      z: 24,
      yaw: 0,
      pitch: 0,
      crouch: false, // Estado agachado sincronizado
      isZombie: false,
      alive: true,
      hp: HUMAN_HP,
      level: 1,
      xp: 0,
      ammoPacks: 0,
      comboDamage: 0,
      comboHits: 0,
      comboEndTime: 0
    }; // Cerramos el contenedor objeto player
    this.players.set(server, player);
    this.iniciarRelojSala();
    const snapshot = Array.from(this.players.values());
    const paqueteWelcome = {
      type: "welcome",
      id: player.id,
      players: snapshot,
      roundState: this.roundState,
      seconds: this.roundTimer,
      // Abrimos contenedor objeto stats iniciales
      stats: {
        level: player.level,
        xp: player.xp,
        xpNext: player.level * XP_PER_LEVEL_BASE,
        ammoPacks: player.ammoPacks
      }
      // Cerramos contenedor objeto stats iniciales
    };
    server.send(JSON.stringify(paqueteWelcome));
    const paqueteJoin = {
      type: "join",
      player
    };
    this.broadcast(paqueteJoin, server);
    console.log(`[JOIN] Jugador ID ${player.id} conectado. Total en sala: ${this.players.size}/${MAX_PLAYERS}`);
    server.addEventListener("message", (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === "ping") {
          const respuestaPong = {
            type: "pong",
            t: msg.t
          };
          server.send(JSON.stringify(respuestaPong));
          return;
        }
        // Abrimos condicional: actualización de posición, mirada y agachado del jugador vivo
        if (msg.type === "move" && player.alive) {
          player.x = msg.x;
          player.y = msg.y;
          player.z = msg.z;
          player.yaw = msg.yaw;
          player.pitch = msg.pitch;
          player.crouch = Boolean(msg.crouch);

          // Abrimos el contenedor objeto paqueteMove para reenviar al resto de la sala
          const paqueteMove = {
            type: "move",
            id: player.id,
            x: player.x,
            y: player.y,
            z: player.z,
            yaw: player.yaw,
            pitch: player.pitch,
            crouch: player.crouch // Compatibilidad hacia atrás: si no llega, queda false
          }; // Cerramos el contenedor objeto paqueteMove

          this.broadcast(paqueteMove, server);
          return;
        } // Cerramos condicional 'move'
        if (msg.type === "shoot_hit") {
          if (this.roundState !== "PLAYING" || player.isZombie || !player.alive) return;
          const victima = this.buscarJugadorPorId(msg.targetId);
          if (!victima || !victima.alive || !victima.isZombie) return;
          const esCabeza = !!msg.isHeadshot;
          const danio = esCabeza ? RIFLE_HEADSHOT_DAMAGE : RIFLE_DAMAGE;
          victima.hp = Math.max(0, victima.hp - danio);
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
          };
          this.broadcast(paqueteDanio);
          player.comboDamage += danio;
          player.comboHits++;
          player.comboEndTime = Date.now() + COMBO_WINDOW_MS;
          const paqueteCombo = {
            type: "combo_update",
            damage: player.comboDamage,
            hits: player.comboHits,
            apEstimados: Math.floor(player.comboDamage / DAMAGE_PER_AP)
          };
          server.send(JSON.stringify(paqueteCombo));
          if (victima.hp <= 0) {
            victima.alive = false;
            const paqueteMuerte = {
              type: "player_kill",
              id: victima.id,
              killerId: player.id,
              isHeadshot: esCabeza
            };
            this.broadcast(paqueteMuerte);
            this.cerrarComboJugador(server, player);
            this.otorgarRecompensa(server, player, AP_KILL_BONUS, "ZOMBIE ELIMINADO");
            console.log(`[KILL] Humano #${player.id} elimin\xF3 al Zombie #${victima.id}${esCabeza ? " (HEADSHOT)" : ""}`);
            this.verificarFinDeRonda();
          }
          return;
        }
        // Abrimos condicional: cuando un Zombie vivo lanza un zarpazo, lo reenviamos al resto para la animación y sonido
        if (msg.type === "zombie_swing") {
          // Abrimos condicional: validamos que sea Zombie y esté vivo
          if (player.isZombie && player.alive) {
            // Abrimos el contenedor objeto paqueteSwing con el ID del atacante
            const paqueteSwing = {
              type: "zombie_swing",
              id: player.id
            }; // Cerramos el contenedor objeto paqueteSwing

            // Reenviamos a todos menos al propio Zombie que atacó
            this.broadcast(paqueteSwing, server);
          } // Cerramos condicional de validación de Zombie vivo
          return;
        } // Cerramos condicional 'zombie_swing'
        if (msg.type === "zombie_claw") {
          if (this.roundState !== "PLAYING" || !player.isZombie || !player.alive) return;
          const victima = this.buscarJugadorPorId(msg.targetId);
          if (!victima || !victima.alive || victima.isZombie) return;
          const distancia = Math.hypot(
            player.x - victima.x,
            player.y - victima.y,
            player.z - victima.z
          );
          if (distancia <= CLAW_MAX_RANGE) {
            victima.isZombie = true;
            victima.hp = ZOMBIE_INFECTED_HP;
            const paqueteContagio = {
              type: "infect",
              id: victima.id,
              attackerId: player.id,
              hp: victima.hp,
              isFirstZombie: false,
              seconds: this.roundTimer
            };
            this.broadcast(paqueteContagio);
            this.otorgarRecompensa(server, player, AP_INFECT_BONUS, "HUMANO INFECTADO");
            console.log(`[INFECT] Zombie #${player.id} infect\xF3 al Humano #${victima.id} (dist: ${distancia.toFixed(2)}m)`);
            this.verificarFinDeRonda();
          }
          return;
        }
      } catch (err) {
        console.error(`[ERROR] Paquete inv\xE1lido del jugador ID ${player.id}:`, err.message, "| Crudo:", event.data);
      }
    });
    server.addEventListener("close", () => {
      this.players.delete(server);
      const paqueteLeave = {
        type: "leave",
        id: player.id
      };
      this.broadcast(paqueteLeave);
      console.log(`[LEAVE] Jugador ID ${player.id} desconectado. Restantes: ${this.players.size}/${MAX_PLAYERS}`);
      if (this.players.size === 0) {
        this.detenerRelojSala();
      } else if (this.roundState === "PLAYING") {
        this.verificarFinDeRonda();
      }
    });
    return new Response(null, { status: 101, webSocket: client });
  }
  // Cerramos el método fetch
  // Abrimos el método broadcast para enviar un JSON a todos los clientes
  broadcast(data, excludeSocket = null) {
    const payload = JSON.stringify(data);
    for (const socket of this.players.keys()) {
      if (socket === excludeSocket) continue;
      try {
        socket.send(payload);
      } catch (e) {
      }
    }
  }
  // Cerramos el método broadcast
};
var index_default = {
  // Abrimos la función fetch principal del Worker
  async fetch(request, env) {
    const url = new URL(request.url);
    const roomName = url.searchParams.get("room") || "principal";
    const id = env.ZOMBIE_ROOM.idFromName(roomName);
    const room = env.ZOMBIE_ROOM.get(id);
    return room.fetch(request);
  }
  // Cerramos la función fetch principal del Worker
};
export {
  ZombieRoom,
  index_default as default
};
//# sourceMappingURL=index.js.map
