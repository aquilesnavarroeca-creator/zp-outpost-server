// src/config.js — Configuración del servidor: sala, modos y cálculo de stats.
// Roles, armas y clases se definen en public/compartido/reglas.js (compartido con el cliente).

// === INICIO: Constantes globales de sala y progresión ===
// Abrimos el contenedor objeto CONFIG_SALA con los tiempos y reglas globales de la sala
export const CONFIG_SALA = {
  maxPlayers: 32,
  minPlayersToStart: 2,
  cantidadBots: 20,        // Bots del servidor (Humanos/Zombies/Nemesis). 0 = sin bots. Juegan en zm_outpost
  prepSeconds: 10,
  roundSeconds: 120,
  roundEndPauseSeconds: 5,
  respawnCutoffSeconds: 15, // En los últimos 15s no se disparan nuevos respawns de zombies
  upgradesPersistSession: true, // true = las mejoras duran toda la sesión; false = se reinician por ronda
  comboWindowMs: 3500,
  damagePerAp: 200,
  apKillBonus: 3,
  apInfectBonus: 2,
  xpPerLevelBase: 10
}; // Cerramos el contenedor objeto CONFIG_SALA
// === FIN: Constantes globales de sala y progresión ===

// === INICIO: Roles, armas y clases (vienen del archivo compartido con el cliente) ===
// La definición real vive en public/compartido/reglas.js: el cliente descarga ESE MISMO archivo desde el Worker.
import {
  ROLES,
  STATS_BASE_POR_ROL,
  esRolZombie,
  esRolHumano,
  SLOTS_ARMAS_VALIDOS,
  ETIQUETAS_SLOT,
  CATALOGO_ARMAS,
  CLASES_HUMANOS,
  CLASES_ZOMBIES,
  ARMA_DEFAULT_ID,
  CLASE_HUMANO_DEFAULT_ID,
  CLASE_ZOMBIE_DEFAULT_ID,
  obtenerArma,
  obtenerClaseHumana,
  obtenerClaseZombie,
  crearLoadoutInicial,
  obtenerArmaActivaDeLoadout,
  obtenerArmaDeRol,
  rolPuedeUsarArma,
  CONFIG_MUNICION,
  CONFIG_GRANADAS,
  CONFIG_BAZOOKA_NEMESIS,
  metidoEnCampo,
  protegidoPorCampo,
  cruceConCampo
} from "../public/compartido/reglas.js";

// Reexportamos todo para que el resto del servidor siga importando desde ./config.js
export {
  ROLES,
  STATS_BASE_POR_ROL,
  esRolZombie,
  esRolHumano,
  SLOTS_ARMAS_VALIDOS,
  ETIQUETAS_SLOT,
  ARMA_DEFAULT_ID,
  CLASE_HUMANO_DEFAULT_ID,
  CLASE_ZOMBIE_DEFAULT_ID,
  obtenerClaseHumana,
  obtenerClaseZombie,
  crearLoadoutInicial,
  obtenerArmaActivaDeLoadout,
  obtenerArmaDeRol,
  rolPuedeUsarArma,
  CONFIG_MUNICION,
  CONFIG_GRANADAS,
  CONFIG_BAZOOKA_NEMESIS,
  metidoEnCampo,
  protegidoPorCampo,
  cruceConCampo
};

// Alias con los nombres que ya usaba el servidor (apuntan a los mismos objetos compartidos)
export const CATALOGO_ARMAS_SERVIDOR = CATALOGO_ARMAS;
export const CLASES_HUMANOS_SERVIDOR = CLASES_HUMANOS;
export const CLASES_ZOMBIES_SERVIDOR = CLASES_ZOMBIES;
export const obtenerArmaServidor = obtenerArma;
// === FIN: Roles, armas y clases ===

// === INICIO: Configuración de Modos de Juego ===

// Cuántas rondas son especiales (0.35 = 35 de cada 100); el resto son de Infección. Los modos especiales se reparten este número en partes
// iguales: si se agrega uno nuevo, entra acá adentro y no le saca lugar a la Infección
export const PROBABILIDAD_RONDA_ESPECIAL = 0.35;

