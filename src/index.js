// src/index.js — Servidor multijugador Zombie Plague (Cloudflare Workers + Durable Objects)
import { DurableObject } from "cloudflare:workers";
import {
  CONFIG_SALA,
  ROLES,
  CONFIG_MODOS,
  SLOTS_ARMAS_VALIDOS,
  CATALOGO_ARMAS_SERVIDOR,
  CLASES_HUMANOS_SERVIDOR,
  CLASES_ZOMBIES_SERVIDOR,
  CLASE_HUMANO_DEFAULT_ID,
  CLASE_ZOMBIE_DEFAULT_ID,
  esRolZombie,
  esRolHumano,
  obtenerConfigModo,
  obtenerArmaServidor,
  obtenerClaseHumana,
  obtenerClaseZombie,
  crearLoadoutInicial,
  obtenerArmaActivaDeLoadout,
  obtenerArmaDeRol,
  rolPuedeUsarArma,
  calcularStatsJugador
} from "./config.js";
import { REGISTRO_MODOS, obtenerModuloModo, elegirModoParaRonda } from "./modes/index.js";
import { GestorBotsZP, AJUSTES_BOTS } from "./bots/cerebro-bots.js";
import { GestorGranadas } from "./granadas.js";
import { multiplicadorEmpujeArma } from "../public/compartido/reglas.js";

const DOS_PI = Math.PI * 2;
const clamp16 = (v) => (v < -32768 ? -32768 : (v > 32767 ? 32767 : v));

// Abrimos la clase DurableObject ZombieRoom que gestiona una sala completa de Zombie Plague
export class ZombieRoom extends DurableObject {
  // Abrimos el constructor de la sala
  constructor(ctx, env) {
    super(ctx, env);
    // Mapa de conexiones activas: WebSocket -> objeto player (incluye bots)
    this.players = new Map();
    // Índice O(1) por ID numérico: id -> player (sincronizado con this.players)
    this.playersById = new Map();
    // Conjunto de sockets humanos reales (evita iterar bots falsos en cada broadcast)
    this.socketsReales = new Set();
    // Cola de disparos visuales (weapon_fire) agrupados por tick de 50 ms
    this.colaDisparos = [];
    // Buffers reutilizables para snapshots binarios 20 Hz (cero alocaciones por tick)
    this._listaMovimientos = [];
    this._snapBuf = new ArrayBuffer(7 + CONFIG_SALA.maxPlayers * 13);
    this._snapView = new DataView(this._snapBuf);
    this._snapU8 = new Uint8Array(this._snapBuf);
    this.nextId = 1;
    this.roundState = "WAITING";
    this.roundMode = CONFIG_MODOS.infection.id;
    this.forcedNextMode = null;
    this.roundTimer = 0;
    this.roundNumber = 0;
    this.roundScore = { humans: 0, zombies: 0 };
    this.loopId = null;
    this.snapshotLoopId = null;
    // Bots del servidor (aparecen cuando entra el primer jugador real y se van cuando se va el último)
    this.bots = new GestorBotsZP(this);
    // Granadas: vuelo, explosiones y quemaduras (usa la colisión del mapa que cargan los bots)
    this.granadas = new GestorGranadas(this);
  } // Cerramos el constructor de la sala

  // Abrimos el método auxiliar que envía un paquete JSON a un socket individual sin propagar excepciones si se cerró
  enviarASocket(socket, data) {
    if (!socket || socket.esBot || typeof socket.send !== "function") return false;
    try {
      socket.send(JSON.stringify(data));
      return true;
    } catch (e) {
      return false;
    }
  } // Cerramos el método enviarASocket

  // Abrimos el método auxiliar idempotente que limpia un jugador desconectado (o con error de handshake)
  limpiarConexionJugador(socket, player, emitirLeave = true) {
    if (!this.players.has(socket)) return;
    this.players.delete(socket);
    this.playersById.delete(player.id);
    this.socketsReales.delete(socket);
    if (this.granadas && typeof this.granadas.limpiarJugador === "function") {
      this.granadas.limpiarJugador(player);
    }

    if (emitirLeave) {
      // Abrimos el contenedor objeto paqueteLeave
      const paqueteLeave = {
        type: "leave",
        id: player.id
      }; // Cerramos el contenedor objeto paqueteLeave

      this.broadcast(paqueteLeave);
      console.log(`[LEAVE] Jugador ID ${player.id} desconectado. Restantes: ${this.players.size}/${CONFIG_SALA.maxPlayers}`);
    } // Cerramos condicional de emisión de leave

    // Abrimos condicional: si no queda ninguna persona sacamos a los bots, limpiamos granadas y detenemos el reloj
    if (this.contarJugadoresReales() === 0) {
      this.granadas.limpiar();
      this.bots.quitarTodos();
      this.detenerRelojSala();
    } else if (emitirLeave && this.roundState === "PLAYING") {
      this.verificarFinDeRonda({ porDesconexion: true });
    } // Cerramos condicional de limpieza post-desconexión
  } // Cerramos el método limpiarConexionJugador

  // Abrimos el método que cuenta solo a las personas conectadas (sin bots) en O(1)
  contarJugadoresReales() {
    return this.socketsReales.size;
  } // Cerramos el método contarJugadoresReales

  // Abrimos el método que encola un disparo visual para enviarlo agrupado en el tick de 50 ms
  encolarDisparo(id, weapon) {
    if (this.socketsReales.size === 0) return;
    this.colaDisparos.push([id, weapon]);
  } // Cerramos el método encolarDisparo

  // Abrimos el método que decide con qué rol entra alguien según el estado de la ronda
  rolInicialSegunRonda() {
    const modoActivo = obtenerConfigModo(this.roundMode);
    if (this.roundState === "PLAYING") return modoActivo.lateJoinRole || ROLES.SPECTATOR;
    if (this.roundState === "ROUND_END") return ROLES.SPECTATOR;
    return ROLES.HUMAN;
  } // Cerramos el método rolInicialSegunRonda

  // Abrimos el método auxiliar que busca un jugador conectado por su ID numérico en O(1)
  buscarJugadorPorId(idBuscado) {
    return this.playersById.get(idBuscado) || null;
  } // Cerramos el método buscarJugadorPorId

  // Abrimos el método auxiliar que arma el snapshot público de un jugador
  serializarJugador(player) {
    // Abrimos el contenedor objeto datosPublicos
    const datosPublicos = {
      id: player.id,
      x: player.x,
      y: player.y,
      z: player.z,
      yaw: player.yaw,
      pitch: player.pitch,
      crouch: player.crouch,
      role: player.role,
      isZombie: esRolZombie(player.role),
      alive: player.alive,
      hp: player.hp,
      maxHp: player.stats ? player.stats.maxHp : player.hp,
      armorHits: player.armorHits || 0,
      respawnAt: player.respawnAt || 0,
      stats: player.stats,
      weapon: player.weapon,
      humanClass: player.humanClass,
      humanModel: player.humanModel,
      zombieClass: player.zombieClass,
      zombieModel: player.zombieModel,
      flashlight: Boolean(player.flashlight),
      bazookaActiva: Boolean(player.bazookaActiva),
      level: player.level,
      name: player.name || null,
      bot: Boolean(player.bot)
    }; // Cerramos el contenedor objeto datosPublicos
    return datosPublicos;
  } // Cerramos el método serializarJugador

  // Abrimos el método auxiliar que asigna un rol al jugador, aplica clases pendientes y recalcula stats
  aplicarRolJugador(player, nuevoRol, opciones = {}) {
    // Marcamos si es el primer zombie de la ronda (los bots no lo dejan AFK: sin él la ronda no arranca)
    player.esPrimerZombie = Boolean(opciones.isFirstZombie) && esRolZombie(nuevoRol);
    // Al cambiar de rol (infectado, revivido, nueva ronda) no arrastra ataques, heridas ni efectos de antes
    player.ultimoHeridoEn = 0;
    player.ultimoAtaqueEn = 0;
    player.bazookaActiva = false;
    if (this.granadas && typeof this.granadas.limpiarJugador === "function") {
      this.granadas.limpiarJugador(player);
    }
    // Abrimos condicional: aplicamos la clase pendiente al cambiar de rol, revivir o iniciar ronda
    if (esRolHumano(nuevoRol) && player.nextHumanClass) {
      const clasePendienteH = obtenerClaseHumana(player.nextHumanClass);
      player.humanClass = clasePendienteH.id;
      player.humanModel = clasePendienteH.modelId;
      player.nextHumanClass = null;
    } else if (esRolZombie(nuevoRol) && player.nextZombieClass) {
      const clasePendienteZ = obtenerClaseZombie(player.nextZombieClass);
      player.zombieClass = clasePendienteZ.id;
      player.zombieModel = clasePendienteZ.modelId;
      player.nextZombieClass = null;
    } // Cerramos condicional de aplicación de clases pendientes

    player.role = nuevoRol;
    player.alive = nuevoRol !== ROLES.SPECTATOR;
    player.crouch = false;
    player.respawnAt = 0;
    player.bazookaListoEn = 0;
    player.bazookaActiva = false;
    // Los Humanos arrancan con la linterna prendida (igual que el cliente); el resto la tiene apagada
    player.flashlight = esRolHumano(nuevoRol);
    // Al cambiar de rol se apaga cualquier fuego y se derrite el hielo; los Humanos reciben sus granadas y el resto
    // se queda sin
    player.quemadura = null;
    // Abrimos condicional: si estaba congelado, avisamos a todos que ya no
    if (player.congelado) {
      player.congelado = null;
      this.broadcast({ type: "unfreeze", id: player.id }); // paquete de fin del congelamiento
    } // Cerramos condicional de hielo
    if (esRolHumano(nuevoRol)) {
      this.granadas.recargarAlSerHumano(player);
    } else if (player.granadas) {
      this.granadas.vaciar(player);
    } // Cerramos condicional de granadas por rol

    const statsCalculadas = calcularStatsJugador(player, opciones);
    player.stats = statsCalculadas;
    player.hp = nuevoRol === ROLES.SPECTATOR ? 0 : statsCalculadas.maxHp;
    player.armorHits = statsCalculadas.maxArmorHits;

    // Abrimos condicional: actualizamos modelo y arma activa según el bando del nuevo rol
    if (esRolHumano(nuevoRol)) {
      const claseH = obtenerClaseHumana(player.humanClass);
      player.humanClass = claseH.id;
      player.humanModel = claseH.modelId;
      if (!player.loadout) {
        player.loadout = crearLoadoutInicial();
      } // Cerramos condicional de inicialización de loadout
      // El rol con arma propia (el Survivor y su M249) la recibe en mano; lo que eligió en el menú queda guardado para la próxima ronda
      const armaPropia = obtenerArmaDeRol(nuevoRol);
      player.weapon = armaPropia ? armaPropia.id : obtenerArmaActivaDeLoadout(player.loadout);
    } else if (esRolZombie(nuevoRol)) {
      const claseZ = obtenerClaseZombie(player.zombieClass);
      player.zombieClass = claseZ.id;
      player.zombieModel = claseZ.modelId;
    } // Cerramos condicional de ajuste de modelo y arma por bando

    // Si es un bot, limpiamos estado residual del rol anterior (puesto, objetivo, memoria, camino, granada)
    if (this.bots && typeof this.bots.alCambiarRol === "function") {
      this.bots.alCambiarRol(player);
    } // Cerramos condicional de notificación de cambio de rol a bots
  } // Cerramos el método aplicarRolJugador

  // Abrimos el método auxiliar que revive a un jugador como Humano respetando su clase y su loadout elegido
  restaurarJugadorComoHumano(player) {
    this.aplicarRolJugador(player, ROLES.HUMAN);
  } // Cerramos el método restaurarJugadorComoHumano

