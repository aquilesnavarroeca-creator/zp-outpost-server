// src/modes/infection.js — Lógica del modo Infección (simple y múltiple escalada)
import { ROLES, CONFIG_MODOS, calcularCantidadZombiesIniciales } from "../config.js";

// Abrimos el contenedor objeto modoInfection con los hooks estándar de un modo de juego
export const modoInfection = {
  id: CONFIG_MODOS.infection.id,
  config: CONFIG_MODOS.infection,

  // Abrimos método iniciar: elige 1, 2 o 3 Zombies iniciales según los jugadores activos (dejando al menos 1 Humano)
  iniciar(room, jugadoresActivos) {
    // Copiamos la lista para sortear sin modificar el array original ni repetir jugadores
    const pool = [...jugadoresActivos];
    const cantidadDeseada = calcularCantidadZombiesIniciales(pool.length);
    const cantidadZombies = Math.min(cantidadDeseada, Math.max(1, pool.length - 1));

    // Abrimos bucle for: seleccionamos y convertimos a cada Primer Zombie sorteado
    for (let i = 0; i < cantidadZombies; i++) {
      const idx = Math.floor(Math.random() * pool.length);
      const elegido = pool.splice(idx, 1)[0];
      if (!elegido) continue;

      room.aplicarRolJugador(elegido, ROLES.ZOMBIE, { isFirstZombie: true });

      // Abrimos el contenedor objeto paqueteInfeccion
      const paqueteInfeccion = {
        type: "infect",
        id: elegido.id,
        attackerId: null,
        role: elegido.role,
        isZombie: true,
        hp: elegido.hp,
        stats: elegido.stats,
        zombieClass: elegido.zombieClass,
        zombieModel: elegido.zombieModel,
        isFirstZombie: true,
        seconds: room.roundTimer
      }; // Cerramos el contenedor objeto paqueteInfeccion

      room.broadcast(paqueteInfeccion);
      console.log(`[INFECTION] Primer Zombie #${i + 1}: ID ${elegido.id} (${elegido.hp} HP)`);
    } // Cerramos bucle for de selección de zombies iniciales
  }, // Cerramos método iniciar

  // Abrimos método alDesconectarUltimoZombie: elige un reemplazo al azar si quedan al menos 2 humanos vivos
  alDesconectarUltimoZombie(room, candidatosHumanos) {
    // Abrimos condicional: si no quedan al menos 2 humanos para continuar la partida, no reemplazamos
    if (!Array.isArray(candidatosHumanos) || candidatosHumanos.length < 2) {
      return false;
    } // Cerramos condicional de mínimo de candidatos

    const elegido = candidatosHumanos[Math.floor(Math.random() * candidatosHumanos.length)];
    room.aplicarRolJugador(elegido, ROLES.ZOMBIE, { isFirstZombie: true });

    // Abrimos el contenedor objeto paqueteReemplazo
    const paqueteReemplazo = {
      type: "infect",
      id: elegido.id,
      attackerId: null,
      role: elegido.role,
      isZombie: true,
      hp: elegido.hp,
      stats: elegido.stats,
      zombieClass: elegido.zombieClass,
      zombieModel: elegido.zombieModel,
      isFirstZombie: false,
      isReplacement: true,
      seconds: room.roundTimer
    }; // Cerramos el contenedor objeto paqueteReemplazo

    room.broadcast(paqueteReemplazo);
    console.log(`[INFECTION] Se fue el único Zombie. Reemplazo elegido: ID ${elegido.id}`);
    return true;
  } // Cerramos método alDesconectarUltimoZombie
}; // Cerramos el contenedor objeto modoInfection