// Abrimos el contenedor objeto CONFIG_MODOS con las reglas y los mínimos de cada modo
export const CONFIG_MODOS = {
  // Abrimos contenedor objeto del modo Infección (modo base por defecto)
  infection: {
    id: "infection",
    nombre: "INFECCIÓN",
    minPlayers: 2,
    lateJoinRole: ROLES.SPECTATOR,
    respawnZombies: true,
    respawnDelaySeconds: 5,
    allowInfection: true,
    replacementZombieRole: ROLES.ZOMBIE,
    winZombiesText: "¡LOS ZOMBIES INFECTARON A TODOS!",
    winHumansText: "¡LOS HUMANOS ELIMINARON LA PLAGA!"
  }, // Cerramos contenedor objeto infection

  // Abrimos contenedor objeto del modo Nemesis (1 Nemesis vs todos Humanos, sin respawn ni entrada tardía)
  nemesis: {
    id: "nemesis",
    nombre: "NEMESIS",
    minPlayers: 6, // los bots cuentan
    lateJoinRole: ROLES.SPECTATOR,
    respawnZombies: false,
    respawnDelaySeconds: 0,
    allowInfection: false,
    replacementZombieRole: ROLES.NEMESIS,
    nemesisCruzaCampo: true, // en su ronda el Nemesis atraviesa los campos de fuerza como si no estuvieran
    winZombiesText: "¡EL NEMESIS ELIMINÓ A TODOS LOS HUMANOS!",
    winHumansText: "¡LOS HUMANOS DERROTARON AL NEMESIS!"
  }, // Cerramos contenedor objeto nemesis

  // Abrimos contenedor objeto del modo Survivor (1 Humano con la M249 vs todos los demás convertidos en Zombies, sin respawn)
  survivor: {
    id: "survivor",
    nombre: "SURVIVOR",
    minPlayers: 6, // los bots cuentan
    lateJoinRole: ROLES.SPECTATOR,
    respawnZombies: false,
    respawnDelaySeconds: 0,
    allowInfection: false,
    replacementZombieRole: ROLES.ZOMBIE,
    winZombiesText: "¡LOS ZOMBIES ACABARON CON EL SURVIVOR!",
    winHumansText: "¡EL SURVIVOR ELIMINÓ A TODOS LOS ZOMBIES!",
    winTimeText: "¡EL SURVIVOR AGUANTÓ HASTA EL FINAL!"
  }, // Cerramos contenedor objeto survivor

  // Abrimos contenedor objeto del modo Armageddon (media sala de Nemesis vs media sala de Survivors, con apagón total y sin respawn)
  armageddon: {
    id: "armageddon",
    nombre: "ARMAGEDDON",
    minPlayers: 8, // los bots cuentan
    lateJoinRole: ROLES.SPECTATOR,
    respawnZombies: false,
    respawnDelaySeconds: 0,
    allowInfection: false,
    replacementZombieRole: ROLES.NEMESIS,
    bazookaInicialSeg: 5, // las bazookas arrancan descargadas: primero se corta la luz (2,6 s) y los bandos se separan
    parteConCampo: 0.15, // cuántos de los Survivors reciben la granada Campo de Fuerza (15 de cada 100, al azar; al menos uno)
    winZombiesText: "¡LOS NEMESIS ACABARON CON TODOS LOS SURVIVORS!",
    winHumansText: "¡LOS SURVIVORS ELIMINARON A TODOS LOS NEMESIS!"
  }, // Cerramos contenedor objeto armageddon

  // Abrimos contenedor objeto del modo Swarm (reservado para futuro)
  swarm: {
    id: "swarm",
    nombre: "SWARM",
    minPlayers: 4,
    lateJoinRole: ROLES.SPECTATOR,
    respawnZombies: true,
    respawnDelaySeconds: 5,
    allowInfection: false,
    replacementZombieRole: ROLES.ZOMBIE,
    winZombiesText: "¡LOS ZOMBIES ARRASARON EN SWARM!",
    winHumansText: "¡LOS HUMANOS RESISTIERON EL ENJAMBRE!"
  } // Cerramos contenedor objeto swarm
}; // Cerramos el contenedor objeto CONFIG_MODOS

// Abrimos la función auxiliar que devuelve la configuración del modo activo con respaldo seguro a infection
export function obtenerConfigModo(modeId) {
  return (typeof modeId === "string" && Object.prototype.hasOwnProperty.call(CONFIG_MODOS, modeId))
    ? CONFIG_MODOS[modeId]
    : CONFIG_MODOS.infection;
} // Cerramos la función auxiliar obtenerConfigModo

// Abrimos la función auxiliar que calcula cuántos zombies iniciales tocan según la cantidad de jugadores
export function calcularCantidadZombiesIniciales(totalJugadores) {
  // Abrimos condicional: 1 hasta 9 jugadores, 2 de 10 a 19, 3 de 20 a 32
  if (totalJugadores >= 20) {
    return 3;
  } else if (totalJugadores >= 10) {
    return 2;
  } // Cerramos condicional de escalado de zombies iniciales
  return 1;
} // Cerramos la función auxiliar calcularCantidadZombiesIniciales