  // Abrimos el método que entrega Ammo Packs y XP a un jugador y verifica si subió de nivel
  otorgarRecompensa(socket, player, apGanados, motivo = "") {
    // Abrimos condicional: ignoramos recompensas nulas o negativas
    if (apGanados <= 0) {
      return;
    } // Cerramos condicional de validación de apGanados

    player.ammoPacks += apGanados;
    player.xp += apGanados;
    let subioDeNivel = false;
    let xpNecesaria = player.level * CONFIG_SALA.xpPerLevelBase;

    // Abrimos bucle while: subimos tantos niveles como alcance la XP acumulada
    while (player.xp >= xpNecesaria) {
      player.xp -= xpNecesaria;
      player.level++;
      subioDeNivel = true;
      xpNecesaria = player.level * CONFIG_SALA.xpPerLevelBase;
    } // Cerramos bucle while de subida de nivel

    // Enviamos stats solo a jugadores reales (evita alocar y serializar JSON para sockets falsos de bots)
    if (socket && !socket.esBot) {
      // Abrimos el contenedor objeto paqueteStats para actualizar el HUD del jugador
      const paqueteStats = {
        type: "stats_update",
        level: player.level,
        xp: player.xp,
        xpNext: xpNecesaria,
        ammoPacks: player.ammoPacks,
        apGanados,
        motivo,
        levelUp: subioDeNivel
      }; // Cerramos el contenedor objeto paqueteStats
      this.enviarASocket(socket, paqueteStats);
    }

    // Abrimos condicional: si subió de nivel, avisamos al resto de la sala
    if (subioDeNivel) {
      // Abrimos el contenedor objeto avisoNivel
      const avisoNivel = {
        type: "level_up_global",
        id: player.id,
        level: player.level
      }; // Cerramos el contenedor objeto avisoNivel
      this.broadcast(avisoNivel, socket);
      console.log(`[LVL] Jugador ID ${player.id} subió al Nivel ${player.level}!`);
    } // Cerramos condicional de aviso global de nivel
  } // Cerramos el método otorgarRecompensa

  // Abrimos el método que cierra el combo activo de un jugador y convierte el daño en Ammo Packs
  cerrarComboJugador(socket, player) {
    // Abrimos condicional: si no acumuló daño en el combo, salimos
    if (player.comboDamage <= 0) {
      return;
    } // Cerramos condicional de combo vacío

    // El premio sale de comboPremio: es el mismo daño, salvo en las armas que solo cobran la vida que el zombie tenía (la SSG 08)
    let apGanados = Math.floor(player.comboPremio / CONFIG_SALA.damagePerAp);
    // Abrimos condicional: bonus extra al superar los 1000 puntos de daño en un solo combo
    if (player.comboPremio >= 1000) {
      apGanados += 2;
    } // Cerramos condicional de bonus de combo alto

    const danioFinal = player.comboDamage;
    const golpesFinal = player.comboHits;
    player.comboDamage = 0;
    player.comboPremio = 0;
    player.comboHits = 0;
    player.comboEndTime = 0;

    // Notificamos cierre de combo solo a jugadores reales (sin JSON.stringify para bots)
    if (socket && !socket.esBot) {
      // Abrimos el contenedor objeto paqueteFinCombo
      const paqueteFinCombo = {
        type: "combo_end",
        damage: danioFinal,
        hits: golpesFinal,
        apGanados
      }; // Cerramos el contenedor objeto paqueteFinCombo
      this.enviarASocket(socket, paqueteFinCombo);
    }

    // Abrimos condicional: entregamos los Ammo Packs si alcanzó al menos 1 AP
    if (apGanados > 0) {
      this.otorgarRecompensa(socket, player, apGanados, `COMBO (${danioFinal} DMG)`);
    } // Cerramos condicional de entrega de recompensa de combo
  } // Cerramos el método cerrarComboJugador

  // Abrimos el método que revisa cada segundo si algún jugador terminó su ventana de combo
  revisarCombosVencidos() {
    const ahora = Date.now();
    // Abrimos bucle sobre todas las parejas [socket, player]
    for (const [socket, player] of this.players.entries()) {
      // Abrimos condicional: si tenía daño acumulado y venció el tiempo límite, cerramos el combo
      if (player.comboDamage > 0 && ahora >= player.comboEndTime) {
        this.cerrarComboJugador(socket, player);
      } // Cerramos condicional de combo vencido
    } // Cerramos bucle de revisión de combos
  } // Cerramos el método revisarCombosVencidos

  // Abrimos el método que procesa los respawns pendientes de Zombies cuando vence su contador de 5s
  procesarRespawnsPendientes() {
    // Abrimos condicional: solo revivimos zombies durante PLAYING
    if (this.roundState !== "PLAYING") {
      return;
    } // Cerramos condicional de estado PLAYING

    const modoCfg = obtenerConfigModo(this.roundMode);
    if (!modoCfg.respawnZombies) {
      return;
    } // Cerramos condicional de modo sin respawn

    const ahora = Date.now();
    // Abrimos bucle sobre todos los jugadores buscando zombies muertos con respawnAt vencido
    for (const p of this.players.values()) {
      // Abrimos condicional: si está muerto, tiene respawn programado y ya se cumplió el tiempo
      if (!p.alive && p.respawnAt > 0 && ahora >= p.respawnAt) {
        this.aplicarRolJugador(p, ROLES.ZOMBIE, { isFirstZombie: false });
        // Reubicamos en un spawn libre del mapa (bots y jugadores reales, para no quedar en la posición de muerte)
        if (p.bot) {
          this.bots.reubicarSiEsBot(p);
        } else if (this.bots && typeof this.bots.ubicarJugadorEnSpawn === "function") {
          this.bots.ubicarJugadorEnSpawn(p);
        }

        // Abrimos el contenedor objeto paqueteRespawn enviado a toda la sala (incluye posición del spawn)
        const paqueteRespawn = {
          type: "player_respawn",
          id: p.id,
          role: p.role,
          isZombie: true,
          hp: p.hp,
          stats: p.stats,
          zombieClass: p.zombieClass,
          zombieModel: p.zombieModel,
          x: p.x,
          y: p.y,
          z: p.z,
          yaw: p.yaw,
          pitch: p.pitch,
          crouch: Boolean(p.crouch)
        }; // Cerramos el contenedor objeto paqueteRespawn

        this.broadcast(paqueteRespawn);
        console.log(`[RESPAWN] Zombie ID ${p.id} reapareció (${p.hp} HP)`);
      } // Cerramos condicional de cumplimiento de respawnAt
    } // Cerramos bucle de revisión de respawns
  } // Cerramos el método procesarRespawnsPendientes

  // Abrimos el método que cura a los zombies que regeneran y avisa a todos la vida nueva (se llama cada 1 s)
  aplicarRegeneracion() {
    // Abrimos el contenedor array con los jugadores cuya vida cambió en este segundo
    const curados = []; // Cerramos el contenedor array curados
    // Abrimos bucle sobre los jugadores de la sala
    for (const p of this.players.values()) {
      if (!p.alive || !esRolZombie(p.role) || !p.stats) continue;
      const porSegundo = p.stats.regenPerSec || 0;
      const maximo = p.stats.maxHp || p.hp;
      // Abrimos condicional: solo si regenera y le falta vida
      if (porSegundo > 0 && p.hp < maximo) {
        p.hp = Math.min(maximo, Math.round(p.hp + porSegundo));
        // Abrimos el contenedor objeto con la vida nueva de este jugador
        curados.push({ id: p.id, hp: p.hp }); // Cerramos el contenedor objeto del curado
      } // Cerramos condicional de regeneración
    } // Cerramos bucle de jugadores
    // Abrimos condicional: un solo paquete con todos los que se curaron
    if (curados.length) {
      // Abrimos el contenedor objeto paqueteRegeneracion
      const paqueteRegeneracion = {
        type: "hp_regen",
        players: curados
      }; // Cerramos el contenedor objeto paqueteRegeneracion
      this.broadcast(paqueteRegeneracion);
    } // Cerramos condicional de envío
  } // Cerramos el método aplicarRegeneracion

  // Abrimos el método que aplica la clase zombie elegida (personas por el menú y bots al subir de nivel).
  // Si está jugando como zombie vivo, queda guardada para cuando reviva o la próxima ronda
  elegirClaseZombieJugador(player, claseZ, socket) {
    // Abrimos condicional: cambio diferido vs inmediato
    if (this.roundState === "PLAYING" && player.alive && esRolZombie(player.role)) {
      player.nextZombieClass = claseZ.id;
      // Abrimos contenedor objeto paquetePendienteZ
      const paquetePendienteZ = {
        type: "class_pending",
        team: "zombie",
        classId: claseZ.id,
        className: claseZ.nombre
      }; // Cerramos contenedor objeto paquetePendienteZ
      this.enviarASocket(socket, paquetePendienteZ);
    } else {
      player.zombieClass = claseZ.id;
      player.zombieModel = claseZ.modelId;
      player.nextZombieClass = null;

      // Abrimos el contenedor objeto confirmacionClaseZ
      const confirmacionClaseZ = {
        type: "class_selected",
        id: player.id,
        team: "zombie",
        classId: claseZ.id,
        modelId: claseZ.modelId
      }; // Cerramos el contenedor objeto confirmacionClaseZ
      this.broadcast(confirmacionClaseZ);
    } // Cerramos condicional de cambio diferido vs inmediato
  } // Cerramos el método elegirClaseZombieJugador

 // Abrimos el método que inicia el intervalo de 1 segundo de la sala y el bucle de snapshots a 20 Hz
  iniciarRelojSala() {
    // Abrimos condicional: creamos el reloj de ronda solo si no estaba corriendo (evita reiniciar el segundo al entrar alguien)
    if (!this.loopId) {
      // Abrimos el temporizador setInterval que ejecuta tickRonda cada 1 segundo con protección try/catch
      this.loopId = setInterval(() => {
        // Abrimos bloque try para que cualquier error quede registrado en `wrangler tail`
        try {
          this.tickRonda();
        } catch (e) {
          console.error("[TICK ERROR]", (e && e.stack) || e);
        } // Cerramos bloque try/catch del tick de ronda
      }, 1000); // Cerramos el temporizador setInterval de la sala
    } // Cerramos condicional de creación de loopId

    // Aseguramos que el bucle de snapshots de movimiento a 20 Hz también esté activo
    this.iniciarTickSnapshots();
  } // Cerramos el método iniciarRelojSala

  // Abrimos el método que inicia el temporizador de snapshots cada 50 ms (20 Hz)
  iniciarTickSnapshots() {
    // Abrimos condicional: evitamos duplicar el temporizador si ya está activo
    if (this.snapshotLoopId) {
      return;
    } // Cerramos condicional de verificación de snapshotLoopId

    // Abrimos el temporizador setInterval de 50 ms que agrupa todos los movimientos en un único paquete
    this.snapshotLoopId = setInterval(() => {
      // Abrimos bloque try para proteger el bucle de snapshots ante cualquier error inesperado
      try {
        this.emitirSnapshotMovimientos();
      } catch (e) {
        console.error("[SNAPSHOT ERROR]", (e && e.stack) || e);
      } // Cerramos bloque try/catch de emitirSnapshotMovimientos
    }, 50); // Cerramos el temporizador setInterval de snapshots
  } // Cerramos el método iniciarTickSnapshots

