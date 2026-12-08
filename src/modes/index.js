// src/modes/index.js — Registro central y sorteo de modos de juego
import { CONFIG_MODOS } from "../config.js";
import { modoInfection } from "./infection.js";
import { modoNemesis } from "./nemesis.js";

// Abrimos el contenedor objeto REGISTRO_MODOS con los modos implementados
export const REGISTRO_MODOS = {
  [modoInfection.id]: modoInfection,
  [modoNemesis.id]: modoNemesis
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

  // Evaluamos sorteo de Nemesis cuando se cumple el mínimo de jugadores y su probabilidad
  const cfgNemesis = CONFIG_MODOS.nemesis;
  // Abrimos condicional: verificamos cupo mínimo y probabilidad configurada de Nemesis
  if (totalJugadores >= cfgNemesis.minPlayers && Math.random() < cfgNemesis.chance) {
    return modoNemesis;
  } // Cerramos condicional de sorteo de Nemesis

  // Por defecto arrancamos en modo Infección
  return modoInfection;
} // Cerramos la función elegirModoParaRonda
