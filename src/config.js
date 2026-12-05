// src/config.js — Configuración compartida de sala, roles, stats, catálogos y modos

// === INICIO: Constantes globales de sala y progresión ===
// Abrimos el contenedor objeto CONFIG_SALA con los tiempos y reglas globales de la sala
export const CONFIG_SALA = {
  maxPlayers: 32,
  minPlayersToStart: 2,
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

// === INICIO: Definición de Roles y Bandos ===

// Abrimos el contenedor objeto ROLES con todos los roles válidos del juego
export const ROLES = {
  HUMAN: "human",
  ZOMBIE: "zombie",
  NEMESIS: "nemesis",
  SURVIVOR: "survivor",
  SPECTATOR: "spectator"
}; // Cerramos el contenedor objeto ROLES

// Abrimos el contenedor objeto STATS_BASE_POR_ROL con multiplicadores físicos y reglas de combate de cada rol
export const STATS_BASE_POR_ROL = {
  // Abrimos contenedor objeto de stats base para Humano común
  [ROLES.HUMAN]: {
    team: "humans",
    speedMult: 1.0,
    gravityMult: 1.0,
    knockbackMult: 1.0,
    damageMult: 1.0,
    clawRange: 0,
    clawDamage: 0,
    canInfect: false,
    ignoreArmor: false,
    hasWeapon: true
  }, // Cerramos contenedor objeto human

  // Abrimos contenedor objeto de stats base para Zombie común
  [ROLES.ZOMBIE]: {
    team: "zombies",
    speedMult: 1.05,
    gravityMult: 0.92,
    knockbackMult: 1.0,
    damageMult: 1.0,
    clawRange: 3.5,
    clawDamage: 0,
    canInfect: true,
    ignoreArmor: false,
    hasWeapon: false
  }, // Cerramos contenedor objeto zombie

  // Abrimos contenedor objeto de stats base para Nemesis (rápido, poca gravedad, tanque y mata de golpe)
  [ROLES.NEMESIS]: {
    team: "zombies",
    speedMult: 1.25,
    gravityMult: 0.60,
    knockbackMult: 0.25,
    damageMult: 1.0,
    baseHp: 4000,
    hpPerHuman: 500,
    clawRange: 3.8,
    clawDamage: 250,
    canInfect: false,
    ignoreArmor: true,
    hasWeapon: false,
    modelId: "zombie_sourceout"
  }, // Cerramos contenedor objeto nemesis

  // Abrimos contenedor objeto de stats base para Survivor (inmune a infección, arma potenciada)
  [ROLES.SURVIVOR]: {
    team: "humans",
    speedMult: 1.15,
    gravityMult: 0.90,
    knockbackMult: 0.70,
    damageMult: 1.6,
    baseHp: 600,
    clawRange: 0,
    clawDamage: 0,
    canInfect: false,
    ignoreArmor: false,
    hasWeapon: true
  }, // Cerramos contenedor objeto survivor

  // Abrimos contenedor objeto de stats base para Espectador
  [ROLES.SPECTATOR]: {
    team: "spectator",
    speedMult: 1.0,
    gravityMult: 1.0,
    knockbackMult: 0,
    damageMult: 0,
    clawRange: 0,
    clawDamage: 0,
    canInfect: false,
    ignoreArmor: false,
    hasWeapon: false
  } // Cerramos contenedor objeto spectator
}; // Cerramos el contenedor objeto STATS_BASE_POR_ROL

// Abrimos la función auxiliar que indica si un rol pertenece al bando Zombie (zombie o nemesis)
export function esRolZombie(rol) {
  return rol === ROLES.ZOMBIE || rol === ROLES.NEMESIS;
} // Cerramos la función auxiliar esRolZombie

// Abrimos la función auxiliar que indica si un rol pertenece al bando Humano (human o survivor)
export function esRolHumano(rol) {
  return rol === ROLES.HUMAN || rol === ROLES.SURVIVOR;
} // Cerramos la función auxiliar esRolHumano

// === FIN: Definición de Roles y Bandos ===

// === INICIO: Configuración de Modos de Juego ===

// Abrimos el contenedor objeto CONFIG_MODOS con las reglas, mínimos y probabilidades de cada modo
export const CONFIG_MODOS = {
  // Abrimos contenedor objeto del modo Infección (modo base por defecto)
  infection: {
    id: "infection",
    nombre: "INFECCIÓN",
    minPlayers: 2,
    chance: 1.0,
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
    minPlayers: 6,
    chance: 0.25, // 25% de probabilidad cuando hay 6 o más jugadores (se puede forzar con 2 para pruebas)
    lateJoinRole: ROLES.SPECTATOR,
    respawnZombies: false,
    respawnDelaySeconds: 0,
    allowInfection: false,
    replacementZombieRole: ROLES.NEMESIS,
    winZombiesText: "¡EL NEMESIS ELIMINÓ A TODOS LOS HUMANOS!",
    winHumansText: "¡LOS HUMANOS DERROTARON AL NEMESIS!"
  }, // Cerramos contenedor objeto nemesis

  // Abrimos contenedor objeto del modo Swarm (reservado para futuro)
  swarm: {
    id: "swarm",
    nombre: "SWARM",
    minPlayers: 4,
    chance: 0,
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
  return CONFIG_MODOS[modeId] || CONFIG_MODOS.infection;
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

// === INICIO: Catálogos escalables (Armas por Slot, Clases Humanas y Clases Zombies) ===

// Abrimos el contenedor array con los slots válidos que puede llevar un Humano simultáneamente
export const SLOTS_ARMAS_VALIDOS = ["primary", "secondary", "melee", "grenade"];
// Cerramos el contenedor array SLOTS_ARMAS_VALIDOS

// Abrimos el contenedor objeto CATALOGO_ARMAS_SERVIDOR
export const CATALOGO_ARMAS_SERVIDOR = {
  // Abrimos el contenedor objeto del rifle inicial MK-7 Carbine (slot primario)
  mk7_carbine: {
    id: "mk7_carbine",
    nombre: "MK-7 CARBINE",
    slot: "primary",
    familiaAnim: "carbine",
    damage: 45,
    headshotDamage: 95,
    magSize: 30,
    resMax: 180,
    fireRate: 0.082,
    reloadTime: 2.3,
    auto: true,
    calibre: "AUTO · 5.56",
    minLevel: 1
  }, // Cerramos el contenedor objeto mk7_carbine

  // Abrimos el contenedor objeto de la pistola Desert Eagle (slot secundario)
  deagle: {
    id: "deagle",
    nombre: "DESERT EAGLE",
    slot: "secondary",
    familiaAnim: "onehanded",
    damage: 65,
    headshotDamage: 155,
    magSize: 7,
    resMax: 35,
    fireRate: 0.225,
    reloadTime: 2.2,
    auto: false,
    calibre: "SEMI · .50 AE",
    minLevel: 1
  } // Cerramos el contenedor objeto deagle
}; // Cerramos el contenedor objeto CATALOGO_ARMAS_SERVIDOR

// Abrimos el contenedor objeto CLASES_HUMANOS_SERVIDOR
export const CLASES_HUMANOS_SERVIDOR = {
  // Abrimos el contenedor objeto de la clase humana por defecto
  humano_clasico: {
    id: "humano_clasico",
    nombre: "Soldado Clásico",
    modelId: "Humano1out",
    hp: 100,
    speedMult: 1.0,
    gravityMult: 1.0,
    minLevel: 1
  } // Cerramos el contenedor objeto humano_clasico
}; // Cerramos el contenedor objeto CLASES_HUMANOS_SERVIDOR

// Abrimos el contenedor objeto CLASES_ZOMBIES_SERVIDOR
export const CLASES_ZOMBIES_SERVIDOR = {
  // Abrimos el contenedor objeto de la clase zombie por defecto
  zombie_clasico: {
    id: "zombie_clasico",
    nombre: "Zombie Clásico",
    modelId: "zombie_sourceout",
    firstZombieHp: 2000,
    infectedHp: 1000,
    clawRange: 3.5,
    speedMult: 1.0,
    gravityMult: 1.0,
    knockbackMult: 1.0,
    minLevel: 1
  } // Cerramos el contenedor objeto zombie_clasico
}; // Cerramos el contenedor objeto CLASES_ZOMBIES_SERVIDOR

// Identificadores por defecto usados como respaldo seguro al ingresar por primera vez
export const ARMA_DEFAULT_ID = "mk7_carbine";
export const CLASE_HUMANO_DEFAULT_ID = "humano_clasico";
export const CLASE_ZOMBIE_DEFAULT_ID = "zombie_clasico";

// Abrimos la función auxiliar que devuelve la configuración de un arma válida del catálogo
export function obtenerArmaServidor(armaId) {
  return CATALOGO_ARMAS_SERVIDOR[armaId] || CATALOGO_ARMAS_SERVIDOR[ARMA_DEFAULT_ID];
} // Cerramos la función auxiliar obtenerArmaServidor

// Abrimos la función auxiliar que devuelve la configuración de una clase humana válida del catálogo
export function obtenerClaseHumana(claseId) {
  return CLASES_HUMANOS_SERVIDOR[claseId] || CLASES_HUMANOS_SERVIDOR[CLASE_HUMANO_DEFAULT_ID];
} // Cerramos la función auxiliar obtenerClaseHumana

// Abrimos la función auxiliar que devuelve la configuración de una clase zombie válida del catálogo
export function obtenerClaseZombie(claseId) {
  return CLASES_ZOMBIES_SERVIDOR[claseId] || CLASES_ZOMBIES_SERVIDOR[CLASE_ZOMBIE_DEFAULT_ID];
} // Cerramos la función auxiliar obtenerClaseZombie

// Abrimos la función auxiliar que crea el equipamiento inicial por slots para un jugador nuevo
export function crearLoadoutInicial() {
  // Abrimos el contenedor objeto loadout con un espacio por cada slot disponible
  const loadout = {
    primary: ARMA_DEFAULT_ID,
    secondary: "deagle",
    melee: null,
    grenade: null
  }; // Cerramos el contenedor objeto loadout
  return loadout;
} // Cerramos la función auxiliar crearLoadoutInicial

// Abrimos la función auxiliar que elige qué arma queda en mano al revivir
export function obtenerArmaActivaDeLoadout(loadout) {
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
    regenPerSec = (mejoras.zombieRegen || 0) * 15;
  } else if (rol === ROLES.NEMESIS) {
    const humanosPresentes = Math.max(1, opciones.humanCount || 1);
    maxHp = baseRol.baseHp + humanosPresentes * baseRol.hpPerHuman;
  } else if (rol === ROLES.SURVIVOR) {
    maxHp = baseRol.baseHp;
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
    regenPerSec,
    canInfect: baseRol.canInfect,
    ignoreArmor: baseRol.ignoreArmor,
    hasWeapon: baseRol.hasWeapon
  }; // Cerramos el contenedor objeto statsFinales

  return statsFinales;
} // Cerramos la función calcularStatsJugador

// === FIN: Catálogos escalables ===