  // Abrimos el método que junta en un solo paquete a todos los jugadores que se movieron en este tick
  emitirSnapshotMovimientos() {
    // Abrimos condicional: si no quedó ninguna persona, detenemos el temporizador para permitir hibernación
    if (this.contarJugadoresReales() === 0) {
      this.detenerTickSnapshots();
      return;
    } // Cerramos condicional de sala vacía

    const ahoraMs = Date.now();
    const ahoraSeg = ahoraMs / 1000;
    // Los bots piensan y se mueven al mismo ritmo que los snapshots (20 veces por segundo)
    this.bots.actualizar(0.05, ahoraSeg);
    // Granadas en vuelo y zombies prendidos fuego
    this.granadas.actualizar(0.05, ahoraSeg);

    // Si hubo disparos visuales en este tick, los mandamos agrupados en 1 solo paquete
    if (this.colaDisparos.length > 0) {
      const paqueteDisparos = { type: "fire_batch", list: this.colaDisparos };
      this.colaDisparos = [];
      this.broadcast(paqueteDisparos);
    } // Cerramos condicional de lote de disparos

    // Reutilizamos el array de movimientos del tick (sin crear arrays ni iteradores de entradas)
    const listaMovimientos = this._listaMovimientos;
    listaMovimientos.length = 0;
    let socketUnicoMovido = null;

    // Abrimos bucle sobre los jugadores de la sala
    for (const jugador of this.players.values()) {
      // Abrimos condicional: descartamos a quienes no tienen movimiento pendiente
      if (!jugador.dirtyMove) {
        continue;
      } // Cerramos condicional de jugador sin cambios

      // Limpiamos la bandera para no reenviarlo en el próximo tick si queda quieto
      jugador.dirtyMove = false;

      // Abrimos condicional: solo incluimos jugadores vivos y fuera del modo espectador
      if (!jugador.alive || jugador.role === ROLES.SPECTATOR) {
        continue;
      } // Cerramos condicional de estado vivo del jugador

      listaMovimientos.push(jugador);

      // Guardamos el socket por si fue el único jugador que se movió en este tick (evita eco innecesario)
      socketUnicoMovido = jugador._socket || null;
    } // Cerramos bucle de recolección de movimientos

    // Abrimos condicional: si nadie se movió o hay solo 1 jugador en la sala, no emitimos nada
    const cantidad = listaMovimientos.length;
    if (cantidad === 0 || this.players.size < 2) {
      return;
    } // Cerramos condicional de snapshot vacío o sala individual

    // Empaquetamos el snapshot en binario reutilizando el buffer prealocado (opcode 1 + uint32 ts + uint16 count + 13B/jugador)
    const bytes = 7 + cantidad * 13;
    if (bytes > this._snapBuf.byteLength) {
      this._snapBuf = new ArrayBuffer(bytes);
      this._snapView = new DataView(this._snapBuf);
      this._snapU8 = new Uint8Array(this._snapBuf);
    }
    const view = this._snapView;
    view.setUint8(0, 1);
    view.setUint32(1, ahoraMs >>> 0, true);
    view.setUint16(5, cantidad, true);
    for (let i = 0; i < cantidad; i++) {
      const j = listaMovimientos[i];
      const off = 7 + i * 13;
      const yawCrudo = Number(j.yaw);
      const yawNorm = Number.isFinite(yawCrudo)
        ? (((yawCrudo + Math.PI) % DOS_PI + DOS_PI) % DOS_PI - Math.PI)
        : 0;
      const pitchCrudo = Number(j.pitch);
      const pitchNorm = Number.isFinite(pitchCrudo) ? pitchCrudo : 0;
      view.setUint16(off, j.id & 0xffff, true);
      view.setInt16(off + 2, clamp16(Math.round((Number(j.x) || 0) * 50)), true);
      view.setInt16(off + 4, clamp16(Math.round((Number(j.y) || 0) * 50)), true);
      view.setInt16(off + 6, clamp16(Math.round((Number(j.z) || 0) * 50)), true);
      view.setInt16(off + 8, clamp16(Math.round(yawNorm * 1000)), true);
      view.setInt16(off + 10, clamp16(Math.round(pitchNorm * 1000)), true);
      view.setUint8(off + 12, (j.crouch ? 1 : 0) | (j.inAir ? 2 : 0));
    }

    // Si solo se movió 1 jugador lo excluimos del broadcast; si se movieron 2 o más enviamos 1 paquete a cada uno
    const excluirSocket = cantidad === 1 ? socketUnicoMovido : null;
    this.broadcastBinario(this._snapU8.subarray(0, bytes), excluirSocket);
  } // Cerramos el método emitirSnapshotMovimientos

  // Abrimos el método que detiene el temporizador de snapshots
  detenerTickSnapshots() {
    // Abrimos condicional: limpiamos snapshotLoopId si estaba activo
    if (this.snapshotLoopId) {
      clearInterval(this.snapshotLoopId);
      this.snapshotLoopId = null;
    } // Cerramos condicional de detención de snapshotLoopId
  } // Cerramos el método detenerTickSnapshots

  // Abrimos el método que detiene ambos relojes cuando la sala queda vacía
  detenerRelojSala() {
    // Abrimos condicional: si el intervalo de ronda estaba corriendo, lo detenemos
    if (this.loopId) {
      clearInterval(this.loopId);
      this.loopId = null;
    } // Cerramos condicional de detención de loopId

    this.detenerTickSnapshots();
    this.colaDisparos.length = 0;
    this.forcedNextMode = null;
    this.roundMode = CONFIG_MODOS.infection.id;
    this.roundState = "WAITING";
    this.roundTimer = 0;
    if (this.players.size === 0) {
      this.nextId = 1;
      this.roundNumber = 0;
      this.roundScore.humans = 0;
      this.roundScore.zombies = 0;
    }
  } // Cerramos el método detenerRelojSala

  // Abrimos el método que avanza el estado de la ronda cada segundo
  tickRonda() {
    this.revisarCombosVencidos();
    // Cada segundo de ronda los zombies que regeneran recuperan vida (Enfermera y mejora de regeneración)
    if (this.roundState === "PLAYING") this.aplicarRegeneracion();

    // Abrimos condicional: si hay menos jugadores que el mínimo, volvemos a WAITING conservando nivel/XP/AP
    if (this.players.size < CONFIG_SALA.minPlayersToStart) {
      // Abrimos condicional: solo notificamos si la sala no estaba ya esperando
      if (this.roundState !== "WAITING") {
        const estabaJugando = this.roundState === "PLAYING" || this.roundState === "COUNTDOWN";
        this.roundState = "WAITING";
        this.roundMode = CONFIG_MODOS.infection.id;
        this.roundTimer = 0;
        this.granadas.limpiar();
        // Abrimos bucle para restaurar a todos los presentes como Humanos vivos
        for (const p of this.players.values()) {
          this.restaurarJugadorComoHumano(p);
        } // Cerramos bucle de restauración en WAITING

        // Abrimos el contenedor objeto paqueteEspera
        const paqueteEspera = {
          type: "round_state",
          state: "WAITING",
          mode: this.roundMode,
          seconds: 0,
          reason: estabaJugando ? "RONDA CANCELADA: FALTAN JUGADORES" : ""
        }; // Cerramos el contenedor objeto paqueteEspera
        this.broadcast(paqueteEspera);
        console.log("[ZP] Sala volvió a WAITING por falta de jugadores.");
      } // Cerramos condicional de transición a WAITING
      return;
    } // Cerramos condicional de cupo insuficiente

    // Abrimos condicional: si ya somos 2 o más y está en WAITING, disparamos el conteo regresivo
    if (this.roundState === "WAITING") {
      this.iniciarCuentaRegresiva();
      return;
    } // Cerramos condicional de arranque desde WAITING

    // Abrimos condicional: fase de cuenta regresiva previa a la infección/modo
    if (this.roundState === "COUNTDOWN") {
      this.roundTimer--;
      // Abrimos condicional: enviamos los segundos restantes o lanzamos el modo de ronda al llegar a 0
      if (this.roundTimer > 0) {
        // Abrimos el contenedor objeto paqueteTiempo
        const paqueteTiempo = {
          type: "round_state",
          state: "COUNTDOWN",
          mode: this.roundMode,
          seconds: this.roundTimer
        }; // Cerramos el contenedor objeto paqueteTiempo
        this.broadcast(paqueteTiempo);
      } else {
        this.iniciarRondaActiva();
      } // Cerramos condicional de fin de countdown
      return;
    } // Cerramos condicional de fase COUNTDOWN

    // Abrimos condicional: fase de partida activa
    if (this.roundState === "PLAYING") {
      this.roundTimer--;
      this.procesarRespawnsPendientes();
      this.verificarFinDeRonda();
      // Abrimos condicional: si la ronda sigue activa tras verificar bajas y respawns, evaluamos el reloj
      if (this.roundState === "PLAYING") {
        // Abrimos condicional: si se agotó el tiempo ganan los Humanos (salvo que el modo decida otra cosa); si no, transmitimos el reloj
        if (this.roundTimer <= 0) {
          const cierre = obtenerModuloModo(this.roundMode).alAcabarseElTiempo?.(this);
          if (cierre) this.finalizarRonda(cierre.ganador, cierre.motivo);
          else this.finalizarRonda("HUMANS", obtenerConfigModo(this.roundMode).winTimeText || "¡LOS HUMANOS SOBREVIVIERON AL TIEMPO!");
        } else {
          // Abrimos el contenedor objeto paqueteJuego
          const paqueteJuego = {
            type: "round_state",
            state: "PLAYING",
            mode: this.roundMode,
            seconds: this.roundTimer
          }; // Cerramos el contenedor objeto paqueteJuego
          this.broadcast(paqueteJuego);
        } // Cerramos condicional de verificación de tiempo restante
      } // Cerramos condicional de ronda aún en PLAYING
      return;
    } // Cerramos condicional de fase PLAYING

    // Abrimos condicional: pausa entre rondas antes de iniciar la siguiente
    if (this.roundState === "ROUND_END") {
      this.roundTimer--;
      // Abrimos condicional: al terminar la pausa arrancamos nueva cuenta regresiva
      if (this.roundTimer <= 0) {
        this.iniciarCuentaRegresiva();
      } // Cerramos condicional de fin de pausa ROUND_END
    } // Cerramos condicional de fase ROUND_END
  } // Cerramos el método tickRonda

  // Abrimos el método que revive a todos como Humanos e inicia los 10s de preparación
  iniciarCuentaRegresiva() {
    this.roundState = "COUNTDOWN";
    this.roundMode = CONFIG_MODOS.infection.id;
    this.roundTimer = CONFIG_SALA.prepSeconds;
    // Entre rondas no queda ninguna granada en vuelo ni nadie prendido fuego
    this.granadas.limpiar();
    // Abrimos bucle sobre todos los jugadores para restaurar su rol humano, stats y loadout elegido
    for (const p of this.players.values()) {
      this.restaurarJugadorComoHumano(p);
    } // Cerramos bucle de reinicio de jugadores
    // Los bots vuelven a un spawn al empezar cada ronda (ya con roundMode actualizado)
    this.bots.reubicarTodos();

    const listaJugadores = Array.from(this.players.values()).map((p) => this.serializarJugador(p));

    // Abrimos el contenedor objeto paqueteReset enviado a toda la sala
    const paqueteReset = {
      type: "round_reset",
      state: "COUNTDOWN",
      mode: this.roundMode,
      seconds: this.roundTimer,
      players: listaJugadores
    }; // Cerramos el contenedor objeto paqueteReset

    this.broadcast(paqueteReset);
    console.log(`[ZP] Nueva ronda en preparación (${CONFIG_SALA.prepSeconds}s). Jugadores: ${this.players.size}`);
  } // Cerramos el método iniciarCuentaRegresiva

