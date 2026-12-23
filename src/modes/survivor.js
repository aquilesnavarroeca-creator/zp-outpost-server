// src/modes/survivor.js — Lógica del modo Survivor (1 Humano con la M249 vs todos los demás convertidos en Zombies)
import { ROLES, CONFIG_MODOS } from "../config.js";

// Abrimos función: convierte a "elegido" en Survivor (con vida según los zombies que enfrenta) y arma el paquete que lo anuncia
function nombrarSurvivor(room, elegido, cantidadZombies, zombies, esReemplazo) {
  room.aplicarRolJugador(elegido, ROLES.SURVIVOR, { zombieCount: cantidadZombies });

  // Abrimos el contenedor objeto paqueteSurvivor: un solo aviso con el Survivor y todos los que pasan a ser zombies
  const paqueteSurvivor = {
    type: "survivor_start",
    id: elegido.id,
    hp: elegido.hp,
    armorHits: elegido.armorHits,
    stats: elegido.stats,
    weapon: elegido.weapon,
    isReplacement: esReemplazo,
    zombies,
    seconds: room.roundTimer
  }; // Cerramos el contenedor objeto paqueteSurvivor

  room.broadcast(paqueteSurvivor);
} // Cerramos función nombrarSurvivor

// Abrimos el contenedor objeto modoSurvivor con los hooks estándar de un modo de juego
export const modoSurvivor = {
  id: CONFIG_MODOS.survivor.id,
  config: CONFIG_MODOS.survivor,

  // Abrimos método iniciar: sortea al Survivor entre todos y convierte al resto en Zombies
  iniciar(room, jugadoresActivos) {
    const survivor = jugadoresActivos[Math.floor(Math.random() * jugadoresActivos.length)];
    if (!survivor) {
      return;
    } // Cerramos condicional de seguridad

    const zombies = [];
    // Abrimos bucle: todos los demás pasan a ser Zombies, con la vida de un infectado (no la del Primer Zombie), y arrancan
    // lejos del Survivor
    for (const p of jugadoresActivos) {
      if (p === survivor) continue;
      room.aplicarRolJugador(p, ROLES.ZOMBIE, { isFirstZombie: false });
      room.bots.ubicarLejosDe(p, survivor);
      zombies.push({
        id: p.id, hp: p.hp, stats: p.stats, zombieClass: p.zombieClass, zombieModel: p.zombieModel,
        x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch, crouch: Boolean(p.crouch)
      });
    } // Cerramos bucle de conversión

    nombrarSurvivor(room, survivor, zombies.length, zombies, false);
    console.log(`[SURVIVOR] Survivor elegido: ID ${survivor.id} (${survivor.hp} HP vs ${zombies.length} zombies)`);
  }, // Cerramos método iniciar

  // Si se desconecta el último zombie no hay a quién convertir: la ronda se cancela
  alDesconectarUltimoZombie() {
    return false;
  },

  // Abrimos método alDesconectarUltimoHumano: si el Survivor abandona y quedan >= 2 zombies vivos, uno toma su lugar
  alDesconectarUltimoHumano(room, candidatosZombies) {
    // Abrimos condicional: si quedan menos de 2 zombies, se cierra la ronda
    if (!Array.isArray(candidatosZombies) || candidatosZombies.length < 2) {
      return false;
    } // Cerramos condicional de mínimo de candidatos

    const elegido = candidatosZombies[Math.floor(Math.random() * candidatosZombies.length)];
    nombrarSurvivor(room, elegido, candidatosZombies.length - 1, [], true);
    console.log(`[SURVIVOR] Se fue el Survivor. Nuevo Survivor: ID ${elegido.id} (${elegido.hp} HP)`);
    return true;
  } // Cerramos método alDesconectarUltimoHumano
}; // Cerramos el contenedor objeto modoSurvivor
