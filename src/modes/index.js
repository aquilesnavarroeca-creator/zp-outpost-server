// src/modes/index.js — Registro central y sorteo de modos de juego
import { PROBABILIDAD_RONDA_ESPECIAL } from "../config.js";
import { modoInfection } from "./infection.js";
import { modoNemesis } from "./nemesis.js";
import { modoSurvivor } from "./survivor.js";
import { modoArmageddon } from "./armageddon.js";

// Abrimos el contenedor objeto REGISTRO_MODOS con los modos implementados (al sumar uno acá, ya entra en el sorteo de rondas especiales)
export const REGISTRO_MODOS = {
  [modoInfection.id]: modoInfection,
  [modoNemesis.id]: modoNemesis,
  [modoSurvivor.id]: modoSurvivor,
  [modoArmageddon.id]: modoArmageddon
}; // Cerramos el contenedor objeto REGISTRO_MODOS

// Abrimos la función auxiliar que devuelve el módulo de un modo por ID (con respaldo seguro a infection)
export function obtenerModuloModo(modeId) {
  return (typeof modeId === "string" && Object.prototype.hasOwnProperty.call(REGISTRO_MODOS, modeId))
    ? REGISTRO_MODOS[modeId]
    : modoInfection;
} // Cerramos la función auxiliar obtenerModuloModo

// Abrimos la función que elige el modo al terminar el countdown (respetando modoForzado si existe)
export function elegirModoParaRonda(totalJugadores, modoForzado = null) {
  // Abrimos condicional: si se forzó un modo válido desde consola para pruebas, lo aplicamos directo
  if (typeof modoForzado === "string" && Object.prototype.hasOwnProperty.call(REGISTRO_MODOS, modoForzado)) {
    return REGISTRO_MODOS[modoForzado];
  } // Cerramos condicional de modo forzado

  // Todos los modos registrados menos Infección son especiales, si hay jugadores suficientes para jugarlos
  const especiales = Object.values(REGISTRO_MODOS).filter((modo) => modo !== modoInfection && totalJugadores >= modo.config.minPlayers);
  // Primero se sortea si la ronda es especial y después cuál, con la misma chance para cada uno
  if (!especiales.length || Math.random() >= PROBABILIDAD_RONDA_ESPECIAL) return modoInfection;
  return especiales[Math.floor(Math.random() * especiales.length)];
} // Cerramos la función elegirModoParaRonda