  // Abrimos el método que sortea el modo activo (Infección, Nemesis, etc.), emite round_mode y reparte roles
  iniciarRondaActiva() {
    const listaActivos = Array.from(this.players.values()).filter((p) => p.role !== ROLES.SPECTATOR);
    // Abrimos condicional: si no quedaron jugadores activos, volvemos a WAITING y avisamos a los clientes
    if (listaActivos.length < CONFIG_SALA.minPlayersToStart) {
      this.roundState = "WAITING";
      this.roundTimer = 0;
      this.broadcast({ type: "round_state", state: "WAITING", mode: this.roundMode, seconds: 0 });
      return;
    } // Cerramos condicional de jugadores insuficientes

    const modoElegido = elegirModoParaRonda(listaActivos.length, this.forcedNextMode);
    // Consumimos cualquier modo forzado para que la siguiente ronda vuelva al sorteo normal
    this.forcedNextMode = null;

    this.roundMode = modoElegido.id;
    this.roundState = "PLAYING";
    this.roundNumber++;
    this.roundTimer = CONFIG_SALA.roundSeconds;

    const modoCfg = obtenerConfigModo(this.roundMode);

    // Abrimos el contenedor objeto paqueteModo para anunciar el modo y ajustar la atmósfera en el cliente
    const paqueteModo = {
      type: "round_mode",
      mode: this.roundMode,
      modeName: modoCfg.nombre,
      seconds: this.roundTimer
    }; // Cerramos el contenedor objeto paqueteModo

    this.broadcast(paqueteModo);
    modoElegido.iniciar(this, listaActivos);
  } // Cerramos el método iniciarRondaActiva

  // Abrimos el método que verifica si algún bando ya ganó (contemplando desconexiones, modos y respawns)
  verificarFinDeRonda(opciones = {}) {
    if (this.roundState !== "PLAYING") {
      return;
    } // Cerramos condicional de validación de estado PLAYING

    let humanosVivos = 0;
    let zombiesVivos = 0;
    let zombiesEsperandoRespawn = 0;
    const candidatosHumanos = [];
    const candidatosZombies = [];

    // Abrimos bucle sobre todos los jugadores para contar vivos por bando y respawns pendientes
    for (const p of this.players.values()) {
      // Abrimos condicional: si está muerto pero esperando respawn de zombie, lo contabilizamos
      if (!p.alive) {
        if (p.respawnAt > 0) {
          zombiesEsperandoRespawn++;
        } // Cerramos condicional de respawn pendiente
        continue;
      } // Cerramos condicional de jugador muerto

      // Abrimos condicional de conteo por bando
      if (esRolZombie(p.role)) {
        zombiesVivos++;
        candidatosZombies.push(p);
      } else if (esRolHumano(p.role)) {
        humanosVivos++;
        candidatosHumanos.push(p);
      } // Cerramos condicional de conteo por bando
    } // Cerramos bucle de conteo de vivos

    const modoCfg = obtenerConfigModo(this.roundMode);
    const moduloModo = obtenerModuloModo(this.roundMode);

    // Caso 1: quedaron 0 humanos y 0 zombies vivos (sin nadie esperando respawn) -> empate real sin ganador
    if (humanosVivos === 0 && zombiesVivos === 0 && zombiesEsperandoRespawn === 0) {
      this.finalizarRonda("NONE", "RONDA EMPATADA");
      return;
    } // Cerramos condicional de empate real

    // Caso 2: no quedan humanos vivos
    if (humanosVivos === 0 && (zombiesVivos > 0 || zombiesEsperandoRespawn > 0)) {
      // Si fue por desconexión del último humano, no regalamos victoria al bando zombie/nemesis (en la ronda Survivor, otro
      // toma su lugar si alcanza la gente)
      if (opciones.porDesconexion) {
        if (typeof moduloModo.alDesconectarUltimoHumano === "function" && moduloModo.alDesconectarUltimoHumano(this, candidatosZombies)) {
          return;
        }
        this.finalizarRonda("NONE", "RONDA CANCELADA: SE FUE EL ÚLTIMO HUMANO");
      } else {
        this.finalizarRonda("ZOMBIES", modoCfg.winZombiesText || "¡LOS ZOMBIES GANARON LA RONDA!");
      } // Cerramos condicional de causa de 0 humanos
      return;
    } // Cerramos condicional de 0 humanos vivos

    // Caso 3: no quedan zombies/nemesis vivos ni nadie esperando respawn
    if (zombiesVivos === 0 && zombiesEsperandoRespawn === 0 && humanosVivos > 0) {
      // Si se desconectó el único zombie/nemesis vivo, el modo decide si elige un reemplazo; si no se puede, se cancela
      if (opciones.porDesconexion) {
        if (moduloModo.alDesconectarUltimoZombie(this, candidatosHumanos)) {
          return;
        }
        this.finalizarRonda("NONE", "RONDA CANCELADA: SE FUE EL ÚLTIMO ZOMBIE");
        return;
      } // Cerramos condicional de desconexión del último zombie

      this.finalizarRonda("HUMANS", modoCfg.winHumansText || "¡LOS HUMANOS GANARON LA RONDA!");
    } // Cerramos condicional de 0 zombies vivos
  } // Cerramos el método verificarFinDeRonda

  // Abrimos el método que cierra la ronda y abre una pausa de 5s antes de la siguiente
  finalizarRonda(ganador, motivo) {
    this.roundState = "ROUND_END";
    this.roundTimer = CONFIG_SALA.roundEndPauseSeconds;
    if (ganador === "HUMANS") this.roundScore.humans++;
    else if (ganador === "ZOMBIES") this.roundScore.zombies++;

    // Limpiamos respawns pendientes para que nadie reviva durante la pausa de fin de ronda
    for (const p of this.players.values()) {
      p.respawnAt = 0;
    } // Cerramos bucle de limpieza de respawnAt

    // Abrimos el contenedor objeto paqueteFin
    const paqueteFin = {
      type: "round_end",
      winner: ganador,
      reason: motivo,
      mode: this.roundMode,
      nextRoundIn: this.roundTimer
    }; // Cerramos el contenedor objeto paqueteFin

    this.broadcast(paqueteFin);
    // Los bots ajustan su nivel para que las rondas queden parejas
    this.bots.alTerminarRonda(ganador);
    console.log(`[ZP] Fin de ronda (${this.roundMode}). Ganador: ${ganador} (${motivo})`);
  } // Cerramos el método finalizarRonda

  // Abrimos el método auxiliar que genera un ID único dentro del rango Uint16 (1..65535) del snapshot binario
  generarIdJugador() {
    for (let i = 0; i < 65535; i++) {
      const candidato = this.nextId;
      this.nextId = (this.nextId % 65535) + 1;
      if (!this.buscarJugadorPorId(candidato)) return candidato;
    }
    return this.nextId++;
  } // Cerramos el método generarIdJugador

  // Abrimos el método que arma un jugador nuevo (persona o bot) con su rol, clase y equipamiento inicial
  crearJugadorBase(rolInicial) {
    const claseHumanaInicial = obtenerClaseHumana(CLASE_HUMANO_DEFAULT_ID);
    const claseZombieInicial = obtenerClaseZombie(CLASE_ZOMBIE_DEFAULT_ID);
    const loadoutInicial = crearLoadoutInicial();

    // Abrimos el contenedor objeto player con su estado completo
    const player = {
      id: this.generarIdJugador(),
      x: 0,
      y: 2,
      z: 24,
      yaw: 0,
      pitch: 0,
      crouch: false,
      flashlight: false,
      dirtyMove: false,
      role: rolInicial,
      alive: rolInicial !== ROLES.SPECTATOR,
      hp: claseHumanaInicial.hp,
      armorHits: 0,
      respawnAt: 0,
      stats: null,
      upgrades: {},
      loadout: loadoutInicial,
      weapon: obtenerArmaActivaDeLoadout(loadoutInicial),
      humanClass: claseHumanaInicial.id,
      humanModel: claseHumanaInicial.modelId,
      zombieClass: claseZombieInicial.id,
      zombieModel: claseZombieInicial.modelId,
      nextHumanClass: null,
      nextZombieClass: null,
      level: 1,
      xp: 0,
      ammoPacks: 0,
      kills: 0,
      deaths: 0,
      infections: 0,
      pingMs: 0,
      comboDamage: 0,
      comboPremio: 0,
      comboHits: 0,
      comboEndTime: 0
    }; // Cerramos el contenedor objeto player

    // Calculamos sus stats iniciales según el rol asignado
    this.aplicarRolJugador(player, rolInicial, { isFirstZombie: false });
    return player;
  } // Cerramos el método crearJugadorBase

  // Abrimos el método que valida una bala de un Humano contra un Zombie/Nemesis (personas y bots)
  procesarImpactoBala(socket, player, msg) {
    // Validamos la víctima antes de consumir la cadencia del tirador (igual que antes de los perdigones)
    // Las escopetas mandan sus perdigones en "shoot_pellets"; un "shoot_hit" suelto vale un solo perdigón
    const victima = this.buscarJugadorPorId(msg.targetId);
    if (!victima || !victima.alive || !esRolZombie(victima.role)) return;
    const armaAtacante = this.validarDisparoHumano(player);
    if (!armaAtacante) return;
    const esCabeza = !!msg.isHeadshot;
    this.aplicarImpactoBala(socket, player, victima, armaAtacante, {
      cuerpo: esCabeza ? 0 : 1,
      cabeza: esCabeza ? 1 : 0,
      dx: msg.dx,
      dy: msg.dy,
      dz: msg.dz
    }); // Cerramos llamada a aplicarImpactoBala
  } // Cerramos el método procesarImpactoBala

  // Abrimos el método que valida un tiro de escopeta: todos los perdigones de un disparo llegan en un solo paquete
  // msg.impactos = [{ targetId, cuerpo, cabeza, dx, dy, dz }] (cuerpo/cabeza = cuántos perdigones pegaron ahí)
  procesarImpactoPerdigones(socket, player, msg) {
    if (!Array.isArray(msg.impactos) || msg.impactos.length === 0) return;
    const armaAtacante = this.validarDisparoHumano(player);
    if (!armaAtacante) return;
    // Tope de perdigones por disparo según el catálogo (un arma sin "perdigones" cuenta como bala única)
    let restantes = Math.max(1, Math.floor(Number(armaAtacante.perdigones) || 1));
    const yaGolpeados = new Set();
    // Abrimos bucle sobre cada víctima del disparo (como mucho tantas víctimas como perdigones)
    for (const impacto of msg.impactos.slice(0, restantes)) {
      if (restantes <= 0 || !impacto || yaGolpeados.has(impacto.targetId)) continue;
      const victima = this.buscarJugadorPorId(impacto.targetId);
      if (!victima || !victima.alive || !esRolZombie(victima.role)) continue;
      yaGolpeados.add(impacto.targetId);
      // Recortamos los conteos a enteros válidos sin pasarnos de los perdigones que quedan
      const cabeza = Math.min(restantes, Math.max(0, Math.floor(Number(impacto.cabeza) || 0)));
      const cuerpo = Math.min(restantes - cabeza, Math.max(0, Math.floor(Number(impacto.cuerpo) || 0)));
      if (cabeza + cuerpo <= 0) continue;
      restantes -= cabeza + cuerpo;
      this.aplicarImpactoBala(socket, player, victima, armaAtacante, { cuerpo, cabeza, dx: impacto.dx, dy: impacto.dy, dz: impacto.dz });
    } // Cerramos bucle de víctimas
  } // Cerramos el método procesarImpactoPerdigones

