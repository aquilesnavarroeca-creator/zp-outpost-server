// public/compartido/reglas.js — ÚNICA fuente de verdad de roles, armas y clases.
// La importan el servidor (src/config.js) y el cliente (js/arranque.js la descarga desde el Worker).
// Para agregar un arma nueva alcanza con sumar una entrada en CATALOGO_ARMAS (y opcionalmente sus modelos .gltf).
// IMPORTANTE: este archivo no puede importar nada; tiene que funcionar igual en el navegador y en Cloudflare.

// === INICIO: Roles y bandos ===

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
  human: {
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
  zombie: {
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
  nemesis: {
    team: "zombies",
    speedMult: 1.25,
    gravityMult: 0.60,
    knockbackMult: 0.05, // prácticamente no lo empujan las balas (antes 0.25)
    damageMult: 1.0,
    baseHp: 1000, // con la sala llena (20 humanos) son 5000. Antes 4000 + 500 por humano (14000): nadie llegaba a matarlo
    hpPerHuman: 200,
    clawRange: 3.8,
    clawDamage: 250,
    canInfect: false,
    ignoreArmor: true,
    hasWeapon: false,
    modelId: "zombie_sourceout"
  }, // Cerramos contenedor objeto nemesis

  // Abrimos contenedor objeto de stats base para Survivor (inmune a infección, arma potenciada)
  survivor: {
    team: "humans",
    speedMult: 1.15,
    gravityMult: 0.90,
    knockbackMult: 0.70,
    damageMult: 1.6,
    baseHp: 1000,
    hpPerZombie: 250,
    clawRange: 0,
    clawDamage: 0,
    canInfect: false,
    ignoreArmor: false,
    hasWeapon: true
  }, // Cerramos contenedor objeto survivor

  // Abrimos contenedor objeto de stats base para Espectador
  spectator: {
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
  return rol === "zombie" || rol === "nemesis";
} // Cerramos la función auxiliar esRolZombie

// Abrimos la función auxiliar que indica si un rol pertenece al bando Humano (human o survivor)
export function esRolHumano(rol) {
  return rol === "human" || rol === "survivor";
} // Cerramos la función auxiliar esRolHumano

// === FIN: Roles y bandos ===

// === INICIO: Catálogo de armas ===

// Abrimos el contenedor array con los slots válidos que puede llevar un Humano simultáneamente
export const SLOTS_ARMAS_VALIDOS = ["primary", "secondary", "melee", "grenade"];
// Cerramos el contenedor array SLOTS_ARMAS_VALIDOS

// Abrimos el contenedor objeto con el nombre visible de cada slot (para menús)
export const ETIQUETAS_SLOT = {
  primary: "PRIMARIA",
  secondary: "SECUNDARIA",
  melee: "CUERPO A CUERPO",
  grenade: "GRANADA"
}; // Cerramos el contenedor objeto ETIQUETAS_SLOT

// Abrimos el contenedor objeto CATALOGO_ARMAS: balística (servidor) + manejo y visual (cliente) de cada arma.
// Campos:
//   damage / headshotDamage ... daño validado por el servidor
//   magSize / resMax .......... cargador y reserva
//   fireRate .................. segundos entre disparos
//   reloadTime ................ segundos de recarga
//   recargaPorCartucho ........ (opcional) carga de a un cartucho, como las escopetas de CS 1.6: segundos que tarda cada uno.
//                               recargaInicio = segundos antes del primero; recargaFin = segundos para volver a la posición de
//                               tiro. Con algún cartucho adentro se puede disparar a mitad de la carga, y eso la corta.
//                               reloadTime tiene que ser el total con el cargador vacío (inicio + cartuchos + fin)
//   empujePorDisparo .......... (opcional) cuánto empuja un disparo, en balas de AK-47. Si falta, es proporcional al daño
//   premioPorVidaReal ......... (opcional) el combo paga solo la vida que tenía el zombie, no el daño entero del golpe
//   fuerzaSangre .............. (opcional) sangre de un impacto, en perdigones de escopeta (1 = una bala común)
//   dispersionCadera .......... (opcional) fusil con mira telescópica: cuánto se desvía la bala sin usar la mira (radianes)
//   auto ...................... true = automática, false = semiautomática
//   recoilMult ................ multiplicador de retroceso en primera persona
//   familiaAnim ............... set de animaciones del modelo de jugador ("carbine", "onehanded", ...)
//   modelos ................... rutas .gltf { v: primera persona, p: tercera persona }
//   sonidos ................... .wav por evento (se elige uno al azar): disparo, sacarCargador, meterCargador, cerrojo
//                               los que falten usan el sonido sintetizado del juego
//   minLevel .................. nivel mínimo para elegirla en el menú
//   soloRol ................... (opcional) la usa solamente ese rol: no aparece en el menú y el servidor se la da al recibirlo
export const CATALOGO_ARMAS = {
  // Abrimos el contenedor objeto del AK-47 (slot primario). El modelo es el "Clásica de guerra" del cliente (js/motor/ak47-procedural.js);
  // los sonidos son las grabaciones de CS 1.6
  ak47: {
    id: "ak47",
    nombre: "AK-47",
    slot: "primary",
    familiaAnim: "ak47",
    procedural: "ak47",
    damage: 48,
    headshotDamage: 110,
    magSize: 30,
    resMax: 90,
    fireRate: 0.0955,
    reloadTime: 2.45,
    auto: true,
    recoilMult: 1.25,
    calibre: "AUTO · 7.62",
    // Abrimos contenedor objeto sonidos del AK-47 (CS 1.6)
    sonidos: {
      disparo: ["sounds/armas/ak47-1.wav", "sounds/armas/ak47-2.wav"],
      sacarCargador: ["sounds/armas/ak47_clipout.wav"],
      meterCargador: ["sounds/armas/ak47_clipin.wav"],
      cerrojo: ["sounds/armas/ak47_boltpull.wav"]
    }, // Cerramos contenedor objeto sonidos
    minLevel: 1
  }, // Cerramos el contenedor objeto ak47

  // Abrimos el contenedor objeto de la pistola Desert Eagle (slot secundario). El modelo es el "Fuerzas especiales" del cliente
  // (js/motor/deagle-procedural.js); el disparo usa las grabaciones de CS 1.6
  deagle: {
    id: "deagle",
    nombre: "DESERT EAGLE",
    slot: "secondary",
    familiaAnim: "onehanded",
    procedural: "deagle",
    damage: 65,
    headshotDamage: 155,
    magSize: 7,
    resMax: 35,
    fireRate: 0.225,
    reloadTime: 2.2,
    auto: false,
    recoilMult: 1.75,
    calibre: "SEMI · .50 AE",
    // Abrimos contenedor objeto sonidos de la Desert Eagle (la recarga usa el sonido sintetizado)
    sonidos: {
      disparo: ["sounds/armas/deagle-1.wav", "sounds/armas/deagle-2.wav"]
    }, // Cerramos contenedor objeto sonidos
    minLevel: 1
  }, // Cerramos el contenedor objeto deagle

  // Abrimos el contenedor objeto de la CZ75 automática (slot secundario): la otra pistola. Vacía el cargador en poco más de un segundo:
  // salva de cerca, pero patea y se dispersa mucho (sale de recoilMult), así que de lejos conviene la Desert Eagle. Lleva un cargador de
  // repuesto enganchado adelante que se usa en la primera recarga de la ronda (no cambia las balas). El modelo, la recarga y los sonidos
  // están en el cliente (js/motor/cz75-procedural.js)
  cz75: {
    id: "cz75",
    nombre: "CZ75 AUTOMÁTICA",
    slot: "secondary",
    familiaAnim: "onehanded",
    procedural: "cz75",
    damage: 30,
    headshotDamage: 68,
    magSize: 16,
    resMax: 80,
    fireRate: 0.07,            // 857 disparos por minuto
    cadenciaExacta: true,
    reloadTime: 2.4,
    auto: true,
    recoilMult: 1.5,
    calibre: "AUTO · 9 MM",
    minLevel: 1
  }, // Cerramos el contenedor objeto cz75

  // Abrimos el contenedor objeto de la escopeta Recortada: superpuesta calibre .410 (slot primario).
  // No lleva "modelos": el cliente la arma en js/motor/escopeta-procedural.js según el campo "procedural".
  // Dispara "perdigones" balas por tiro; damage/headshotDamage son por perdigón y el servidor topa cuántos cuentan.
  superpuesta410: {
    id: "superpuesta410",
    nombre: "ESCOPETA RECORTADA",
    slot: "primary",
    familiaAnim: "shotgun",    // ref_aim_shotgun de CS 1.6 (antes "ak47"; si un skin no la trae, usa carbine/rifle)
    procedural: "superpuesta", // modelo que usa el cliente (ESC_MODELOS): "superpuesta" = la recortada
    damage: 55,                // por perdigón: a quemarropa 8 × 55 = 440 (con 2 cartuchos tiene que rendir como el AK)
    headshotDamage: 120,
    perdigones: 8,             // perdigones por disparo
    empujePorDisparo: 3,       // empuje de un disparo con todos los perdigones adentro (1 = una bala de AK-47)
    dispersion: 0.052,         // radio del cono de perdigones (radianes) desde la cadera
    magSize: 2,                // dos cañones: un tiro por cañón
    resMax: 32,
    fireRate: 0.26,
    reloadTime: 2.4,
    auto: false,
    recoilMult: 2.4,           // la patada extra de la escopeta la suma su modelo procedural en el cliente
    calibre: "DOBLE · CAL. 410",
    minLevel: 2
  }, // Cerramos el contenedor objeto superpuesta410

  // Abrimos el contenedor objeto de la escopeta Negra de combate: los mismos números que la Recortada, con cargador de 5
  // que se carga de a un cartucho (tiempos de la escopeta automática de CS 1.6)
  negra410: {
    id: "negra410",
    nombre: "ESCOPETA NEGRA DE COMBATE",
    slot: "primary",
    familiaAnim: "shotgun",
    procedural: "negra",
    damage: 55,                // por perdigón
    headshotDamage: 120,
    perdigones: 8,
    empujePorDisparo: 3,
    dispersion: 0.052,
    magSize: 5,
    resMax: 32,
    fireRate: 0.26,
    reloadTime: 2.4,           // con el cargador vacío: 0.55 + 5 × 0.30 + 0.35
    recargaInicio: 0.55,
    recargaPorCartucho: 0.30,
    recargaFin: 0.35,
    auto: false,
    recoilMult: 2.4,
    calibre: "5 TIROS · CAL. 410",
    minLevel: 2
  }, // Cerramos el contenedor objeto negra410

  // Abrimos el contenedor objeto de la MAC-10 (nivel 3): subfusil muy rápido. De cerca rinde un poco más que la AK-47; de lejos
  // pierde, porque patea y se dispersa más (sale de recoilMult). El modelo, la recarga y los sonidos están en el cliente (js/motor/mac10-procedural.js)
  mac10: {
    id: "mac10",
    nombre: "MAC-10",
    slot: "primary",
    familiaAnim: "onehanded",
    procedural: "mac10",
    damage: 32,
    headshotDamage: 70,
    magSize: 32,
    resMax: 96,
    fireRate: 0.06,            // 1000 disparos por minuto
    cadenciaExacta: true,      // no pierde tiros por el redondeo de los cuadros (js/motor/jugador-disparo.js)
    reloadTime: 2.4,
    auto: true,
    recoilMult: 1.4,
    calibre: "AUTO · .45",
    minLevel: 3
  }, // Cerramos el contenedor objeto mac10

  // Abrimos el contenedor objeto de la M4 con silenciador (nivel 4): fusil preciso. Pega un poco menos que la AK-47 pero patea
  // bastante menos, así que rinde mejor de lejos (sale de recoilMult). Suena bajo y los demás no le ven el fogonazo.
  // El modelo, la recarga y los sonidos están en el cliente (js/motor/m4-procedural.js)
  m4: {
    id: "m4",
    nombre: "M4 CON SILENCIADOR",
    slot: "primary",
    familiaAnim: "ak47",
    procedural: "m4",
    damage: 42,
    headshotDamage: 100,
    magSize: 30,
    resMax: 90,
    fireRate: 0.09,            // 667 disparos por minuto
    cadenciaExacta: true,
    reloadTime: 2.5,
    auto: true,
    recoilMult: 0.85,
    calibre: "AUTO · 5.56",
    minLevel: 4
  }, // Cerramos el contenedor objeto m4

  // Abrimos el contenedor objeto de la SSG 08 (nivel 5): fusil de cerrojo con mira telescópica y silenciador. Un tiro cada 1,25 s;
  // a la cabeza saca 2000. Por la mira la bala va al centro; sin la mira se dispersa. El modelo, el cerrojo, la recarga y los
  // sonidos están en el cliente (js/motor/ssg08-procedural.js) y la mira también (js/motor/visor-mira.js)
  ssg08: {
    id: "ssg08",
    nombre: "SSG 08",
    slot: "primary",
    familiaAnim: "ak47",
    procedural: "ssg08",
    damage: 500,
    headshotDamage: 2000,
    premioPorVidaReal: true,   // el combo paga solo la vida que el zombie tenía, aunque el golpe sea más grande
    empujePorDisparo: 2.2,     // cuánto empuja (1 = una bala de AK-47). Por daño serían más de 10 y saldrían volando
    fuerzaSangre: 6,           // sangre como la de 6 perdigones de escopeta
    dispersionCadera: 0.035,   // cuánto se desvía sin usar la mira (radianes)
    magSize: 10,
    resMax: 40,
    fireRate: 1.25,            // lo que tarda en abrir y cerrar el cerrojo
    reloadTime: 3.2,
    auto: false,
    recoilMult: 2.2,
    calibre: "CERROJO · 7.62",
    minLevel: 5
  }, // Cerramos el contenedor objeto ssg08

  // Abrimos el contenedor objeto de la M249 "Militar clásica": la ametralladora del Survivor, con una caja de 200 balas en cinta. Nadie
  // más la puede elegir (soloRol): el servidor la entrega al empezar su ronda. El modelo, la recarga y los sonidos están en el cliente
  // (js/motor/m249-procedural.js)
  m249: {
    id: "m249",
    nombre: "M249",
    slot: "primary",
    familiaAnim: "m249",
    procedural: "m249",
    soloRol: "survivor",
    damage: 45,
    headshotDamage: 90,
    magSize: 200,
    resMax: 600,
    fireRate: 0.08,
    reloadTime: 5.0,
    auto: true,
    recoilMult: 0.85,
    calibre: "CINTA · 5.56",
    minLevel: 1
  }, // Cerramos el contenedor objeto m249
  // Abrimos el contenedor objeto de la Granada de Fuego (slot granada). No dispara: se sostiene el clic para sacar el
  // seguro y al soltar se tira. El servidor simula el vuelo con la colisión del mapa y prende fuego a los zombies
  fuego: {
    id: "fuego",
    nombre: "GRANADA DE FUEGO",
    slot: "grenade",
    tipo: "granada",
    familiaAnim: "grenade",
    damage: 0,
    headshotDamage: 0,
    magSize: 1,
    resMax: 0,
    fireRate: 1.0,
    reloadTime: 0,
    auto: false,
    recoilMult: 0,
    calibre: "INCENDIARIA",
    // Abrimos contenedor objeto modelos: primera persona, en la mano (tercera persona) y en el piso/vuelo (w)
    modelos: {
      v: "models/armas/v_fuegoout.gltf",
      p: "models/armas/p_fuegoout.gltf",
      w: "models/armas/p_fuegoout.gltf"
    }, // Cerramos contenedor objeto modelos
    // Abrimos contenedor objeto granada con su comportamiento (unidades de GoldSrc: 1 u = 2,5 cm)
    granada: {
      mechaSeg: 1.5,        // explota 1,5 s después de soltarla (como en CS)
      velocidad: 750,       // velocidad de salida en u/s (como en CS)
      gravedad: 0.5,        // fracción de la gravedad (las granadas de CS usan 0,5)
      rebote: 0.45,         // cuánto conserva al rebotar en paredes y piso
      radio: 240,           // alcance de la explosión (~6 m); solo quema a quien está a la vista
      duracionSeg: 6,       // segundos que el zombie queda prendido fuego
      danioPorSeg: 40,      // daño por segundo mientras se quema (6 s = 240, un cuarto de un zombie infectado)
      lentitud: 0.6,        // los zombies prendidos fuego se mueven al 60% de su velocidad
      nemesisDanio: 0.5,    // el Nemesis recibe la mitad del daño del fuego...
      nemesisLentitud: 1.0  // ...y no se frena
    }, // Cerramos contenedor objeto granada
    minLevel: 1
  }, // Cerramos el contenedor objeto fuego

  // Abrimos el contenedor objeto de la Granada de Hielo (mismo slot que la de fuego: la tecla 4 alterna entre las dos).
  // Congela a los zombies a la vista dentro del radio: no se pueden mover, saltar ni atacar mientras dura el hielo.
  // Explota al tocar a un zombie (sirve para frenar al que está por infectarte) o, si no toca a nadie, con la mecha
  hielo: {
    id: "hielo",
    nombre: "GRANADA DE HIELO",
    slot: "grenade",
    tipo: "granada",
    familiaAnim: "grenade",
    damage: 0,
    headshotDamage: 0,
    magSize: 1,
    resMax: 0,
    fireRate: 1.0,
    reloadTime: 0,
    auto: false,
    recoilMult: 0,
    calibre: "CONGELANTE",
    // Abrimos contenedor objeto modelos: primera persona, en la mano (tercera persona) y en el piso/vuelo (w)
    modelos: {
      v: "models/armas/v_frostout.gltf",
      p: "models/armas/p_frostout.gltf",
      w: "models/armas/w_frostout.gltf"
    }, // Cerramos contenedor objeto modelos
    // Abrimos contenedor objeto granada con su comportamiento (unidades de GoldSrc: 1 u = 2,5 cm)
    granada: {
      efecto: "hielo",          // qué hace al explotar ("fuego" prende, "hielo" congela)
      mechaSeg: 1.5,            // si no toca a ningún zombie, explota 1,5 s después de soltarla
      explotaAlTocarZombie: true, // explota apenas roza a un zombie (a partir de 0,1 s de vuelo)
      velocidad: 750,
      gravedad: 0.5,
      rebote: 0.45,
      radio: 240,               // alcance (~6 m); solo congela a quien está a la vista de la explosión
      congeladoSeg: 3,          // segundos que el zombie queda congelado (como en Zombie Plague)
      nemesisSeg: 1.5,          // el Nemesis no se congela: solo queda frenado este tiempo...
      nemesisLentitud: 0.5      // ...a la mitad de su velocidad
    }, // Cerramos contenedor objeto granada
    minLevel: 1
  }, // Cerramos el contenedor objeto hielo

  // Abrimos el contenedor objeto de la Granada Campo de Fuerza (mismo slot: la tecla 4 pasa por las tres).
  // No lastima a nadie: donde cae levanta una cúpula que los zombies no pueden cruzar. Los humanos entran, salen y disparan
  // a través de ella. La rompe un cohete de la bazooka del Nemesis
  campo: {
    id: "campo",
    nombre: "CAMPO DE FUERZA",
    slot: "grenade",
    tipo: "granada",
    familiaAnim: "grenade",
    damage: 0,
    headshotDamage: 0,
    magSize: 1,
    resMax: 0,
    fireRate: 1.0,
    reloadTime: 0,
    auto: false,
    recoilMult: 0,
    calibre: "PROTECCIÓN",
    // Abrimos contenedor objeto modelos: primera persona, en la mano (tercera persona) y en el piso/vuelo (w)
    modelos: {
      v: "models/armas/v_campo.gltf",
      p: "models/armas/p_campo.gltf",
      w: "models/armas/p_campo.gltf"
    }, // Cerramos contenedor objeto modelos
    // Abrimos contenedor objeto granada con su comportamiento (unidades de GoldSrc: 1 u = 2,5 cm)
    granada: {
      efecto: "campo",          // al activarse levanta la cúpula (no quema ni congela)
      mechaSeg: 1.5,            // si no toca el piso, se activa igual 1,5 s después de soltarla
      alTocarPisoSeg: 0.15,     // apenas cae al piso se activa: hay que poder usarla con el zombie encima
      velocidad: 750,
      gravedad: 0.5,
      rebote: 0.25,             // pesa más que las otras: casi no rebota, así la cúpula sale donde uno la tiró
      radio: 120,               // tamaño de la cúpula (3 m para cada lado)
      duracionSeg: 12,          // cuánto dura
      avisoSeg: 3               // los últimos segundos titila para avisar que se apaga
    }, // Cerramos contenedor objeto granada
    minLevel: 3
  } // Cerramos el contenedor objeto campo
}; // Cerramos el contenedor objeto CATALOGO_ARMAS

// Abrimos el contenedor objeto CONFIG_GRANADAS: cuántas granadas recibe cada humano al empezar la ronda
export const CONFIG_GRANADAS = {
  porRonda: 1, // (valor general, se usa si un tipo no está en porTipo)
  maximo: 1,
  // Abrimos el contenedor objeto porTipo: cuántas de cada granada recibe un humano por ronda y cuántas puede tener
  porTipo: {
    fuego: { porRonda: 1, maximo: 1 },
    hielo: { porRonda: 1, maximo: 1 },
    campo: { porRonda: 1, maximo: 1 }
  } // Cerramos el contenedor objeto porTipo
}; // Cerramos el contenedor objeto CONFIG_GRANADAS

// === INICIO: Forma del Campo de Fuerza (la misma cuenta en el servidor y en el cliente) ===
// Todo en metros del mundo del juego (Y arriba). "campo" = { x, y, z, radio } con y = altura del piso donde se apoya la cúpula

const MARGEN_CUERPO_CAMPO = 0.4; // medio ancho de un jugador: el cuerpo entero queda afuera, no solo el centro

// Abrimos la función que dice qué tan ancha es la cúpula para un cuerpo parado a esa altura (0 = no la toca: está en otro piso o pasa por arriba)
export function anchoCampoEn(campo, yPies, alto) {
  if (yPies + alto < campo.y + 0.05) return 0;      // está todo por debajo del piso del campo
  const altura = Math.max(0, yPies - campo.y);      // por debajo del piso cuenta como pared recta (escalones, pozos)
  const r = campo.radio + MARGEN_CUERPO_CAMPO;
  return altura >= r ? 0 : Math.sqrt(r * r - altura * altura);
} // Cerramos la función anchoCampoEn

// Abrimos la función que dice cuánto se metió un cuerpo en la cúpula (metros; 0 o menos = está afuera)
export function metidoEnCampo(campo, x, yPies, z, alto) {
  const ancho = anchoCampoEn(campo, yPies, alto);
  return ancho > 0 ? ancho - Math.hypot(x - campo.x, z - campo.z) : -Infinity;
} // Cerramos la función metidoEnCampo

// Abrimos la función que dice si un humano está protegido: con el centro del cuerpo adentro de la cúpula
export function protegidoPorCampo(campo, x, yPies, z, alto) {
  const ancho = anchoCampoEn(campo, yPies, alto);
  return ancho > 0 && Math.hypot(x - campo.x, z - campo.z) < ancho - MARGEN_CUERPO_CAMPO + 0.1;
} // Cerramos la función protegidoPorCampo

// Abrimos la función que dice si el tramo de "a" a "b" pasa por adentro de la cúpula. Devuelve en qué parte del tramo entra (0 a 1) o -1.
// Si "a" ya está adentro devuelve 0
export function cruceConCampo(campo, ax, ay, az, bx, by, bz) {
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const ox = ax - campo.x, oy = ay - campo.y, oz = az - campo.z;
  const c = ox * ox + oy * oy + oz * oz - campo.radio * campo.radio;
  if (c <= 0) return oy > -0.05 ? 0 : -1;
  const a = dx * dx + dy * dy + dz * dz;
  if (a < 1e-9) return -1;
  const b = ox * dx + oy * dy + oz * dz;
  const disc = b * b - a * c;
  if (disc <= 0 || b >= 0) return -1;
  const t = (-b - Math.sqrt(disc)) / a;
  // La mitad de abajo de la esfera no existe (está bajo el piso)
  return t <= 1 && ay + dy * t > campo.y - 0.05 ? Math.max(0, t) : -1;
} // Cerramos la función cruceConCampo
// === FIN: Forma del Campo de Fuerza ===

// Abrimos el contenedor objeto CONFIG_MUNICION (estilo zp_human_unlimited_ammo de Zombie Plague)
//   "normal"   ... se gastan balas y reserva (comportamiento clásico)
//   "reserva"  ... la reserva es infinita: hay que recargar, pero nunca te quedás sin balas
//   "cargador" ... el cargador nunca baja: se dispara sin parar y no hace falta recargar
// Modo de munición ("normal", "reserva" o "cargador")
export const CONFIG_MUNICION = {
  modo: "reserva"
}; // Cerramos el contenedor objeto CONFIG_MUNICION

// Configuración de la Bazooka exclusiva del Nemesis (cohete explosivo con recarga de 30 segundos)
export const CONFIG_BAZOOKA_NEMESIS = {
  recargaSeg: 30,       // Tiempo de recarga entre disparos (segundos)
  velocidad: 720,       // Velocidad del cohete en unidades GoldSrc/s (720 u/s = 18 m/s)
  radioExplosion: 200,  // Radio de explosión en unidades GoldSrc (200 u = 5,0 m)
  danioDirecto: 250,    // Daño letal en el centro del impacto (mata al instante a un Humano)
  danioMinBorde: 65,    // Daño en el borde exterior del radio de explosión
  vidaMaxSeg: 6.0,      // Tope de vuelo en cielo abierto
  toqueRadio: 28        // Radio de colisión directa contra humanos (unidades GoldSrc)
}; // Cerramos el contenedor objeto CONFIG_BAZOOKA_NEMESIS

// === FIN: Catálogo de armas ===

// === INICIO: Clases de Humanos y Zombies ===

// Abrimos el contenedor objeto CLASES_HUMANOS
export const CLASES_HUMANOS = {
  // Abrimos el contenedor objeto de la clase humana por defecto
  humano_clasico: {
    id: "humano_clasico",
    nombre: "Soldado Clásico",
    modelId: "Humano1out",
    hp: 100,
    speedMult: 1.0,
    gravityMult: 1.0,
    minLevel: 1
  }, // Cerramos el contenedor objeto humano_clasico

  // Abrimos la clase del soldado táctico (modelo propio con casco, máscara y chaleco porta-placas)
  soldado_tactico: {
    id: "soldado_tactico",
    nombre: "Soldado Táctico",
    modelId: "Soldado1out",
    hp: 100,
    speedMult: 1.0,
    gravityMult: 1.0,
    minLevel: 1
  }, // Cerramos el contenedor objeto soldado_tactico

  // Abrimos la clase del soldado de contención (traje de protección, máscara antigás y tanque). Solo cambia el aspecto
  soldado_contencion: {
    id: "soldado_contencion",
    nombre: "Soldado de Contención",
    modelId: "humano_contencion",
    hp: 100,
    speedMult: 1.0,
    gravityMult: 1.0,
    minLevel: 1
  }, // Cerramos el contenedor objeto soldado_contencion

  // Abrimos la clase del soldado rastreador (capucha, antiparras y mochila). Solo cambia el aspecto
  soldado_rastreador: {
    id: "soldado_rastreador",
    nombre: "Soldado Rastreador",
    modelId: "humano_rastreador",
    hp: 100,
    speedMult: 1.0,
    gravityMult: 1.0,
    minLevel: 1
  } // Cerramos el contenedor objeto soldado_rastreador
}; // Cerramos el contenedor objeto CLASES_HUMANOS

// Abrimos el contenedor objeto con los números que comparten las tres enfermeras
const DATOS_ENFERMERA = {
  firstZombieHp: 2000,
  infectedHp: 1000,
  clawRange: 3.5,
  speedMult: 1.0,
  gravityMult: 1.0,
  knockbackMult: 1.0,
  regenPct: 0.015, // regenera el 1,5% de su vida inicial por segundo
  minLevel: 3
}; // Cerramos el contenedor objeto DATOS_ENFERMERA

// Abrimos el contenedor objeto con los números que comparten los tres Gordos
const DATOS_GORDO = {
  firstZombieHp: 3200,
  infectedHp: 1650,
  clawRange: 3.5,
  speedMult: 0.92,
  gravityMult: 1.0,
  knockbackMult: 0.65,
  minLevel: 5
}; // Cerramos el contenedor objeto DATOS_GORDO

// Abrimos el contenedor objeto CLASES_ZOMBIES
export const CLASES_ZOMBIES = {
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
  }, // Cerramos el contenedor objeto zombie_clasico

  // Abrimos el contenedor objeto de Nerea, la zombie ahogada (nivel 2): zombie muy rápida y ágil, con algo menos de vida
  zombie_alma: {
    id: "zombie_alma",
    nombre: "Nerea",
    modelId: "zombie_almawadeout",
    firstZombieHp: 1700,
    infectedHp: 850,
    clawRange: 3.5,
    speedMult: 1.18,
    gravityMult: 0.94,
    knockbackMult: 1.15,
    minLevel: 2
  }, // Cerramos el contenedor objeto zombie_alma

  // Las tres enfermeras (nivel 3): misma vida que la clásica, pero se curan solas. Solo cambia el aspecto: los números salen de
  // DATOS_ENFERMERA, así son siempre iguales. La primera conserva el id y el modelo de la Enfermera de antes
  zombie_enfermera: { id: "zombie_enfermera", nombre: "Enfermera de Guerra", modelId: "zombie_enfermeraout", ...DATOS_ENFERMERA },
  zombie_cirujana: { id: "zombie_cirujana", nombre: "Enfermera Cirujana", modelId: "zombie_enf_cirujana", ...DATOS_ENFERMERA },
  zombie_suero: { id: "zombie_suero", nombre: "Enfermera Suero", modelId: "zombie_enf_suero", ...DATOS_ENFERMERA },

  // Los tres Gordos (nivel 5): tanques pesados con mucha vida y menos empuje. Solo cambia el aspecto: los números salen de DATOS_GORDO,
  // así son siempre iguales. El primero conserva el id y el modelo del Zombie Gordo de antes
  zombie_fat: { id: "zombie_fat", nombre: "Gordo Carnicero", modelId: "zombie_fatout", ...DATOS_GORDO },
  zombie_reventado: { id: "zombie_reventado", nombre: "Gordo Reventado", modelId: "zombie_fat_reventado", ...DATOS_GORDO },
  zombie_hierro: { id: "zombie_hierro", nombre: "Gordo de Hierro", modelId: "zombie_fat_hierro", ...DATOS_GORDO }
}; // Cerramos el contenedor objeto CLASES_ZOMBIES

// === FIN: Clases de Humanos y Zombies ===

// === INICIO: Valores por defecto y funciones auxiliares ===

// Identificadores por defecto usados como respaldo seguro al ingresar por primera vez
export const ARMA_DEFAULT_ID = "ak47";
export const CLASE_HUMANO_DEFAULT_ID = "humano_clasico";
export const CLASE_ZOMBIE_DEFAULT_ID = "zombie_clasico";

// Abrimos la función auxiliar que devuelve la configuración de un arma válida del catálogo
// Abrimos función compartida (servidor y cliente): cuánto empuja un impacto, en "balas de referencia" (la AK-47 = 1).
// Armas comunes: proporcional al daño. Escopeta: el disparo entero vale "empujePorDisparo" y baja con la raíz de la
// fracción de perdigones que pegaron (de lejos, menos perdigones = menos empuje). Una bala sola con "empujePorDisparo" (la SSG 08)
// empuja eso, sin importar su daño
export function multiplicadorEmpujeArma(arma, perdigonesQuePegaron = 1, danioReferencia = 48) {
  if (!arma) return 1;
  const total = Math.max(1, Math.floor(Number(arma.perdigones) || 1));
  if (total > 1 && arma.empujePorDisparo > 0) {
    const n = Math.min(total, Math.max(1, perdigonesQuePegaron));
    return arma.empujePorDisparo * Math.sqrt(n / total);
  } // Cerramos condicional de escopeta
  if (arma.empujePorDisparo > 0) return arma.empujePorDisparo;
  return (arma.damage || danioReferencia) / danioReferencia;
} // Cerramos función multiplicadorEmpujeArma

export function obtenerArma(armaId) {
  return (typeof armaId === "string" && Object.prototype.hasOwnProperty.call(CATALOGO_ARMAS, armaId))
    ? CATALOGO_ARMAS[armaId]
    : CATALOGO_ARMAS[ARMA_DEFAULT_ID];
} // Cerramos la función auxiliar obtenerArma

// Abrimos la función auxiliar que dice si un rol puede llevar un arma (las que tienen soloRol son de ese rol y de nadie más)
export function rolPuedeUsarArma(rol, arma) {
  return Boolean(arma) && (!arma.soloRol || arma.soloRol === rol);
} // Cerramos la función auxiliar rolPuedeUsarArma

// Abrimos la función auxiliar que devuelve el arma propia de un rol (la M249 del Survivor), o null si no tiene
export function obtenerArmaDeRol(rol) {
  return Object.values(CATALOGO_ARMAS).find((arma) => arma.soloRol && arma.soloRol === rol) || null;
} // Cerramos la función auxiliar obtenerArmaDeRol

// Abrimos la función auxiliar que devuelve la configuración de una clase humana válida del catálogo
export function obtenerClaseHumana(claseId) {
  return (typeof claseId === "string" && Object.prototype.hasOwnProperty.call(CLASES_HUMANOS, claseId))
    ? CLASES_HUMANOS[claseId]
    : CLASES_HUMANOS[CLASE_HUMANO_DEFAULT_ID];
} // Cerramos la función auxiliar obtenerClaseHumana

// Abrimos la función auxiliar que devuelve la configuración de una clase zombie válida del catálogo
export function obtenerClaseZombie(claseId) {
  return (typeof claseId === "string" && Object.prototype.hasOwnProperty.call(CLASES_ZOMBIES, claseId))
    ? CLASES_ZOMBIES[claseId]
    : CLASES_ZOMBIES[CLASE_ZOMBIE_DEFAULT_ID];
} // Cerramos la función auxiliar obtenerClaseZombie

// Abrimos la función auxiliar que crea el equipamiento inicial por slots para un jugador nuevo
export function crearLoadoutInicial() {
  // Abrimos el contenedor objeto loadout con un espacio por cada slot disponible
  const loadout = {
    primary: ARMA_DEFAULT_ID,
    secondary: "deagle",
    melee: null,
    grenade: "fuego"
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
    if (armaId && CATALOGO_ARMAS[armaId]) {
      return armaId;
    } // Cerramos condicional de arma válida en slot
  } // Cerramos bucle de prioridad de slots

  return ARMA_DEFAULT_ID;
} // Cerramos la función auxiliar obtenerArmaActivaDeLoadout

// === FIN: Valores por defecto y funciones auxiliares ===

// Abrimos el contenedor objeto AJUSTES_MAPAS: retoques a la forma de los mapas .bsp que se aplican al cargarlos,
// igual en el cliente (lo que se ve y la colisión) y en el servidor (colisión y caminos de los bots).
// "techos": túneles/escondites tan bajos que había que entrar agachado; se levanta su techo para que un jugador
// (y un zombie) pase parado. techo = altura actual del techo (unidades de GoldSrc), subir = cuánto se levanta,
// caja = [xMin, yMin, xMax, yMax] de la zona (solo se toca el techo que está a esa altura dentro de la caja)
export const AJUSTES_MAPAS = {
  zm_fox: {
    techos: [
      { techo: -48, subir: 10, caja: [-497, -497, -431, -255] },  // túnel del medio, lado oeste (64 → 74 de alto)
      { techo: -48, subir: 10, caja: [-225, -497, -159, -255] },  // túnel del medio, lado este
      { techo: -128, subir: 10, caja: [-753, 127, -527, 257] },   // túnel del piso, noroeste
      { techo: 16, subir: 26, caja: [-497, -497, -127, -271] },   // entrepiso alto (48 → 74 de alto)
      { techo: -128, subir: 10, caja: [527, -385, 625, 1] },      // túnel del piso, este
      { techo: -128, subir: 10, caja: [-497, -513, -431, -255] }, // túnel del piso, debajo del del medio
      { techo: -136, subir: 18, caja: [271, 15, 497, 241] },      // hueco bajo del noreste (56 → 74 de alto)
      { techo: -40, subir: 4, caja: [271, 15, 497, 241] }         // túnel del medio, noreste (72 justo → 76 de alto)
    ] // Cerramos el contenedor array techos de zm_fox
  }, // Cerramos el contenedor objeto zm_fox
  // zm_fox_v2 comparte estos túneles con zm_fox (mismas alturas y zonas); no tiene el "entrepiso alto" ni el túnel del este
  zm_fox_v2: {
    techos: [
      { techo: -48, subir: 10, caja: [-497, -497, -431, -255] },  // túnel del medio, lado oeste
      { techo: -48, subir: 10, caja: [-225, -497, -159, -255] },  // túnel del medio, lado este
      { techo: -128, subir: 10, caja: [-753, 127, -527, 257] },   // túnel del piso, noroeste
      { techo: -128, subir: 10, caja: [-497, -513, -431, -255] }, // túnel del piso, debajo del del medio
      { techo: -136, subir: 18, caja: [271, 15, 497, 241] },      // hueco bajo del noreste
      { techo: -40, subir: 4, caja: [271, 15, 497, 241] }         // túnel del medio, noreste
    ] // Cerramos el contenedor array techos de zm_fox_v2
  } // Cerramos el contenedor objeto zm_fox_v2
}; // Cerramos el contenedor objeto AJUSTES_MAPAS
