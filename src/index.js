// src/index.js — Servidor multijugador Zombie Plague (Cloudflare Workers + Durable Objects)
import { DurableObject } from "cloudflare:workers";

// === INICIO: Constantes globales de sala y progresión ===
const MAX_PLAYERS = 32;
const MIN_PLAYERS_TO_START = 2;
const PREP_SECONDS = 10;
const ROUND_SECONDS = 120;
const ROUND_END_PAUSE_SECONDS = 5;
const COMBO_WINDOW_MS = 3500;
const DAMAGE_PER_AP = 200;
const AP_KILL_BONUS = 3;
const AP_INFECT_BONUS = 2;
const XP_PER_LEVEL_BASE = 10;
// === FIN: Constantes globales de sala y progresión ===

// === INICIO: Catálogos escalables (Armas por Slot, Clases Humanas y Clases Zombies) ===

// Abrimos el contenedor array con los slots válidos que puede llevar un Humano simultáneamente
const SLOTS_ARMAS_VALIDOS = ["primary", "secondary", "melee", "grenade"];
// Cerramos el contenedor array SLOTS_ARMAS_VALIDOS

// Abrimos el contenedor objeto CATALOGO_ARMAS_SERVIDOR: cualquier Humano puede elegir entre todas las armas desbloqueadas
const CATALOGO_ARMAS_SERVIDOR = {
  // Abrimos el contenedor objeto del rifle inicial MK-7 Carbine (slot primario)
  mk7_carbine: {
    id: "mk7_carbine",
    nombre: "MK-7 CARBINE",
    slot: "primary",
    familiaAnim: "carbine",
    damage: 45,
    headshotDamage: 95,
    minLevel: 1
  } // Cerramos el contenedor objeto mk7_carbine

  // Para sumar más armas al catálogo, agregá entradas con su slot ("primary", "secondary", "melee", "grenade"):
  // ak47:    { id: "ak47",    nombre: "AK-47",   slot: "primary",   familiaAnim: "ak47",      damage: 52,  headshotDamage: 115, minLevel: 2 },
  // mp5:     { id: "mp5",     nombre: "MP5",     slot: "primary",   familiaAnim: "mp5",       damage: 32,  headshotDamage: 72,  minLevel: 1 },
  // shotgun: { id: "shotgun", nombre: "M3",      slot: "primary",   familiaAnim: "shotgun",   damage: 95,  headshotDamage: 165, minLevel: 3 },
  // awp:     { id: "awp",     nombre: "AWP",     slot: "primary",   familiaAnim: "rifle",     damage: 240, headshotDamage: 480, minLevel: 5 },
  // m249:    { id: "m249",    nombre: "M249",    slot: "primary",   familiaAnim: "m249",      damage: 48,  headshotDamage: 100, minLevel: 4 },
  // usp:     { id: "usp",     nombre: "USP",     slot: "secondary", familiaAnim: "onehanded", damage: 28,  headshotDamage: 65,  minLevel: 1 },
  // deagle:  { id: "deagle",  nombre: "DEAGLE",  slot: "secondary", familiaAnim: "onehanded", damage: 60,  headshotDamage: 140, minLevel: 2 },
  // knife:   { id: "knife",   nombre: "CUCHILLO",slot: "melee",     familiaAnim: "knife",     damage: 55,  headshotDamage: 110, minLevel: 1 }
}; // Cerramos el contenedor objeto CATALOGO_ARMAS_SERVIDOR

// Abrimos el contenedor objeto CLASES_HUMANOS_SERVIDOR: independiente de las armas (solo vida, modelo y nivel)
const CLASES_HUMANOS_SERVIDOR = {
  // Abrimos el contenedor objeto de la clase humana por defecto
  humano_clasico: {
    id: "humano_clasico",
    nombre: "Soldado Clásico",
    modelId: "Humano1out",
    hp: 100,
    minLevel: 1
  } // Cerramos el contenedor objeto humano_clasico

  // Ejemplo para futuras clases humanas:
  // humano_blindado: { id: "humano_blindado", nombre: "Blindado", modelId: "Humano2out", hp: 140, minLevel: 3 }
}; // Cerramos el contenedor objeto CLASES_HUMANOS_SERVIDOR

// Abrimos el contenedor objeto CLASES_ZOMBIES_SERVIDOR: define vida, rango de garra, modelo 3D y nivel por clase zombie
const CLASES_ZOMBIES_SERVIDOR = {
  // Abrimos el contenedor objeto de la clase zombie por defecto
  zombie_clasico: {
    id: "zombie_clasico",
    nombre: "Zombie Clásico",
    modelId: "zombie_sourceout",
    firstZombieHp: 2000,
    infectedHp: 1000,
    clawRange: 3.5,
    minLevel: 1
  } // Cerramos el contenedor objeto zombie_clasico

  // Ejemplo para futuras clases zombies:
  // zombie_rapido: { id: "zombie_rapido", nombre: "Zombie Rápido", modelId: "zombie_fast", firstZombieHp: 1500, infectedHp: 750, clawRange: 3.4, minLevel: 2 },
  // zombie_tanque: { id: "zombie_tanque", nombre: "Zombie Tanque", modelId: "zombie_tank", firstZombieHp: 3200, infectedHp: 1800, clawRange: 3.7, minLevel: 4 }
}; // Cerramos el contenedor objeto CLASES_ZOMBIES_SERVIDOR