  // Abrimos el método que valida que un Humano puede disparar ahora (ronda, rol, arma, cadencia y recarga).
  // Devuelve el arma usada o null si el disparo se rechaza
  validarDisparoHumano(player) {
    if (this.roundState !== "PLAYING" || !esRolHumano(player.role) || !player.alive) return null;
    // Rechazamos granadas y armas sin daño
    const armaAtacante = obtenerArmaServidor(player.weapon);
    if (!armaAtacante || armaAtacante.tipo === "granada" || !(armaAtacante.damage > 0)) return null;

    // Validamos cadencia mínima y que no esté recargando (para evitar ráfagas alteradas)
    const ahoraSeg = Date.now() / 1000;
    if (!player.bot) {
      // Con carga de a un cartucho el disparo corta la recarga (como en CS 1.6); en las demás armas hay que esperar a que termine
      if (armaAtacante.recargaPorCartucho > 0) player.recargandoHasta = 0;
      else if (player.recargandoHasta && ahoraSeg < player.recargandoHasta - 0.15) return null;
      // Abrimos condicional: en un arma muy rápida (cadenciaExacta) la red junta de a dos o tres impactos y el mínimo entre uno y
      // otro los descartaba. Ahí se controla el promedio: hasta 0.15 s de adelanto (o dos balas, si el arma es más lenta: la M4),
      // y a la larga nunca más que su cadencia
      if (armaAtacante.cadenciaExacta) {
        const turno = player.proximoHitBalaEn || 0;
        if (ahoraSeg < turno - Math.max(0.15, armaAtacante.fireRate * 2)) return null;
        player.proximoHitBalaEn = Math.max(ahoraSeg, turno) + armaAtacante.fireRate * 0.95;
      } else {
        const cadenciaMin = (armaAtacante.fireRate || 0.08) * 0.65;
        if (player.ultimoHitBalaEn && (ahoraSeg - player.ultimoHitBalaEn) < cadenciaMin) return null;
      } // Cerramos condicional de arma muy rápida
      player.ultimoHitBalaEn = ahoraSeg;
    } // Cerramos validación de cadencia y recarga
    return armaAtacante;
  } // Cerramos el método validarDisparoHumano

  // Abrimos el método que aplica a una víctima los perdigones/balas que le pegaron (empuje de bot + daño)
  // golpe = { cuerpo, cabeza, dx, dy, dz }
  aplicarImpactoBala(socket, player, victima, armaAtacante, golpe) {
    // Normalizamos la dirección del impacto (evita empujones infinitos o NaN en la víctima)
    let dx = Number(golpe.dx) || 0;
    let dy = Number(golpe.dy) || 0;
    let dz = Number(golpe.dz) || 0;
    const largoDir = Math.hypot(dx, dy, dz);
    if (Number.isFinite(largoDir) && largoDir > 1e-4) {
      dx /= largoDir; dy /= largoDir; dz /= largoDir;
    } else {
      dx = 0; dy = 0; dz = 0;
    } // Cerramos normalización de dirección de impacto

    const esCabeza = golpe.cabeza > 0;
    const multDanio = (player.stats && player.stats.damageMult) ? player.stats.damageMult : 1.0;
    const danioBase = golpe.cuerpo * armaAtacante.damage + golpe.cabeza * armaAtacante.headshotDamage;
    const danio = Math.round(danioBase * multDanio);
    const perdigonesQuePegaron = golpe.cuerpo + golpe.cabeza;

    // Si la víctima es un bot, la bala lo empuja hacia atrás como a un zombie de verdad
    // Abrimos el contenedor objeto con lo que define la fuerza del empuje (arma, distancia y si fue a la cabeza).
    // Escopeta: "empujePorDisparo" es el empuje del disparo entero (en balas de AK) y baja con la raíz de los perdigones que pegaron
    const datosEmpuje = {
      danioArma: AJUSTES_BOTS.empujeDanioReferencia * multiplicadorEmpujeArma(armaAtacante, perdigonesQuePegaron, AJUSTES_BOTS.empujeDanioReferencia),
      distanciaMundo: Math.hypot(player.x - victima.x, player.y - victima.y, player.z - victima.z),
      cabeza: esCabeza
    }; // Cerramos el contenedor objeto datosEmpuje
    this.bots.empujar(victima, dx, dz, datosEmpuje);
    this.bots.alSerHerido(victima, player);

    // Abrimos llamada al camino común de daño (combo, Ammo Packs, muerte y fin de ronda)
    this.aplicarDanioAZombie(socket, player, victima, danio, {
      arma: armaAtacante.id,
      perdigones: perdigonesQuePegaron,
      cabeza: esCabeza,
      premioPorVidaReal: armaAtacante.premioPorVidaReal,
      dx,
      dy,
      dz
    }); // Cerramos llamada a aplicarDanioAZombie
  } // Cerramos el método aplicarImpactoBala

  // Abrimos el método que dice cuántos Ammo Packs da matar a alguien: el triple por un Nemesis y, en Armageddon, también por un Survivor
  // (los dos bandos tienen que cobrar lo mismo)
  premioPorBaja(victima) {
    const valeTriple = victima.role === ROLES.NEMESIS || (victima.role === ROLES.SURVIVOR && this.roundMode === CONFIG_MODOS.armageddon.id);
    return CONFIG_SALA.apKillBonus * (valeTriple ? 3 : 1);
  } // Cerramos el método premioPorBaja

  // Abrimos el método común de daño a un Zombie/Nemesis (balas y fuego).
  // "socket"/"atacante" pueden ser null (por ejemplo, el que tiró la granada se fue): el daño se aplica igual pero
  // nadie suma combo ni Ammo Packs. Opciones: arma, cabeza, dx/dy/dz (dirección del impacto), fuego, atacanteId,
  // premioPorVidaReal (para los Ammo Packs cuenta solo la vida que le quedaba)
  aplicarDanioAZombie(socket, atacante, victima, danio, opciones = {}) {
    if (!victima.alive || !esRolZombie(victima.role)) return;
    const danioPremio = opciones.premioPorVidaReal ? Math.min(danio, victima.hp) : danio;
    victima.hp = Math.max(0, victima.hp - danio);
    const atacanteId = atacante ? atacante.id : (opciones.atacanteId ?? null);

    // Abrimos el contenedor objeto paqueteDanio
    const paqueteDanio = {
      type: "damage",
      attackerId: atacanteId,
      targetId: victima.id,
      weapon: opciones.arma || null,
      hp: victima.hp,
      dmg: danio,
      isHeadshot: Boolean(opciones.cabeza),
      pellets: opciones.perdigones > 1 ? opciones.perdigones : undefined, // perdigones que pegaron (el cliente escala el empuje)
      fire: Boolean(opciones.fuego),
      dx: opciones.dx || 0,
      dy: opciones.dy || 0,
      dz: opciones.dz || 0
    }; // Cerramos el contenedor objeto paqueteDanio
    this.broadcast(paqueteDanio);

    // Abrimos condicional: combo del atacante (si sigue en la sala)
    if (atacante && socket) {
      atacante.comboDamage += danio;
      atacante.comboPremio += danioPremio;
      atacante.comboHits++;
      atacante.comboEndTime = Date.now() + CONFIG_SALA.comboWindowMs;

      // Enviamos paqueteCombo solo a atacantes humanos reales (los bots igual acumulan daño y cobran AP al cerrar combo)
      if (!socket.esBot) {
        const apBase = Math.floor(atacante.comboPremio / CONFIG_SALA.damagePerAp);
        const paqueteCombo = {
          type: "combo_update",
          damage: atacante.comboDamage,
          hits: atacante.comboHits,
          apEstimados: apBase + (atacante.comboPremio >= 1000 ? 2 : 0)
        }; // Cerramos el contenedor objeto paqueteCombo
        this.enviarASocket(socket, paqueteCombo);
      }
    } // Cerramos condicional de combo

    // Abrimos condicional: si la vida del objetivo llegó a 0, procesamos la eliminación y posible respawn
    if (victima.hp <= 0) {
      victima.alive = false;
      victima.quemadura = null;
      victima.deaths = (victima.deaths || 0) + 1;
      if (atacante) atacante.kills = (atacante.kills || 0) + 1;

      const modoCfg = obtenerConfigModo(this.roundMode);
      const puedeRevivir = modoCfg.respawnZombies
        && victima.role === ROLES.ZOMBIE
        && this.roundTimer > CONFIG_SALA.respawnCutoffSeconds;

      const demoraSeg = puedeRevivir ? (modoCfg.respawnDelaySeconds || 5) : 0;
      victima.respawnAt = puedeRevivir ? (Date.now() + demoraSeg * 1000) : 0;

      // Abrimos el contenedor objeto paqueteMuerte con indicador de si reaparece
      const paqueteMuerte = {
        type: "player_kill",
        id: victima.id,
        killerId: atacanteId,
        weapon: opciones.arma || null,
        isHeadshot: Boolean(opciones.cabeza),
        willRespawn: puedeRevivir,
        respawnIn: demoraSeg
      }; // Cerramos el contenedor objeto paqueteMuerte

      this.broadcast(paqueteMuerte);
      // Abrimos condicional: premio para el atacante (si sigue en la sala)
      if (atacante && socket) {
        this.cerrarComboJugador(socket, atacante);
        const motivoBaja = victima.role === ROLES.NEMESIS ? "NEMESIS ELIMINADO" : (opciones.fuego ? "ZOMBIE CALCINADO" : "ZOMBIE ELIMINADO");
        this.otorgarRecompensa(socket, atacante, this.premioPorBaja(victima), motivoBaja);
      } // Cerramos condicional de premio
      console.log(`[KILL] #${atacanteId} eliminó a #${victima.id} (${victima.role})${opciones.fuego ? " con fuego" : ""}${puedeRevivir ? ` (respawn en ${demoraSeg}s)` : ""}`);
      this.verificarFinDeRonda();
    } // Cerramos condicional de muerte de objetivo
  } // Cerramos el método aplicarDanioAZombie

