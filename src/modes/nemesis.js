// src/modes/nemesis.js — Lógica del modo Nemesis (1 Jefe vs todos los Humanos)
import { ROLES, CONFIG_MODOS } from "../config.js";

// Abrimos el contenedor objeto modoNemesis con los hooks estándar de un modo de juego
export const modoNemesis = {
  id: CONFIG_MODOS.nemesis.id,
  config: CONFIG_MODOS.nemesis,

  // Abrimos método iniciar: elige un jugador al azar como Nemesis y escala su vida según los humanos presentes
  iniciar(room, jugadoresActivos) {
    const idx = Math.floor(Math.random() * jugadoresActivos.length);
    const nemesis = jugadoresActivos[idx];
    // Abrimos condicional: si !nemesis
    if (!nemesis) {
      return;
    } // Cerramos condicional de seguridad

    const cantidadHumanos = Math.max(1, jugadoresActivos.length - 1);
    room.aplicarRolJugador(nemesis, ROLES.NEMESIS, { humanCount: cantidadHumanos });

    // Abrimos el contenedor objeto paqueteNemesis (usa type "infect" con role "nemesis")
    const paqueteNemesis = {
      type: "infect",
      id: nemesis.id,
      attackerId: null,
      role: nemesis.role,
      isZombie: true,
      hp: nemesis.hp,
      stats: nemesis.stats,
      zombieClass: nemesis.zombieClass,
      zombieModel: nemesis.zombieModel,
      isFirstZombie: true,
      seconds: room.roundTimer
    }; // Cerramos el contenedor objeto paqueteNemesis

    room.broadcast(paqueteNemesis);
    console.log(`[NEMESIS] Nemesis elegido: ID ${nemesis.id} (${nemesis.hp} HP vs ${cantidadHumanos} humanos)`);
  }, // Cerramos método iniciar

  // Abrimos método alDesconectarUltimoZombie: si el Nemesis abandona y quedan >= 2 humanos, designa un nuevo Nemesis
  alDesconectarUltimoZombie(room, candidatosHumanos) {
    // Abrimos condicional: si quedan menos de 2 humanos, se cierra la ronda
    if (!Array.isArray(candidatosHumanos) || candidatosHumanos.length < 2) {
      return false;
    } // Cerramos condicional de mínimo de candidatos

    const elegido = candidatosHumanos[Math.floor(Math.random() * candidatosHumanos.length)];
    const cantidadHumanos = Math.max(1, candidatosHumanos.length - 1);
    room.aplicarRolJugador(elegido, ROLES.NEMESIS, { humanCount: cantidadHumanos });

    // Abrimos el contenedor objeto paqueteReemplazoNemesis
    const paqueteReemplazoNemesis = {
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
    }; // Cerramos el contenedor objeto paqueteReemplazoNemesis

    room.broadcast(paqueteReemplazoNemesis);
    console.log(`[NEMESIS] Se fue el Nemesis. Nuevo Nemesis: ID ${elegido.id} (${elegido.hp} HP)`);
    return true;
  } // Cerramos método alDesconectarUltimoZombie
}; // Cerramos el contenedor objeto modoNemesis
