// src/modes/index.js — Registro central y sorteo de modos de juego
import { modoInfection } from "./infection.js";
import { modoNemesis } from "./nemesis.js";
import { modoSurvivor } from "./survivor.js";
import { modoArmageddon } from "./armageddon.js";

// Abrimos el contenedor objeto REGISTRO_MODOS con los modos implementados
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

  // Un solo sorteo para las rondas especiales: así la probabilidad de cada una es la que dice su configuración, sin que
  // una le quite lugar a la otra
  const sorteo = Math.random();
  let acumulado = 0;
  // Abrimos bucle sobre las rondas especiales con cupo suficiente
  for (const modo of [modoNemesis, modoSurvivor, modoArmageddon]) {
    if (totalJugadores < modo.config.minPlayers) continue;
    acumulado += modo.config.chance;
    if (sorteo < acumulado) return modo;
  } // Cerramos bucle de rondas especiales

  // Por defecto arrancamos en modo Infección
  return modoInfection;
} // Cerramos la función elegirModoParaRonda