  // Abrimos el método que valida el zarpazo de un Zombie/Nemesis: chaleco, infección o daño (personas y bots)
  // Devuelve true si el zarpazo impactó (chaleco, infección o daño), false si fue rechazado
  procesarGarra(socket, player, msg) {
    if (this.roundState !== "PLAYING" || !esRolZombie(player.role) || !player.alive) return false;
    // Congelado por una granada de hielo: no puede atacar
    if (this.granadas.estaCongelado(player)) return false;
    // Enfriamiento mínimo entre zarpazos (0.55 s en cliente; tolerancia de 0.40 s en red)
    const ahoraSeg = Date.now() / 1000;
    if (!player.bot && player.ultimoClawEn && (ahoraSeg - player.ultimoClawEn) < 0.40) return false;
    const victima = this.buscarJugadorPorId(msg.targetId);
    if (!victima || !victima.alive || !esRolHumano(victima.role)) return false;

    const alcanceGarra = (player.stats && player.stats.clawRange) ? player.stats.clawRange : 3.5;
    const distancia = Math.hypot(
      player.x - victima.x,
      player.y - victima.y,
      player.z - victima.z
    );
    // Un campo de fuerza entre los dos: la garra pega contra la cúpula
    if (distancia <= alcanceGarra && this.granadas.campoTapaGarra(player, victima)) return false;

    // Abrimos condicional: validamos la distancia contra el alcance de garra calculado en stats
    if (distancia <= alcanceGarra) {
      // Validamos línea de visión en el BSP (ojos o pecho) para evitar zarpazos a través de paredes o techos
      const nav = this.bots && typeof this.bots.navegacion === "function" ? this.bots.navegacion() : null;
      if (nav) {
        const ojosA = nav.desdeMundo(player.x, player.y, player.z);
        const ojosV = nav.desdeMundo(victima.x, victima.y, victima.z);
        const pechoA = [ojosA[0], ojosA[1], ojosA[2] - (player.crouch ? 12 : 20)];
        const pechoV = [ojosV[0], ojosV[1], ojosV[2] - (victima.crouch ? 12 : 20)];
        if (!nav.seVen(ojosA, ojosV) && !nav.seVen(pechoA, pechoV)) return false;
      } // Cerramos condicional de línea de visión del zarpazo

      player.ultimoClawEn = ahoraSeg;
      const ignoraChaleco = Boolean(player.stats && player.stats.ignoreArmor);

      // Abrimos condicional: si la víctima tiene cargas de chaleco y el atacante no lo ignora, absorbe 1 golpe
      if (!ignoraChaleco && victima.armorHits > 0) {
        victima.armorHits--;
        // Abrimos el contenedor objeto paqueteChaleco para avisar que se absorbió el zarpazo
        const paqueteChaleco = {
          type: "armor_hit",
          id: victima.id,
          attackerId: player.id,
          armorHits: victima.armorHits
        }; // Cerramos el contenedor objeto paqueteChaleco
        this.broadcast(paqueteChaleco);
        return true;
      } // Cerramos condicional de absorción por chaleco

      const modoCfg = obtenerConfigModo(this.roundMode);
      const puedeInfectar = Boolean(modoCfg.allowInfection)
        && Boolean(player.stats && player.stats.canInfect)
        && victima.role === ROLES.HUMAN;

      // Abrimos condicional: si puede infectar, contagiamos; si no (ej. Nemesis), aplicamos daño letal
      if (puedeInfectar) {
        // Si la víctima (humana real o bot) estaba dentro de un bunker, avisamos a los bots que ese bunker cayó
        if (this.bots && typeof this.bots.registrarBunkerCaido === "function") {
          this.bots.registrarBunkerCaido(victima);
        } // Cerramos condicional de aviso de bunker caído
        this.aplicarRolJugador(victima, ROLES.ZOMBIE, { isFirstZombie: false });
        player.kills = (player.kills || 0) + 1;
        player.infections = (player.infections || 0) + 1;
        victima.deaths = (victima.deaths || 0) + 1;

        // Abrimos el contenedor objeto paqueteContagio
        const paqueteContagio = {
          type: "infect",
          id: victima.id,
          attackerId: player.id,
          role: victima.role,
          isZombie: true,
          hp: victima.hp,
          stats: victima.stats,
          zombieClass: victima.zombieClass,
          zombieModel: victima.zombieModel,
          isFirstZombie: false,
          seconds: this.roundTimer
        }; // Cerramos el contenedor objeto paqueteContagio

        this.broadcast(paqueteContagio);
        this.otorgarRecompensa(socket, player, CONFIG_SALA.apInfectBonus, "HUMANO INFECTADO");
        console.log(`[INFECT] #${player.id} infectó a #${victima.id} (dist: ${distancia.toFixed(2)}m)`);
        this.verificarFinDeRonda();
      } else {
        const danioGarra = (player.stats && player.stats.clawDamage) ? player.stats.clawDamage : 100;
        victima.hp = Math.max(0, victima.hp - danioGarra);

        // Abrimos condicional: si el golpe lo mató, emitimos player_kill; si sobrevivió, damage
        if (victima.hp <= 0) {
          victima.alive = false;
          victima.respawnAt = 0;
          victima.deaths = (victima.deaths || 0) + 1;
          player.kills = (player.kills || 0) + 1;
          // Abrimos el contenedor objeto paqueteBajaGarra
          const paqueteBajaGarra = {
            type: "player_kill",
            id: victima.id,
            killerId: player.id,
            weapon: "claw",
            isHeadshot: false,
            willRespawn: false,
            respawnIn: 0
          }; // Cerramos el contenedor objeto paqueteBajaGarra
          this.broadcast(paqueteBajaGarra);
          this.otorgarRecompensa(socket, player, this.premioPorBaja(victima), victima.role === ROLES.SURVIVOR ? "SURVIVOR ELIMINADO" : "HUMANO ELIMINADO");
          this.verificarFinDeRonda();
        } else {
          // Abrimos el contenedor objeto paqueteDanioGarra
          const paqueteDanioGarra = {
            type: "damage",
            attackerId: player.id,
            targetId: victima.id,
            weapon: "claw",
            hp: victima.hp,
            dmg: danioGarra,
            isHeadshot: false,
            dx: 0,
            dy: 0,
            dz: 0
          }; // Cerramos el contenedor objeto paqueteDanioGarra
          this.broadcast(paqueteDanioGarra);
        } // Cerramos condicional de muerte vs daño por garra
      } // Cerramos condicional de infección vs daño directo
      return true;
    } // Cerramos condicional de alcance válido de garra
    return false;
  } // Cerramos el método procesarGarra