// Identificadores por defecto usados como respaldo seguro al ingresar por primera vez
const ARMA_DEFAULT_ID = "mk7_carbine";
const CLASE_HUMANO_DEFAULT_ID = "humano_clasico";
const CLASE_ZOMBIE_DEFAULT_ID = "zombie_clasico";

// Abrimos la función auxiliar que devuelve la configuración de un arma válida del catálogo
function obtenerArmaServidor(armaId) {
  return CATALOGO_ARMAS_SERVIDOR[armaId] || CATALOGO_ARMAS_SERVIDOR[ARMA_DEFAULT_ID];
} // Cerramos la función auxiliar obtenerArmaServidor

// Abrimos la función auxiliar que devuelve la configuración de una clase humana válida del catálogo
function obtenerClaseHumana(claseId) {
  return CLASES_HUMANOS_SERVIDOR[claseId] || CLASES_HUMANOS_SERVIDOR[CLASE_HUMANO_DEFAULT_ID];
} // Cerramos la función auxiliar obtenerClaseHumana

// Abrimos la función auxiliar que devuelve la configuración de una clase zombie válida del catálogo
function obtenerClaseZombie(claseId) {
  return CLASES_ZOMBIES_SERVIDOR[claseId] || CLASES_ZOMBIES_SERVIDOR[CLASE_ZOMBIE_DEFAULT_ID];
} // Cerramos la función auxiliar obtenerClaseZombie

// Abrimos la función auxiliar que crea el equipamiento inicial por slots para un jugador nuevo
function crearLoadoutInicial() {
  // Abrimos el contenedor objeto loadout con un espacio por cada slot disponible
  const loadout = {
    primary: ARMA_DEFAULT_ID,
    secondary: null,
    melee: null,
    grenade: null
  }; // Cerramos el contenedor objeto loadout
  return loadout;
} // Cerramos la función auxiliar crearLoadoutInicial

// Abrimos la función auxiliar que elige qué arma queda en mano al revivir (priorizando primaria -> secundaria -> melee)
function obtenerArmaActivaDeLoadout(loadout) {
  // Abrimos condicional: si el loadout no existe, devolvemos el arma por defecto
  if (!loadout) {
    return ARMA_DEFAULT_ID;
  } // Cerramos condicional de loadout inexistente

  // Abrimos bucle sobre los slots en orden de prioridad para devolver la primera arma válida equipada
  for (const slot of SLOTS_ARMAS_VALIDOS) {
    const armaId = loadout[slot];
    if (armaId && CATALOGO_ARMAS_SERVIDOR[armaId]) {
      return armaId;
    } // Cerramos condicional de arma válida en slot
  } // Cerramos bucle de prioridad de slots

  return ARMA_DEFAULT_ID;
} // Cerramos la función auxiliar obtenerArmaActivaDeLoadout

// === FIN: Catálogos escalables ===

// Abrimos la clase DurableObject ZombieRoom que gestiona una sala completa de Zombie Plague
export class ZombieRoom extends DurableObject {
  // Abrimos el constructor de la sala
  constructor(ctx, env) {
    super(ctx, env);
    // Mapa de conexiones activas: WebSocket -> objeto player
    this.players = new Map();
    this.nextId = 1;
    this.roundState = "WAITING";
    this.roundTimer = 0;
    this.loopId = null;
  } // Cerramos el constructor de la sala

  // Abrimos el método auxiliar que busca un jugador conectado por su ID numérico
  buscarJugadorPorId(idBuscado) {
    // Abrimos bucle sobre todos los jugadores conectados en la sala
    for (const p of this.players.values()) {
      // Abrimos condicional: si coincide el ID, devolvemos el jugador
      if (p.id === idBuscado) {
        return p;
      } // Cerramos condicional de coincidencia de ID
    } // Cerramos bucle de búsqueda de jugadores
    return null;
  } // Cerramos el método buscarJugadorPorId

