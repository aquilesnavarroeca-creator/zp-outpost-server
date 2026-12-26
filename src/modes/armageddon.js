// src/modes/armageddon.js — Lógica del modo Armageddon (media sala de Nemesis vs media sala de Survivors, a oscuras y sin respawn)
import { ROLES, CONFIG_MODOS, esRolZombie } from "../config.js";

// Abrimos función: mezcla una lista (Fisher-Yates) sin tocar la original
function mezclar(lista) {
  const copia = [...lista];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia;
} // Cerramos función mezclar

// Abrimos función: lo que el cliente necesita saber de un jugador que cambió de rol y de lugar
function datosDe(p) {
  return {
    id: p.id, role: p.role, hp: p.hp, armorHits: p.armorHits, stats: p.stats, weapon: p.weapon, zombieClass: p.zombieClass, zombieModel: p.zombieModel,
    x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch, crouch: Boolean(p.crouch)
  };
} // Cerramos función datosDe

// Abrimos el contenedor objeto modoArmageddon con los hooks estándar de un modo de juego
export const modoArmageddon = {
  id: CONFIG_MODOS.armageddon.id,
  config: CONFIG_MODOS.armageddon,

  // Abrimos método iniciar: reparte la sala al azar en dos bandos iguales y pone a cada uno en una punta del mapa. Cada rol usa la vida de
  // siempre, calculada con los enemigos que tiene enfrente. Si son impares, el que sobra es Nemesis
  iniciar(room, jugadoresActivos) {
    const mezcla = mezclar(jugadoresActivos);
    const nemesis = mezcla.slice(0, Math.ceil(mezcla.length / 2));
    const survivors = mezcla.slice(nemesis.length);
    // Primero el lugar y después el rol: ubicar a un bot le devuelve su arma de siempre, y el rol le da la M249 al Survivor
    room.bots.ubicarEnfrentados(nemesis, survivors);
    for (const p of nemesis) room.aplicarRolJugador(p, ROLES.NEMESIS, { humanCount: survivors.length });
    for (const p of survivors) room.aplicarRolJugador(p, ROLES.SURVIVOR, { zombieCount: nemesis.length });
    const { bazookaInicialSeg, parteConCampo } = CONFIG_MODOS.armageddon;
    // La lista ya está mezclada: los primeros reciben la granada Campo de Fuerza
    for (const p of survivors.slice(0, Math.max(1, Math.round(survivors.length * parteConCampo)))) room.granadas.dar(p, "campo");
    for (const p of nemesis) p.bazookaListoEn = Date.now() / 1000 + bazookaInicialSeg;

    // Abrimos el contenedor objeto paqueteArmageddon: un solo aviso con los dos bandos
    const paqueteArmageddon = {
      type: "armageddon_start",
      players: [...nemesis, ...survivors].map(datosDe),
      bazookaReadyIn: bazookaInicialSeg,
      seconds: room.roundTimer
    }; // Cerramos el contenedor objeto paqueteArmageddon

    room.broadcast(paqueteArmageddon);
    console.log(`[ARMAGEDDON] ${nemesis.length} Nemesis (${nemesis[0]?.hp} HP) vs ${survivors.length} Survivors (${survivors[0]?.hp} HP)`);
  }, // Cerramos método iniciar

  // Si se desconecta el último de un bando no se regala la victoria ni se convierte a nadie: la ronda se cancela
  alDesconectarUltimoZombie() {
    return false;
  },

  // Abrimos método: si se acaba el tiempo gana el bando con más gente en pie; si quedaron iguales, es empate
  alAcabarseElTiempo(room) {
    const vivos = [...room.players.values()].filter((p) => p.alive && p.role !== ROLES.SPECTATOR);
    const nemesis = vivos.filter((p) => esRolZombie(p.role)).length;
    const survivors = vivos.length - nemesis;
    if (nemesis === survivors) return { ganador: "NONE", motivo: `RONDA EMPATADA: QUEDARON ${nemesis} CONTRA ${survivors}` };
    return nemesis > survivors
      ? { ganador: "ZOMBIES", motivo: `¡QUEDARON MÁS NEMESIS EN PIE: ${nemesis} CONTRA ${survivors}!` }
      : { ganador: "HUMANS", motivo: `¡QUEDARON MÁS SURVIVORS EN PIE: ${survivors} CONTRA ${nemesis}!` };
  } // Cerramos método alAcabarseElTiempo
}; // Cerramos el contenedor objeto modoArmageddon