  // Abrimos el método fetch que recibe y gestiona cada conexión WebSocket nueva
  async fetch(request) {
    // Abrimos condicional: rechazamos peticiones HTTP que no sean Upgrade a WebSocket (sin distinguir mayúsculas)
    if ((request.headers.get("Upgrade") || "").toLowerCase() !== "websocket") {
      return new Response("Se esperaba una conexión WebSocket", { status: 426 });
    } // Cerramos condicional de verificación WebSocket

    // Si la sala llegó al tope con bots, liberamos 1 bot para que entre una persona real (hasta 32 personas)
    if (this.players.size >= CONFIG_SALA.maxPlayers && this.contarJugadoresReales() < CONFIG_SALA.maxPlayers) {
      if (this.bots && typeof this.bots.quitarUnBot === "function") {
        this.bots.quitarUnBot();
      }
    } // Cerramos liberación de cupo de bot

    // Abrimos condicional: rechazamos nuevas conexiones si la sala alcanzó el tope de 32 jugadores
    if (this.players.size >= CONFIG_SALA.maxPlayers) {
      return new Response(`Sala llena (${CONFIG_SALA.maxPlayers}/${CONFIG_SALA.maxPlayers})`, { status: 503 });
    } // Cerramos condicional de cupo máximo

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    server.accept();

    const rolInicial = this.rolInicialSegunRonda();

    // Abrimos condicional: si es la primera persona en entrar, sumamos los bots a la sala
    if (this.contarJugadoresReales() === 0 && CONFIG_SALA.cantidadBots > 0) {
      this.bots.asegurarBots(CONFIG_SALA.cantidadBots, () => this.crearJugadorBase(this.rolInicialSegunRonda()));
    } // Cerramos condicional de bots

    const player = this.crearJugadorBase(rolInicial);
    Object.defineProperty(player, "_socket", { value: server, enumerable: false, writable: true });

    this.players.set(server, player);
    this.playersById.set(player.id, player);
    this.socketsReales.add(server);
    this.iniciarRelojSala();

    const snapshot = Array.from(this.players.values()).map((p) => this.serializarJugador(p));

    // Abrimos el contenedor objeto paqueteWelcome con el estado de sala, rol, stats, progresión, loadout y catálogos
    const paqueteWelcome = {
      type: "welcome",
      id: player.id,
      role: player.role,
      playerStats: player.stats,
      armorHits: player.armorHits,
      players: snapshot,
      roundState: this.roundState,
      roundMode: this.roundMode,
      seconds: this.roundTimer,
      loadout: player.loadout,
      weapon: player.weapon,
      grenades: player.granadas || 0,
      grenadeCounts: { ...(player.granadasPorTipo || {}) },
      fields: this.granadas.listaCampos(),
      // Abrimos contenedor objeto stats de progresión
      stats: {
        level: player.level,
        xp: player.xp,
        xpNext: player.level * CONFIG_SALA.xpPerLevelBase,
        ammoPacks: player.ammoPacks
      }, // Cerramos contenedor objeto stats de progresión
      // Abrimos contenedor objeto catalogs para armar menús de armas y clases desde el servidor
      catalogs: {
        weapons: Object.values(CATALOGO_ARMAS_SERVIDOR),
        humanClasses: Object.values(CLASES_HUMANOS_SERVIDOR),
        zombieClasses: Object.values(CLASES_ZOMBIES_SERVIDOR)
      } // Cerramos contenedor objeto catalogs
    }; // Cerramos el contenedor objeto paqueteWelcome

    // Abrimos listeners 'close' y 'error' ANTES de enviar welcome para evitar jugadores fantasma si el socket cae
    server.addEventListener("close", () => {
      this.limpiarConexionJugador(server, player, true);
    }); // Cerramos el listener 'close' del WebSocket
    server.addEventListener("error", () => {
      this.limpiarConexionJugador(server, player, true);
    }); // Cerramos el listener 'error' del WebSocket

    // Enviamos welcome de forma segura; si el socket ya falló, revertimos el alta de inmediato sin emitir join
    if (!this.enviarASocket(server, paqueteWelcome)) {
      this.limpiarConexionJugador(server, player, false);
      try { server.close(1011, "Error al enviar bienvenida"); } catch (e) {}
      return new Response(null, { status: 101, webSocket: client });
    } // Cerramos validación de envío de welcome

    // Abrimos el contenedor objeto paqueteJoin para anunciar el ingreso al resto
    const paqueteJoin = {
      type: "join",
      player: this.serializarJugador(player)
    }; // Cerramos el contenedor objeto paqueteJoin

    this.broadcast(paqueteJoin, server);
    console.log(`[JOIN] Jugador ID ${player.id} conectado (${player.role}). Total: ${this.players.size}/${CONFIG_SALA.maxPlayers}`);

    // Abrimos el listener de mensajes entrantes desde el cliente
    server.addEventListener("message", (event) => {
      // Abrimos bloque try para procesar el JSON entrante de forma segura
      try {
        if (typeof event.data !== "string" || event.data.length > 4096) return;
        const msg = JSON.parse(event.data);
        if (!msg || typeof msg !== "object" || typeof msg.type !== "string") return;

        // Abrimos condicional 'ping': devolvemos la marca de tiempo exacta para medir latencia
        if (msg.type === "ping") {
          // Abrimos el contenedor objeto respuestaPong
          const respuestaPong = {
            type: "pong",
            t: msg.t
          }; // Cerramos el contenedor objeto respuestaPong
          this.enviarASocket(server, respuestaPong);
          return;
        } // Cerramos condicional 'ping'

        // Abrimos condicional 'scoreboard_req': envía la tabla de puntuaciones (tecla TAB) solo al jugador que la pidió
        if (msg.type === "scoreboard_req") {
          const ahoraMs = Date.now();
          if (player._ultimoScoreMs && ahoraMs - player._ultimoScoreMs < 250) return;
          player._ultimoScoreMs = ahoraMs;
          if (typeof msg.pingMs === "number" && Number.isFinite(msg.pingMs) && msg.pingMs >= 0) {
            player.pingMs = Math.min(999, Math.round(msg.pingMs));
          }
          const listaTabla = [];
          for (const p of this.players.values()) {
            const pingVal = p.bot
              ? Math.max(12, Math.round((p.botPingBase || 38) + (Math.random() * 6 - 3)))
              : (p.pingMs || 0);
            listaTabla.push({
              id: p.id,
              name: p.name || null,
              role: p.role,
              alive: Boolean(p.alive),
              level: p.level || 1,
              kills: p.kills || 0,
              deaths: p.deaths || 0,
              infections: p.infections || 0,
              ammoPacks: p.ammoPacks || 0,
              hp: Math.max(0, Math.round(p.hp || 0)),
              maxHp: Math.max(1, Math.round((p.stats && p.stats.maxHp) || p.hp || 100)),
              zombieClass: p.zombieClass || null,
              humanClass: p.humanClass || null,
              ping: pingVal
            });
          }
          this.enviarASocket(server, {
            type: "scoreboard",
            map: "zm_outpost",
            maxPlayers: CONFIG_SALA.maxPlayers,
            mode: this.roundMode,
            state: this.roundState,
            roundNumber: this.roundNumber,
            roundScore: this.roundScore,
            seconds: this.roundTimer,
            players: listaTabla
          });
          return;
        } // Cerramos condicional 'scoreboard_req'

        // Abrimos condicional 'force_mode': permite forzar Nemesis, Survivor, Armageddon o Infección en la próxima ronda (pruebas, con throttle)
        // Solo lo acepta con la clave secreta CLAVE_PRUEBAS del Worker: antes lo podía mandar cualquier jugador.
        // Si la clave no está configurada, no lo acepta de nadie.
        if (msg.type === "force_mode") {
          const ahoraMs = Date.now();
          if (player._ultimoForceMs && ahoraMs - player._ultimoForceMs < 2000) return;
          player._ultimoForceMs = ahoraMs;
          const clavePruebas = this.env.CLAVE_PRUEBAS;
          if (typeof clavePruebas !== "string" || clavePruebas === "" || msg.clave !== clavePruebas) return;
          const modoSolicitado = typeof msg.mode === "string" && Object.prototype.hasOwnProperty.call(REGISTRO_MODOS, msg.mode)
            ? msg.mode
            : null;
          this.forcedNextMode = modoSolicitado;

          // Abrimos el contenedor objeto paqueteConfirmacionModo
          const paqueteConfirmacionModo = {
            type: "force_mode_ack",
            mode: this.forcedNextMode
          }; // Cerramos el contenedor objeto paqueteConfirmacionModo

          this.broadcast(paqueteConfirmacionModo);
          console.log(`[MODE] Jugador #${player.id} fijó próximo modo: ${this.forcedNextMode || "ALEATORIO"}`);
          return;
        } // Cerramos condicional 'force_mode'

      // Abrimos condicional 'move': guardamos posición/mirada y marcamos dirtyMove para el próximo snapshot (20 Hz)
        if (msg.type === "move" && player.alive && player.role !== ROLES.SPECTATOR) {
          // Un zombie totalmente congelado por hielo no puede mover su posición en el servidor
          if (this.granadas.estaCongelado(player)) {
            return;
          } // Cerramos bloqueo de movimiento congelado
          const nx = Number(msg.x);
          const ny = Number(msg.y);
          const nz = Number(msg.z);
          const nyaw = Number(msg.yaw);
          const npitch = Number(msg.pitch);

          // Abrimos condicional: ignoramos paquetes con coordenadas inválidas, NaN o fuera de límites seguros
          const LIMITE_COORD_MUNDO = 10000;
          if (
            !Number.isFinite(nx) || !Number.isFinite(ny) || !Number.isFinite(nz) ||
            Math.abs(nx) > LIMITE_COORD_MUNDO || Math.abs(ny) > LIMITE_COORD_MUNDO || Math.abs(nz) > LIMITE_COORD_MUNDO
          ) {
            return;
          } // Cerramos condicional de validación numérica de move

          const dosPi = Math.PI * 2;
          // Abrimos condicional: un zombie no puede meterse en un campo de fuerza (se queda donde estaba, pero puede mirar para otro lado)
          if (this.granadas.campoDejaMover(player, nx, ny, nz, Boolean(msg.crouch))) {
            player.x = nx;
            player.y = ny;
            player.z = nz;
          } // Cerramos condicional de campo de fuerza
          player.yaw = Number.isFinite(nyaw) ? (((nyaw + Math.PI) % dosPi + dosPi) % dosPi - Math.PI) : 0;
          player.pitch = Number.isFinite(npitch) ? Math.max(-Math.PI / 2, Math.min(Math.PI / 2, npitch)) : 0;
          player.crouch = Boolean(msg.crouch);
          player.inAir = Boolean(msg.inAir);
          // Marcamos el jugador como modificado para incluirlo en el próximo tick de snapshot (sin broadcast inmediato)
          player.dirtyMove = true;
          return;
        } // Cerramos condicional 'move'

        // Abrimos condicional 'flashlight': un Humano vivo prendió o apagó la linterna (tecla F)
        if (msg.type === "flashlight") {
          // Abrimos condicional: solo el bando Humano vivo puede usar linterna
          if (esRolHumano(player.role) && player.alive) {
            const encendida = Boolean(msg.on);
            // Abrimos condicional: reenviamos solo si cambió de verdad (evita spam si alguien aprieta F muchas veces)
            if (player.flashlight !== encendida) {
              player.flashlight = encendida;
              // Abrimos el contenedor objeto paqueteLinterna para que el resto vea el haz de luz
              const paqueteLinterna = {
                type: "flashlight",
                id: player.id,
                on: encendida
              }; // Cerramos el contenedor objeto paqueteLinterna
              this.broadcast(paqueteLinterna, server);
            } // Cerramos condicional de cambio real de linterna
          } // Cerramos condicional de bando Humano vivo
          return;
        } // Cerramos condicional 'flashlight'

        // Abrimos condicional 'select_weapon': permite elegir cualquier arma desbloqueada del catálogo para su slot
        if (msg.type === "select_weapon") {
          // Abrimos condicional: validamos que el ID recibido exista en el catálogo y cumpla el nivel del jugador
          if (typeof msg.weapon === "string" && Object.prototype.hasOwnProperty.call(CATALOGO_ARMAS_SERVIDOR, msg.weapon)) {
            const armaElegida = CATALOGO_ARMAS_SERVIDOR[msg.weapon];
            if (armaElegida && !armaElegida.soloRol && player.level >= armaElegida.minLevel) {
              const slotDestino = SLOTS_ARMAS_VALIDOS.includes(armaElegida.slot) ? armaElegida.slot : "primary";
              player.loadout[slotDestino] = armaElegida.id;

              // Si está jugando con rol que usa armas y está vivo, la equipamos en mano (si es granada, solo si le queda)
              const equiparAhora = msg.equipNow !== false;
              // El arma propia de un rol no se cambia por otra del mismo lugar: la elegida queda para la próxima ronda
              const armaPropia = obtenerArmaDeRol(player.role);
              const lugarOcupado = Boolean(armaPropia) && armaPropia.slot === slotDestino;
              const puedeEquipar = !lugarOcupado && (armaElegida.tipo !== "granada" || this.granadas.cantidad(player, armaElegida.id) > 0);
              if (player.stats && player.stats.hasWeapon && player.alive && equiparAhora && puedeEquipar) {
                player.weapon = armaElegida.id;
                player.recargandoHasta = 0;
                // Igual que en weapon_switch: un instante en que se lo ve sacando el arma
                player.cambioHasta = Date.now() / 1000 + 0.6;

                // Abrimos el contenedor objeto paqueteCambioArma para avisar a toda la sala
                const paqueteCambioArma = {
                  type: "weapon_switch",
                  id: player.id,
                  weapon: player.weapon,
                  slot: slotDestino
                }; // Cerramos el contenedor objeto paqueteCambioArma

                this.broadcast(paqueteCambioArma);
              } // Cerramos condicional de equipamiento inmediato en mano

              // Abrimos el contenedor objeto paqueteLoadout para confirmar al cliente su equipamiento actualizado
              const paqueteLoadout = {
                type: "loadout_update",
                loadout: player.loadout,
                weapon: player.weapon,
                playerStats: player.stats
              }; // Cerramos el contenedor objeto paqueteLoadout

              this.enviarASocket(server, paqueteLoadout);
            } // Cerramos condicional de validación de arma y nivel
          } // Cerramos condicional de tipo string en msg.weapon
          return;
        } // Cerramos condicional 'select_weapon'

        // Abrimos condicional 'weapon_switch': cambia el arma en mano por slot (1/2/3/4) o directamente por ID
        if (msg.type === "weapon_switch") {
          // Abrimos condicional: solo roles con arma y vivos pueden cambiar el arma que llevan en mano
          if (player.stats && player.stats.hasWeapon && player.alive) {
            let armaObjetivo = null;

            let cambioPorId = false;
            const armaPropia = obtenerArmaDeRol(player.role); // la M249, si es el Survivor
            // Abrimos condicional: selección por slot o por ID de arma
            if (typeof msg.slot === "string" && SLOTS_ARMAS_VALIDOS.includes(msg.slot)) {
              const idEnSlot = player.loadout[msg.slot];
              if (idEnSlot && Object.prototype.hasOwnProperty.call(CATALOGO_ARMAS_SERVIDOR, idEnSlot)) {
                armaObjetivo = CATALOGO_ARMAS_SERVIDOR[idEnSlot];
              } // Cerramos condicional de slot ocupado
            } else if (typeof msg.weapon === "string" && Object.prototype.hasOwnProperty.call(CATALOGO_ARMAS_SERVIDOR, msg.weapon)) {
              const candidata = CATALOGO_ARMAS_SERVIDOR[msg.weapon];
              // Una granada que ya tiene la puede usar siempre (el modo Armageddon reparte campos de fuerza sin mirar el nivel)
              const tieneNivel = candidata && (player.level >= candidata.minLevel || (candidata.tipo === "granada" && this.granadas.cantidad(player, candidata.id) > 0));
              if (candidata && rolPuedeUsarArma(player.role, candidata) && tieneNivel) {
                armaObjetivo = candidata;
                cambioPorId = !candidata.soloRol; // la propia del rol no se guarda en el equipamiento
              } // Cerramos condicional de candidata válida
            } // Cerramos condicional de selección por slot o por ID

            // Abrimos condicional: en el lugar del arma propia del rol siempre está esa, no la del equipamiento
            if (armaPropia && armaObjetivo && armaObjetivo.slot === armaPropia.slot) {
              armaObjetivo = armaPropia;
              cambioPorId = false;
            } // Cerramos condicional de arma propia del rol

            // Abrimos condicional: con la granada pedida agotada se saca la otra que le quede; sin ninguna, nada
            if (armaObjetivo && armaObjetivo.tipo === "granada") {
              const tipo = this.granadas.tipoDisponible(player, armaObjetivo.id);
              armaObjetivo = tipo ? CATALOGO_ARMAS_SERVIDOR[tipo] : null;
            } // Cerramos condicional de granada disponible
            // Abrimos condicional: si encontramos un arma válida y distinta a la actual, sincronizamos el cambio
            if (armaObjetivo && player.weapon !== armaObjetivo.id) {
              if (cambioPorId) {
                const slotFinal = SLOTS_ARMAS_VALIDOS.includes(armaObjetivo.slot) ? armaObjetivo.slot : "primary";
                player.loadout[slotFinal] = armaObjetivo.id;
              }
              player.weapon = armaObjetivo.id;
              player.recargandoHasta = 0;
              // Ventana en la que se lo ve sacando el arma (señal visible que aprovechan los zombies expertos)
              player.cambioHasta = Date.now() / 1000 + 0.6;

              // Abrimos el contenedor objeto paqueteCambioArma para sincronizar a toda la sala
              const paqueteCambioArma = {
                type: "weapon_switch",
                id: player.id,
                weapon: player.weapon,
                slot: armaObjetivo.slot
              }; // Cerramos el contenedor objeto paqueteCambioArma

              this.broadcast(paqueteCambioArma);
              if (cambioPorId) {
                this.enviarASocket(server, {
                  type: "loadout_update",
                  loadout: player.loadout,
                  weapon: player.weapon,
                  playerStats: player.stats
                });
              }
            } // Cerramos condicional de emisión de weapon_switch
          } // Cerramos condicional de validación de rol con arma y vivo
          return;
        } // Cerramos condicional 'weapon_switch'

        // Abrimos condicional 'select_class': guarda clase diferida en PLAYING o la aplica directo en preparación
        if (msg.type === "select_class") {
          // Abrimos condicional: elección de clase humana o zombie
          if (msg.team === "human" && typeof msg.classId === "string" && Object.prototype.hasOwnProperty.call(CLASES_HUMANOS_SERVIDOR, msg.classId)) {
            const claseH = CLASES_HUMANOS_SERVIDOR[msg.classId];
            // Abrimos condicional: verificamos existencia y nivel requerido
            if (claseH && player.level >= claseH.minLevel) {
              // Si la ronda ya está jugando y el jugador está vivo como Humano, diferimos el cambio
              if (this.roundState === "PLAYING" && player.alive && esRolHumano(player.role)) {
                player.nextHumanClass = claseH.id;
                // Abrimos contenedor objeto paquetePendienteH
                const paquetePendienteH = {
                  type: "class_pending",
                  team: "human",
                  classId: claseH.id,
                  className: claseH.nombre
                }; // Cerramos contenedor objeto paquetePendienteH
                this.enviarASocket(server, paquetePendienteH);
              } else {
                player.humanClass = claseH.id;
                player.humanModel = claseH.modelId;
                player.nextHumanClass = null;
                if (esRolHumano(player.role)) {
                  player.stats = calcularStatsJugador(player);
                  if (player.alive && this.roundState !== "ROUND_END") player.hp = player.stats.maxHp;
                }

                // Abrimos el contenedor objeto confirmacionClaseH
                const confirmacionClaseH = {
                  type: "class_selected",
                  id: player.id,
                  team: "human",
                  classId: claseH.id,
                  modelId: claseH.modelId
                }; // Cerramos el contenedor objeto confirmacionClaseH
                this.broadcast(confirmacionClaseH);
              } // Cerramos condicional de cambio diferido vs inmediato (Humano)
            } // Cerramos condicional de validación de clase humana
          } else if (msg.team === "zombie" && typeof msg.classId === "string" && Object.prototype.hasOwnProperty.call(CLASES_ZOMBIES_SERVIDOR, msg.classId)) {
            const claseZ = CLASES_ZOMBIES_SERVIDOR[msg.classId];
            // Abrimos condicional: verificamos existencia y nivel requerido
            if (claseZ && player.level >= claseZ.minLevel) {
              // Diferido si está jugando como zombie vivo; inmediato en cualquier otro caso
              this.elegirClaseZombieJugador(player, claseZ, server);
            } // Cerramos condicional de validación de clase zombie
          } // Cerramos condicional de equipo en select_class
          return;
        } // Cerramos condicional 'select_class'

        // Abrimos condicional 'grenade_throw': un Humano soltó la granada (el servidor la valida y simula el vuelo)
        if (msg.type === "grenade_throw") {
          // Abrimos el contenedor objeto origen (ojos/mano del que la tira, en el mundo del juego)
          const origen = { x: Number(msg.x), y: Number(msg.y), z: Number(msg.z) }; // Cerramos el contenedor objeto origen
          // Abrimos el contenedor objeto direccion hacia donde la tiró
          const direccion = { x: Number(msg.dx), y: Number(msg.dy), z: Number(msg.dz) }; // Cerramos el contenedor objeto direccion
          this.granadas.lanzar(player, typeof msg.weapon === "string" ? msg.weapon : player.weapon, origen, direccion);
          return;
        } // Cerramos condicional 'grenade_throw'

        // Abrimos condicional 'nemesis_bazooka_mode': el Nemesis equipa o guarda su bazooka (con deduplicación)
        if (msg.type === "nemesis_bazooka_mode") {
          if (player.role === ROLES.NEMESIS && player.alive) {
            const nueva = Boolean(msg.equipped);
            if (Boolean(player.bazookaActiva) !== nueva) {
              player.bazookaActiva = nueva;
              this.broadcast({ type: "nemesis_bazooka_mode", id: player.id, equipped: player.bazookaActiva }, server);
            }
          }
          return;
        } // Cerramos condicional 'nemesis_bazooka_mode'

        // Abrimos condicional 'nemesis_rocket': el Nemesis dispara un cohete explosivo (recarga de 30s en servidor)
        if (msg.type === "nemesis_rocket") {
          const origen = { x: Number(msg.x), y: Number(msg.y), z: Number(msg.z) };
          const direccion = { x: Number(msg.dx), y: Number(msg.dy), z: Number(msg.dz) };
          this.granadas.dispararCoheteNemesis(player, origen, direccion);
          return;
        } // Cerramos condicional 'nemesis_rocket'

        // Abrimos condicional 'weapon_fire': encola el disparo visual para enviarlo agrupado en el tick de 50 ms
        if (msg.type === "weapon_fire") {
          // Abrimos condicional: validamos que tenga arma de fuego y esté vivo
          if (player.stats && player.stats.hasWeapon && player.alive) {
            const armaUsada = obtenerArmaServidor(player.weapon || msg.weapon);
            if (armaUsada.tipo === "granada") return;
            const ahoraSeg = Date.now() / 1000;
            const minCad = (armaUsada.fireRate || 0.08) * 0.6;
            if (player._ultimoFireVisEn && (ahoraSeg - player._ultimoFireVisEn) < minCad) return;
            player._ultimoFireVisEn = ahoraSeg;
            this.encolarDisparo(player.id, armaUsada.id);
            // Disparar corta la carga de a un cartucho: ya no se lo ve recargando
            if (armaUsada.recargaPorCartucho > 0) player.recargandoHasta = 0;
            // Momento del último disparo (los zombies expertos notan a quien lleva rato sin disparar)
            player.ultimoDisparoEn = ahoraSeg;
            // Los bots zombies oyen los disparos (así encuentran a quien se esconde, sin ver a través de las paredes)
            this.bots.oirDisparo(player);
          } // Cerramos condicional de validación de rol con arma
          return;
        } // Cerramos condicional 'weapon_fire'

        // Abrimos condicional 'weapon_reload': reenvía la animación de recarga de un rol con arma vivo al resto
        if (msg.type === "weapon_reload") {
          // Abrimos condicional: validamos que tenga arma de fuego y esté vivo
          if (player.stats && player.stats.hasWeapon && player.alive) {
            const armaUsada = obtenerArmaServidor(player.weapon || msg.weapon);
            if (armaUsada.tipo === "granada" || !(armaUsada.reloadTime > 0)) return;
            const ahoraSeg = Date.now() / 1000;
            if (player._ultimoReloadEn && (ahoraSeg - player._ultimoReloadEn) < 0.5) return;
            player._ultimoReloadEn = ahoraSeg;
            // Carga de a un cartucho: dura según cuántos le faltan (lo dice el cliente; lo acotamos al cargador del arma)
            const cartuchos = armaUsada.recargaPorCartucho > 0
              ? Math.min(armaUsada.magSize, Math.max(1, Math.floor(Number(msg.cartuchos) || armaUsada.magSize)))
              : undefined;
            // Abrimos el contenedor objeto paqueteRecargaVisual
            const paqueteRecargaVisual = {
              type: "weapon_reload",
              id: player.id,
              weapon: armaUsada.id,
              cartuchos
            }; // Cerramos el contenedor objeto paqueteRecargaVisual
            // Hasta cuándo se lo ve recargando (se oye y se ve: información legítima para los zombies)
            player.recargandoHasta = ahoraSeg + (cartuchos
              ? (armaUsada.recargaInicio || 0) + armaUsada.recargaPorCartucho * cartuchos + (armaUsada.recargaFin || 0)
              : armaUsada.reloadTime);

            this.broadcast(paqueteRecargaVisual, server);
          } // Cerramos condicional de validación de rol con arma
          return;
        } // Cerramos condicional 'weapon_reload'

        // Abrimos condicional 'shoot_hit': valida impacto de bala de un bando Humano contra un bando Zombie/Nemesis
        if (msg.type === "shoot_hit") {
          this.procesarImpactoBala(server, player, msg);
          return;
        } // Cerramos condicional 'shoot_hit'

        // Abrimos condicional 'shoot_pellets': todos los perdigones de un tiro de escopeta en un solo paquete
        if (msg.type === "shoot_pellets") {
          this.procesarImpactoPerdigones(server, player, msg);
          return;
        } // Cerramos condicional 'shoot_pellets'

      // Abrimos condicional 'zombie_swing': reenvía el zarpazo de un bando Zombie/Nemesis vivo para animación y sonido 3D
        if (msg.type === "zombie_swing") {
          // Abrimos condicional: validamos que pertenezca al bando Zombie y esté vivo
          if (esRolZombie(player.role) && player.alive && !this.granadas.estaCongelado(player)) {
            const ahoraSeg = Date.now() / 1000;
            if (player._ultimoSwingEn && (ahoraSeg - player._ultimoSwingEn) < 0.35) return;
            player._ultimoSwingEn = ahoraSeg;
            // Momento del último zarpazo (el Nemesis que ataca se delata en la oscuridad)
            player.ultimoAtaqueEn = ahoraSeg;
            // Abrimos el contenedor objeto paqueteSwing incluyendo si el zarpazo fue al aire
            const paqueteSwing = {
              type: "zombie_swing",
              id: player.id,
              enAire: msg.enAire !== false
            }; // Cerramos el contenedor objeto paqueteSwing

            this.broadcast(paqueteSwing, server);
          } // Cerramos condicional de validación de bando Zombie vivo
          return;
        } // Cerramos condicional 'zombie_swing'

        // Abrimos condicional 'zombie_claw': valida alcance de garra, chaleco por golpes e infección/daño
        if (msg.type === "zombie_claw") {
          this.procesarGarra(server, player, msg);
        } // Cerramos condicional 'zombie_claw'
      } catch (err) {
        console.error(`[ERROR] Paquete inválido del jugador ID ${player.id}:`, err.message);
      } // Cerramos bloque try/catch de procesamiento de mensajes
    }); // Cerramos el listener 'message' del WebSocket

    return new Response(null, { status: 101, webSocket: client });
  } // Cerramos el método fetch