// === FIN: Configuración de Modos de Juego ===

// === INICIO: Cálculo de stats finales por jugador ===

// Abrimos la función central que calcula las stats finales de un jugador sumando rol + clase + mejoras
export function calcularStatsJugador(player, opciones = {}) {
  const rol = player.role || ROLES.HUMAN;
  const baseRol = STATS_BASE_POR_ROL[rol] || STATS_BASE_POR_ROL[ROLES.HUMAN];
  const mejoras = player.upgrades || {};

  // Inicializamos las stats finales partiendo de la tabla del rol
  let maxHp = 100;
  let speedMult = baseRol.speedMult;
  let gravityMult = baseRol.gravityMult;
  let knockbackMult = baseRol.knockbackMult;
  let damageMult = baseRol.damageMult;
  let clawRange = baseRol.clawRange;
  let clawDamage = baseRol.clawDamage;
  let maxArmorHits = 0;
  let regenPerSec = 0;

  // Abrimos condicional: calculamos vida y multiplicadores combinando con la clase correspondiente al rol
  if (rol === ROLES.HUMAN) {
    const claseH = obtenerClaseHumana(player.humanClass);
    maxHp = claseH.hp + (mejoras.humanHp || 0) * 20;
    speedMult *= (claseH.speedMult || 1.0) * (1 + (mejoras.humanSpeed || 0) * 0.04);
    gravityMult *= (claseH.gravityMult || 1.0) * Math.max(0.75, 1 - (mejoras.humanGravity || 0) * 0.05);
    damageMult *= (1 + (mejoras.humanDamage || 0) * 0.10);
    // El chaleco humano protege por cantidad de golpes (nivel 0..3 = 0..3 zarpazos absorbidos)
    maxArmorHits = Math.min(3, Math.max(0, mejoras.humanArmor || 0));
  } else if (rol === ROLES.ZOMBIE) {
    const claseZ = obtenerClaseZombie(player.zombieClass);
    const esPrimero = Boolean(opciones.isFirstZombie);
    maxHp = (esPrimero ? claseZ.firstZombieHp : claseZ.infectedHp) + (mejoras.zombieHp || 0) * 150;
    clawRange = claseZ.clawRange + (mejoras.zombieClaw || 0) * 0.15;
    speedMult *= (claseZ.speedMult || 1.0) * (1 + (mejoras.zombieSpeed || 0) * 0.04);
    gravityMult *= (claseZ.gravityMult || 1.0) * Math.max(0.70, 1 - (mejoras.zombieGravity || 0) * 0.05);
    knockbackMult *= (claseZ.knockbackMult || 1.0) * Math.max(0.45, 1 - (mejoras.zombieKnockback || 0) * 0.12);
    // Regeneración: la mejora comprada (15 por nivel) + la propia de la clase (Enfermera: 1,5% de su vida inicial)
    regenPerSec = (mejoras.zombieRegen || 0) * 15 + maxHp * (claseZ.regenPct || 0);
  } else if (rol === ROLES.NEMESIS) {
    const humanosPresentes = Math.max(1, opciones.humanCount || 1);
    maxHp = baseRol.baseHp + humanosPresentes * baseRol.hpPerHuman;
  } else if (rol === ROLES.SURVIVOR) {
    const zombiesPresentes = Math.max(1, opciones.zombieCount || 1);
    maxHp = baseRol.baseHp + zombiesPresentes * baseRol.hpPerZombie;
  } // Cerramos condicional de cálculo de stats por rol

  // Abrimos el contenedor objeto statsFinales que se envía al cliente y se usa para validar en el servidor
  const statsFinales = {
    maxHp,
    speedMult: Number(speedMult.toFixed(3)),
    gravityMult: Number(gravityMult.toFixed(3)),
    knockbackMult: Number(knockbackMult.toFixed(3)),
    damageMult: Number(damageMult.toFixed(3)),
    clawRange: Number(clawRange.toFixed(2)),
    clawDamage,
    maxArmorHits,
    regenPerSec: Number(regenPerSec.toFixed(2)),
    canInfect: baseRol.canInfect,
    ignoreArmor: baseRol.ignoreArmor,
    hasWeapon: baseRol.hasWeapon
  }; // Cerramos el contenedor objeto statsFinales

  return statsFinales;
} // Cerramos la función calcularStatsJugador

// === FIN: Cálculo de stats finales por jugador ===