  // Abrimos el método auxiliar que revive a un jugador como Humano respetando su clase y su loadout elegido
  restaurarJugadorComoHumano(player) {
    const claseH = obtenerClaseHumana(player.humanClass);

    // Abrimos condicional: si por algún motivo no tenía loadout, inicializamos el por defecto
    if (!player.loadout) {
      player.loadout = crearLoadoutInicial();
    } // Cerramos condicional de inicialización de loadout

    player.isZombie = false;
    player.alive = true;
    player.crouch = false;
    player.hp = claseH.hp;
    player.humanClass = claseH.id;
    player.humanModel = claseH.modelId;
    // Mantenemos el arma del loadout elegido por el jugador en vez de forzar una sola arma fija
    player.weapon = obtenerArmaActivaDeLoadout(player.loadout);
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
    let xpNecesaria = player.level * XP_PER_LEVEL_BASE;

    // Abrimos bucle while: subimos tantos niveles como alcance la XP acumulada
    while (player.xp >= xpNecesaria) {
      player.xp -= xpNecesaria;
      player.level++;
      subioDeNivel = true;
      xpNecesaria = player.level * XP_PER_LEVEL_BASE;
    } // Cerramos bucle while de subida de nivel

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

    // Abrimos bloque try para enviar stats sin romper la sala si el socket se cerró
    try {
      socket.send(JSON.stringify(paqueteStats));
    } catch (e) {
      // Ignoramos sockets cerrados en medio del envío
    } // Cerramos bloque try/catch de envío de stats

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

    let apGanados = Math.floor(player.comboDamage / DAMAGE_PER_AP);
    // Abrimos condicional: bonus extra al superar los 1000 puntos de daño en un solo combo
    if (player.comboDamage >= 1000) {
      apGanados += 2;
    } // Cerramos condicional de bonus de combo alto

    const danioFinal = player.comboDamage;
    const golpesFinal = player.comboHits;
    player.comboDamage = 0;
    player.comboHits = 0;
    player.comboEndTime = 0;

    // Abrimos el contenedor objeto paqueteFinCombo
    const paqueteFinCombo = {
      type: "combo_end",
      damage: danioFinal,
      hits: golpesFinal,
      apGanados
    }; // Cerramos el contenedor objeto paqueteFinCombo

    // Abrimos bloque try para notificar el cierre del combo al atacante
    try {
      socket.send(JSON.stringify(paqueteFinCombo));
    } catch (e) {
      // Ignoramos errores de envío en sockets cerrados
    } // Cerramos bloque try/catch de envío de combo_end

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

  // Abrimos el método que reinicia de forma limpia el intervalo de 1 segundo de la sala
  iniciarRelojSala() {
    // Abrimos condicional: limpiamos cualquier intervalo previo para evitar duplicados
    if (this.loopId) {
      clearInterval(this.loopId);
      this.loopId = null;
    } // Cerramos condicional de limpieza de loopId

    // Abrimos el temporizador setInterval que ejecuta tickRonda cada 1 segundo con protección try/catch
    this.loopId = setInterval(() => {
      // Abrimos bloque try para que cualquier error quede registrado en `wrangler tail`
      try {
        this.tickRonda();
      } catch (e) {
        console.error("[TICK ERROR]", (e && e.stack) || e);
      } // Cerramos bloque try/catch del tick de ronda
    }, 1000); // Cerramos el temporizador setInterval de la sala
  } // Cerramos el método iniciarRelojSala

  // Abrimos el método que detiene el reloj cuando la sala queda vacía
  detenerRelojSala() {
    // Abrimos condicional: si el intervalo estaba corriendo, lo detenemos
    if (this.loopId) {
      clearInterval(this.loopId);
      this.loopId = null;
    } // Cerramos condicional de detención de loopId

    this.roundState = "WAITING";
    this.roundTimer = 0;
  } // Cerramos el método detenerRelojSala

  // Abrimos el método que avanza el estado de la ronda cada segundo
  tickRonda() {
    this.revisarCombosVencidos();

    // Abrimos condicional: si hay menos jugadores que el mínimo, volvemos a WAITING
    if (this.players.size < MIN_PLAYERS_TO_START) {
      // Abrimos condicional: solo notificamos si la sala no estaba ya esperando
      if (this.roundState !== "WAITING") {
        this.roundState = "WAITING";
        this.roundTimer = 0;
        // Abrimos bucle para restaurar a todos los presentes como Humanos vivos
        for (const p of this.players.values()) {
          this.restaurarJugadorComoHumano(p);
        } // Cerramos bucle de restauración en WAITING

        // Abrimos el contenedor objeto paqueteEspera
        const paqueteEspera = {
          type: "round_state",
          state: "WAITING",
          seconds: 0
        }; // Cerramos el contenedor objeto paqueteEspera
        this.broadcast(paqueteEspera);
      } // Cerramos condicional de transición a WAITING
      return;
    } // Cerramos condicional de cupo insuficiente

    // Abrimos condicional: si ya somos 2 o más y está en WAITING, disparamos el conteo regresivo
    if (this.roundState === "WAITING") {
      this.iniciarCuentaRegresiva();
      return;
    } // Cerramos condicional de arranque desde WAITING

    // Abrimos condicional: fase de cuenta regresiva previa a la infección
    if (this.roundState === "COUNTDOWN") {
      this.roundTimer--;
      // Abrimos condicional: enviamos los segundos restantes o elegimos al Primer Zombie al llegar a 0
      if (this.roundTimer > 0) {
        // Abrimos el contenedor objeto paqueteTiempo
        const paqueteTiempo = {
          type: "round_state",
          state: "COUNTDOWN",
          seconds: this.roundTimer
        }; // Cerramos el contenedor objeto paqueteTiempo
        this.broadcast(paqueteTiempo);
      } else {
        this.elegirPrimerZombie();
      } // Cerramos condicional de fin de countdown
      return;
    } // Cerramos condicional de fase COUNTDOWN

    // Abrimos condicional: fase de partida activa
    if (this.roundState === "PLAYING") {
      this.roundTimer--;
      this.verificarFinDeRonda();
      // Abrimos condicional: si la ronda sigue activa tras verificar bajas, evaluamos el reloj
      if (this.roundState === "PLAYING") {
        // Abrimos condicional: si se agotó el tiempo ganan los Humanos; si no, transmitimos el reloj
        if (this.roundTimer <= 0) {
          this.finalizarRonda("HUMANS", "¡LOS HUMANOS SOBREVIVIERON AL TIEMPO!");
        } else {
          // Abrimos el contenedor objeto paqueteJuego
          const paqueteJuego = {
            type: "round_state",
            state: "PLAYING",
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
    // Abrimos bucle sobre todos los jugadores para restaurar su clase humana, vida y loadout elegido
    for (const p of this.players.values()) {
      this.restaurarJugadorComoHumano(p);
    } // Cerramos bucle de reinicio de jugadores

    this.roundState = "COUNTDOWN";
    this.roundTimer = PREP_SECONDS;
    const listaJugadores = Array.from(this.players.values());

    // Abrimos el contenedor objeto paqueteReset enviado a toda la sala
    const paqueteReset = {
      type: "round_reset",
      state: "COUNTDOWN",
      seconds: this.roundTimer,
      players: listaJugadores
    }; // Cerramos el contenedor objeto paqueteReset

    this.broadcast(paqueteReset);
    console.log(`[ZP] Nueva ronda en preparación (${PREP_SECONDS}s). Jugadores: ${this.players.size}`);
  } // Cerramos el método iniciarCuentaRegresiva

  // Abrimos el método que elige al azar al Primer Zombie de la ronda aplicando su clase zombie
  elegirPrimerZombie() {
    const lista = Array.from(this.players.values());
    // Abrimos condicional: si no quedaron jugadores, volvemos a WAITING
    if (lista.length === 0) {
      this.roundState = "WAITING";
      return;
    } // Cerramos condicional de lista vacía

    const indiceAzar = Math.floor(Math.random() * lista.length);
    const primerZombie = lista[indiceAzar];
    const claseZ = obtenerClaseZombie(primerZombie.zombieClass);

    primerZombie.isZombie = true;
    primerZombie.alive = true;
    primerZombie.hp = claseZ.firstZombieHp;
    primerZombie.zombieClass = claseZ.id;
    primerZombie.zombieModel = claseZ.modelId;

    this.roundState = "PLAYING";
    this.roundTimer = ROUND_SECONDS;

    // Abrimos el contenedor objeto paqueteInfeccion con vida y metadatos de clase/modelo del Primer Zombie
    const paqueteInfeccion = {
      type: "infect",
      id: primerZombie.id,
      attackerId: null,
      hp: primerZombie.hp,
      zombieClass: primerZombie.zombieClass,
      zombieModel: primerZombie.zombieModel,
      isFirstZombie: true,
      seconds: this.roundTimer
    }; // Cerramos el contenedor objeto paqueteInfeccion

    this.broadcast(paqueteInfeccion);
    console.log(`[ZP] ¡Primer Zombie elegido! Jugador ID ${primerZombie.id} (${claseZ.nombre} - ${primerZombie.hp} HP)`);
  } // Cerramos el método elegirPrimerZombie

  // Abrimos el método que verifica si algún bando ya ganó contando solo jugadores vivos
  verificarFinDeRonda() {
    let humanosVivos = 0;
    let zombiesVivos = 0;

    // Abrimos bucle sobre todos los jugadores para contar vivos por equipo
    for (const p of this.players.values()) {
      if (!p.alive) continue;
      // Abrimos condicional de conteo por bando
      if (p.isZombie) {
        zombiesVivos++;
      } else {
        humanosVivos++;
      } // Cerramos condicional de conteo por bando
    } // Cerramos bucle de conteo de vivos

    // Abrimos condicional: evaluamos condiciones de victoria de Zombies, Humanos o empate
    if (humanosVivos === 0 && zombiesVivos > 0) {
      this.finalizarRonda("ZOMBIES", "¡LOS ZOMBIES INFECTARON A TODOS!");
    } else if (zombiesVivos === 0 && humanosVivos > 0) {
      this.finalizarRonda("HUMANS", "¡LOS HUMANOS ELIMINARON LA PLAGA!");
    } else if (humanosVivos === 0 && zombiesVivos === 0) {
      this.finalizarRonda("HUMANS", "RONDA EMPATADA");
    } // Cerramos condicional de condiciones de victoria
  } // Cerramos el método verificarFinDeRonda

  // Abrimos el método que cierra la ronda y abre una pausa de 5s antes de la siguiente
  finalizarRonda(ganador, motivo) {
    this.roundState = "ROUND_END";
    this.roundTimer = ROUND_END_PAUSE_SECONDS;

    // Abrimos el contenedor objeto paqueteFin
    const paqueteFin = {
      type: "round_end",
      winner: ganador,
      reason: motivo,
      nextRoundIn: this.roundTimer
    }; // Cerramos el contenedor objeto paqueteFin

    this.broadcast(paqueteFin);
    console.log(`[ZP] Fin de ronda. Ganador: ${ganador} (${motivo})`);
  } // Cerramos el método finalizarRonda

  // Abrimos el método fetch que recibe y gestiona cada conexión WebSocket nueva
  async fetch(request) {
    // Abrimos condicional: rechazamos peticiones HTTP que no sean Upgrade a WebSocket
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("Se esperaba una conexión WebSocket", { status: 426 });
    } // Cerramos condicional de verificación WebSocket

    // Abrimos condicional: rechazamos nuevas conexiones si la sala alcanzó el tope de 32 jugadores
    if (this.players.size >= MAX_PLAYERS) {
      return new Response(`Sala llena (${MAX_PLAYERS}/${MAX_PLAYERS})`, { status: 503 });
    } // Cerramos condicional de cupo máximo

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    server.accept();

    const claseHumanaInicial = obtenerClaseHumana(CLASE_HUMANO_DEFAULT_ID);
    const claseZombieInicial = obtenerClaseZombie(CLASE_ZOMBIE_DEFAULT_ID);
    const loadoutInicial = crearLoadoutInicial();

    // Abrimos el contenedor objeto player con su estado completo (posición, loadout multi-arma, clases y progresión)
    const player = {
      id: this.nextId++,
      x: 0,
      y: 2,
      z: 24,
      yaw: 0,
      pitch: 0,
      crouch: false,
      loadout: loadoutInicial,
      weapon: obtenerArmaActivaDeLoadout(loadoutInicial),
      humanClass: claseHumanaInicial.id,
      humanModel: claseHumanaInicial.modelId,
      zombieClass: claseZombieInicial.id,
      zombieModel: claseZombieInicial.modelId,
      isZombie: false,
      alive: true,
      hp: claseHumanaInicial.hp,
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

    // Abrimos el contenedor objeto paqueteWelcome con el estado de sala, stats, loadout y catálogos disponibles
    const paqueteWelcome = {
      type: "welcome",
      id: player.id,
      players: snapshot,
      roundState: this.roundState,
      seconds: this.roundTimer,
      loadout: player.loadout,
      weapon: player.weapon,
      // Abrimos contenedor objeto stats iniciales del jugador
      stats: {
        level: player.level,
        xp: player.xp,
        xpNext: player.level * XP_PER_LEVEL_BASE,
        ammoPacks: player.ammoPacks
      }, // Cerramos contenedor objeto stats iniciales
      // Abrimos contenedor objeto catalogs para que el cliente arme menús de armas y clases desde el servidor
      catalogs: {
        weapons: Object.values(CATALOGO_ARMAS_SERVIDOR),
        humanClasses: Object.values(CLASES_HUMANOS_SERVIDOR),
        zombieClasses: Object.values(CLASES_ZOMBIES_SERVIDOR)
      } // Cerramos contenedor objeto catalogs
    }; // Cerramos el contenedor objeto paqueteWelcome

    server.send(JSON.stringify(paqueteWelcome));

    // Abrimos el contenedor objeto paqueteJoin para anunciar el ingreso al resto
    const paqueteJoin = {
      type: "join",
      player
    }; // Cerramos el contenedor objeto paqueteJoin

    this.broadcast(paqueteJoin, server);
    console.log(`[JOIN] Jugador ID ${player.id} conectado. Total en sala: ${this.players.size}/${MAX_PLAYERS}`);

    // Abrimos el listener de mensajes entrantes desde el cliente
    server.addEventListener("message", (event) => {
      // Abrimos bloque try para procesar el JSON entrante de forma segura
      try {
        const msg = JSON.parse(event.data);

        // Abrimos condicional 'ping': devolvemos la marca de tiempo exacta para medir latencia
        if (msg.type === "ping") {
          // Abrimos el contenedor objeto respuestaPong
          const respuestaPong = {
            type: "pong",
            t: msg.t
          }; // Cerramos el contenedor objeto respuestaPong
          server.send(JSON.stringify(respuestaPong));
          return;
        } // Cerramos condicional 'ping'

        // Abrimos condicional 'move': actualización de posición, mirada y estado agachado del jugador vivo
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
            crouch: player.crouch
          }; // Cerramos el contenedor objeto paqueteMove

          this.broadcast(paqueteMove, server);
          return;
        } // Cerramos condicional 'move'

        // Abrimos condicional 'select_weapon': permite elegir cualquier arma desbloqueada del catálogo para su slot
        if (msg.type === "select_weapon") {
          // Abrimos condicional: validamos que el ID recibido exista en el catálogo y cumpla el nivel del jugador
          if (typeof msg.weapon === "string") {
            const armaElegida = CATALOGO_ARMAS_SERVIDOR[msg.weapon];
            if (armaElegida && player.level >= armaElegida.minLevel) {
              const slotDestino = SLOTS_ARMAS_VALIDOS.includes(armaElegida.slot) ? armaElegida.slot : "primary";
              player.loadout[slotDestino] = armaElegida.id;

              // Si está jugando como Humano vivo y pidió equiparla ya (por defecto true), la ponemos en mano
              const equiparAhora = msg.equipNow !== false;
              if (!player.isZombie && player.alive && equiparAhora) {
                player.weapon = armaElegida.id;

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
                weapon: player.weapon
              }; // Cerramos el contenedor objeto paqueteLoadout

              server.send(JSON.stringify(paqueteLoadout));
            } // Cerramos condicional de validación de arma y nivel
          } // Cerramos condicional de tipo string en msg.weapon
          return;
        } // Cerramos condicional 'select_weapon'

        // Abrimos condicional 'weapon_switch': cambia el arma en mano por slot (1/2/3/4) o directamente por ID del catálogo
        if (msg.type === "weapon_switch") {
          // Abrimos condicional: solo Humanos vivos pueden cambiar el arma que llevan en mano
          if (!player.isZombie && player.alive) {
            let armaObjetivo = null;

            // Abrimos condicional: si el cliente mandó un slot ("primary", "secondary", "melee", "grenade")
            if (typeof msg.slot === "string" && SLOTS_ARMAS_VALIDOS.includes(msg.slot)) {
              const idEnSlot = player.loadout[msg.slot];
              if (idEnSlot) {
                armaObjetivo = CATALOGO_ARMAS_SERVIDOR[idEnSlot] || null;
              } // Cerramos condicional de slot ocupado
            } else if (typeof msg.weapon === "string") {
              // Si mandó un ID de arma directo, validamos catálogo y nivel y la guardamos en su slot
              const candidata = CATALOGO_ARMAS_SERVIDOR[msg.weapon];
              if (candidata && player.level >= candidata.minLevel) {
                const slotCandidata = SLOTS_ARMAS_VALIDOS.includes(candidata.slot) ? candidata.slot : "primary";
                player.loadout[slotCandidata] = candidata.id;
                armaObjetivo = candidata;
              } // Cerramos condicional de candidata válida
            } // Cerramos condicional de selección por slot o por ID

            // Abrimos condicional: si encontramos un arma válida y distinta a la actual, sincronizamos el cambio
            if (armaObjetivo && player.weapon !== armaObjetivo.id) {
              player.weapon = armaObjetivo.id;

              // Abrimos el contenedor objeto paqueteCambioArma para sincronizar a toda la sala
              const paqueteCambioArma = {
                type: "weapon_switch",
                id: player.id,
                weapon: player.weapon,
                slot: armaObjetivo.slot
              }; // Cerramos el contenedor objeto paqueteCambioArma

              this.broadcast(paqueteCambioArma);
            } // Cerramos condicional de emisión de weapon_switch
          } // Cerramos condicional de validación de Humano vivo
          return;
        } // Cerramos condicional 'weapon_switch'

        // Abrimos condicional 'select_class': guarda la clase de Humano o Zombie elegida para el jugador
        if (msg.type === "select_class") {
          // Abrimos condicional: elección de clase humana
          if (msg.team === "human" && typeof msg.classId === "string") {
            const claseH = CLASES_HUMANOS_SERVIDOR[msg.classId];
            // Abrimos condicional: verificamos existencia y nivel requerido
            if (claseH && player.level >= claseH.minLevel) {
              player.humanClass = claseH.id;
              player.humanModel = claseH.modelId;

              // Abrimos el contenedor objeto confirmacionClaseH
              const confirmacionClaseH = {
                type: "class_selected",
                id: player.id,
                team: "human",
                classId: claseH.id,
                modelId: claseH.modelId
              }; // Cerramos el contenedor objeto confirmacionClaseH

              this.broadcast(confirmacionClaseH);
            } // Cerramos condicional de validación de clase humana
          } else if (msg.team === "zombie" && typeof msg.classId === "string") {
            const claseZ = CLASES_ZOMBIES_SERVIDOR[msg.classId];
            // Abrimos condicional: verificamos existencia y nivel requerido
            if (claseZ && player.level >= claseZ.minLevel) {
              player.zombieClass = claseZ.id;
              player.zombieModel = claseZ.modelId;

              // Abrimos el contenedor objeto confirmacionClaseZ
              const confirmacionClaseZ = {
                type: "class_selected",
                id: player.id,
                team: "zombie",
                classId: claseZ.id,
                modelId: claseZ.modelId
              }; // Cerramos el contenedor objeto confirmacionClaseZ

              this.broadcast(confirmacionClaseZ);
            } // Cerramos condicional de validación de clase zombie
          } // Cerramos condicional de equipo en select_class
          return;
        } // Cerramos condicional 'select_class'

        // Abrimos condicional 'weapon_fire': reenvía la animación de disparo de un Humano vivo al resto
        if (msg.type === "weapon_fire") {
          // Abrimos condicional: validamos que sea Humano y esté vivo
          if (!player.isZombie && player.alive) {
            const armaUsada = obtenerArmaServidor(player.weapon || msg.weapon);
            // Abrimos el contenedor objeto paqueteDisparoVisual
            const paqueteDisparoVisual = {
              type: "weapon_fire",
              id: player.id,
              weapon: armaUsada.id
            }; // Cerramos el contenedor objeto paqueteDisparoVisual

            this.broadcast(paqueteDisparoVisual, server);
          } // Cerramos condicional de validación de Humano vivo
          return;
        } // Cerramos condicional 'weapon_fire'

        // Abrimos condicional 'weapon_reload': reenvía la animación de recarga de un Humano vivo al resto
        if (msg.type === "weapon_reload") {
          // Abrimos condicional: validamos que sea Humano y esté vivo
          if (!player.isZombie && player.alive) {
            const armaUsada = obtenerArmaServidor(player.weapon || msg.weapon);
            // Abrimos el contenedor objeto paqueteRecargaVisual
            const paqueteRecargaVisual = {
              type: "weapon_reload",
              id: player.id,
              weapon: armaUsada.id
            }; // Cerramos el contenedor objeto paqueteRecargaVisual

            this.broadcast(paqueteRecargaVisual, server);
          } // Cerramos condicional de validación de Humano vivo
          return;
        } // Cerramos condicional 'weapon_reload'

        // Abrimos condicional 'shoot_hit': valida impacto de bala de un Humano contra un Zombie
        if (msg.type === "shoot_hit") {
          if (this.roundState !== "PLAYING" || player.isZombie || !player.alive) return;
          const victima = this.buscarJugadorPorId(msg.targetId);
          if (!victima || !victima.alive || !victima.isZombie) return;

          // Calculamos el daño desde el catálogo usando el arma equipada actualmente en mano por el atacante
          const armaAtacante = obtenerArmaServidor(player.weapon);
          const esCabeza = !!msg.isHeadshot;
          const danio = esCabeza ? armaAtacante.headshotDamage : armaAtacante.damage;
          victima.hp = Math.max(0, victima.hp - danio);

          // Abrimos el contenedor objeto paqueteDanio
          const paqueteDanio = {
            type: "damage",
            attackerId: player.id,
            targetId: victima.id,
            weapon: armaAtacante.id,
            hp: victima.hp,
            dmg: danio,
            isHeadshot: esCabeza,
            dx: Number(msg.dx) || 0,
            dy: Number(msg.dy) || 0,
            dz: Number(msg.dz) || 0
          }; // Cerramos el contenedor objeto paqueteDanio

          this.broadcast(paqueteDanio);

          player.comboDamage += danio;
          player.comboHits++;
          player.comboEndTime = Date.now() + COMBO_WINDOW_MS;

          // Abrimos el contenedor objeto paqueteCombo enviado solo al atacante
          const paqueteCombo = {
            type: "combo_update",
            damage: player.comboDamage,
            hits: player.comboHits,
            apEstimados: Math.floor(player.comboDamage / DAMAGE_PER_AP)
          }; // Cerramos el contenedor objeto paqueteCombo

          server.send(JSON.stringify(paqueteCombo));

          // Abrimos condicional: si la vida del Zombie llegó a 0, procesamos la eliminación
          if (victima.hp <= 0) {
            victima.alive = false;

            // Abrimos el contenedor objeto paqueteMuerte
            const paqueteMuerte = {
              type: "player_kill",
              id: victima.id,
              killerId: player.id,
              weapon: armaAtacante.id,
              isHeadshot: esCabeza
            }; // Cerramos el contenedor objeto paqueteMuerte

            this.broadcast(paqueteMuerte);
            this.cerrarComboJugador(server, player);
            this.otorgarRecompensa(server, player, AP_KILL_BONUS, "ZOMBIE ELIMINADO");
            console.log(`[KILL] Humano #${player.id} eliminó al Zombie #${victima.id} con ${armaAtacante.id}${esCabeza ? " (HEADSHOT)" : ""}`);
            this.verificarFinDeRonda();
          } // Cerramos condicional de muerte de Zombie
          return;
        } // Cerramos condicional 'shoot_hit'

        // Abrimos condicional 'zombie_swing': reenvía el zarpazo de un Zombie vivo para animación y sonido 3D
        if (msg.type === "zombie_swing") {
          // Abrimos condicional: validamos que sea Zombie y esté vivo
          if (player.isZombie && player.alive) {
            // Abrimos el contenedor objeto paqueteSwing
            const paqueteSwing = {
              type: "zombie_swing",
              id: player.id
            }; // Cerramos el contenedor objeto paqueteSwing

            this.broadcast(paqueteSwing, server);
          } // Cerramos condicional de validación de Zombie vivo
          return;
        } // Cerramos condicional 'zombie_swing'

        // Abrimos condicional 'zombie_claw': valida alcance de garra e infecta a un Humano
        if (msg.type === "zombie_claw") {
          if (this.roundState !== "PLAYING" || !player.isZombie || !player.alive) return;
          const victima = this.buscarJugadorPorId(msg.targetId);
          if (!victima || !victima.alive || victima.isZombie) return;

          const claseAtacanteZ = obtenerClaseZombie(player.zombieClass);
          const distancia = Math.hypot(
            player.x - victima.x,
            player.y - victima.y,
            player.z - victima.z
          );

          // Abrimos condicional: validamos la distancia contra el alcance de garra de la clase del Zombie atacante
          if (distancia <= claseAtacanteZ.clawRange) {
            const claseVictimaZ = obtenerClaseZombie(victima.zombieClass);
            victima.isZombie = true;
            victima.hp = claseVictimaZ.infectedHp;
            victima.zombieClass = claseVictimaZ.id;
            victima.zombieModel = claseVictimaZ.modelId;

            // Abrimos el contenedor objeto paqueteContagio
            const paqueteContagio = {
              type: "infect",
              id: victima.id,
              attackerId: player.id,
              hp: victima.hp,
              zombieClass: victima.zombieClass,
              zombieModel: victima.zombieModel,
              isFirstZombie: false,
              seconds: this.roundTimer
            }; // Cerramos el contenedor objeto paqueteContagio

            this.broadcast(paqueteContagio);
            this.otorgarRecompensa(server, player, AP_INFECT_BONUS, "HUMANO INFECTADO");
            console.log(`[INFECT] Zombie #${player.id} infectó al Humano #${victima.id} (dist: ${distancia.toFixed(2)}m)`);
            this.verificarFinDeRonda();
          } // Cerramos condicional de alcance válido de garra
          return;
        } // Cerramos condicional 'zombie_claw'
      } catch (err) {
        console.error(`[ERROR] Paquete inválido del jugador ID ${player.id}:`, err.message, "| Crudo:", event.data);
      } // Cerramos bloque try/catch de procesamiento de mensajes
    }); // Cerramos el listener 'message' del WebSocket

    // Abrimos el listener 'close' que limpia al jugador al desconectarse
    server.addEventListener("close", () => {
      this.players.delete(server);

      // Abrimos el contenedor objeto paqueteLeave
      const paqueteLeave = {
        type: "leave",
        id: player.id
      }; // Cerramos el contenedor objeto paqueteLeave

      this.broadcast(paqueteLeave);
      console.log(`[LEAVE] Jugador ID ${player.id} desconectado. Restantes: ${this.players.size}/${MAX_PLAYERS}`);

      // Abrimos condicional: detenemos el reloj si quedó vacía o verificamos fin de ronda si estaba jugando
      if (this.players.size === 0) {
        this.detenerRelojSala();
      } else if (this.roundState === "PLAYING") {
        this.verificarFinDeRonda();
      } // Cerramos condicional de limpieza post-desconexión
    }); // Cerramos el listener 'close' del WebSocket

    return new Response(null, { status: 101, webSocket: client });
  } // Cerramos el método fetch

  // Abrimos el método broadcast para enviar un JSON a todos los clientes (menos excludeSocket)
  broadcast(data, excludeSocket = null) {
    const payload = JSON.stringify(data);
    // Abrimos bucle sobre todos los sockets conectados en la sala
    for (const socket of this.players.keys()) {
      if (socket === excludeSocket) continue;
      // Abrimos bloque try para evitar que un socket caído corte el envío al resto
      try {
        socket.send(payload);
      } catch (e) {
        // Ignoramos errores de socket cerrado
      } // Cerramos bloque try/catch de envío individual
    } // Cerramos bucle de broadcast
  } // Cerramos el método broadcast
} // Cerramos la clase DurableObject ZombieRoom

// Abrimos el objeto default exportado con el manejador fetch principal del Worker
export default {
  // Abrimos la función fetch principal que enruta cada conexión a la sala Durable Object correspondiente
  async fetch(request, env) {
    const url = new URL(request.url);
    const roomName = url.searchParams.get("room") || "principal";
    const id = env.ZOMBIE_ROOM.idFromName(roomName);
    const room = env.ZOMBIE_ROOM.get(id);
    return room.fetch(request);
  } // Cerramos la función fetch principal del Worker
}; // Cerramos el objeto default exportado