  // Abrimos el método broadcast para enviar un JSON solo a los sockets humanos reales (menos excludeSocket)
  broadcast(data, excludeSocket = null) {
    if (this.socketsReales.size === 0) return;
    const payload = JSON.stringify(data);
    // Abrimos bucle sobre los sockets reales conectados en la sala
    for (const socket of this.socketsReales) {
      if (socket === excludeSocket) continue;
      // Abrimos bloque try para evitar que un socket caído corte el envío al resto
      try {
        socket.send(payload);
      } catch (e) {
        // Ignoramos errores de socket cerrado
      } // Cerramos bloque try/catch de envío individual
    } // Cerramos bucle de broadcast
  } // Cerramos el método broadcast

  // Abrimos el método broadcastBinario para enviar un ArrayBuffer (snapshot compacto) a los sockets reales
  broadcastBinario(buffer, excludeSocket = null) {
    if (this.socketsReales.size === 0) return;
    for (const socket of this.socketsReales) {
      if (socket === excludeSocket) continue;
      try {
        socket.send(buffer);
      } catch (e) {
        // Ignoramos errores de socket cerrado
      }
    }
  } // Cerramos el método broadcastBinario
} // Cerramos la clase DurableObject ZombieRoom

// Abrimos el contenedor objeto con las cabeceras CORS para que el cliente (alojado en otro dominio) pueda importar las reglas
const CABECERAS_CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "*"
}; // Cerramos el contenedor objeto CABECERAS_CORS

// Abrimos el objeto default exportado con el manejador fetch principal del Worker
export default {
  // Abrimos la función fetch principal: sirve el archivo compartido y enruta los WebSocket a la sala
  async fetch(request, env) {
    const url = new URL(request.url);

    // Abrimos condicional: /compartido/* se sirve desde la carpeta public con CORS (lo importa el cliente)
    if (url.pathname.startsWith("/compartido/")) {
      // Abrimos condicional: respondemos la consulta previa CORS del navegador
      if (request.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: CABECERAS_CORS });
      } // Cerramos condicional de consulta previa CORS

      const respuestaArchivo = await env.ASSETS.fetch(request);
      const cabeceras = new Headers(respuestaArchivo.headers);
      // Abrimos bucle para sumar cada cabecera CORS a la respuesta
      for (const [clave, valor] of Object.entries(CABECERAS_CORS)) {
        cabeceras.set(clave, valor);
      } // Cerramos bucle de cabeceras CORS
      if (respuestaArchivo.ok) {
        cabeceras.set("Content-Type", "text/javascript; charset=utf-8");
      }
      // Evitamos que el navegador use una versión vieja de las reglas después de un deploy
      cabeceras.set("Cache-Control", "no-cache");
      return new Response(respuestaArchivo.body, { status: respuestaArchivo.status, headers: cabeceras });
    } // Cerramos condicional de archivos compartidos

    // Abrimos condicional: cualquier pedido que no sea WebSocket se intenta servir como archivo estático de public/
    if ((request.headers.get("Upgrade") || "").toLowerCase() !== "websocket") {
      return env.ASSETS.fetch(request);
    } // Cerramos condicional de archivos estáticos

    const roomName = url.searchParams.get("room") || "principal";
    const id = env.ZOMBIE_ROOM.idFromName(roomName);
    const room = env.ZOMBIE_ROOM.get(id);
    return room.fetch(request);
  } // Cerramos la función fetch principal del Worker
}; // Cerramos el objeto default exportado
