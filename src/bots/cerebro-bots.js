// server/src/bots/cerebro-bots.js — Bots del servidor: juegan como Humanos, Zombies o Nemesis igual que un jugador
// Cada bot es un jugador más de la sala (mismo objeto player) con un "socket" falso que no envía nada.
// Se mueven con la misma física de CS 1.6 que el cliente y siguen la red de caminos del mapa.
// Para que parezcan personas: cada bot tiene su "perfil" (reflejos, puntería, torpeza...), solo sabe lo que ve
// u oye (nada de ver a través de las paredes), cambia de arma y a veces se equivoca en los saltos.
import { ROLES, esRolZombie, esRolHumano, obtenerArmaServidor, obtenerArmaDeRol, CONFIG_MUNICION, CLASES_ZOMBIES_SERVIDOR, CLASES_HUMANOS_SERVIDOR, obtenerConfigModo, metidoEnCampo } from "../config.js";
import { simularMovimientoCS, tocaEscaleraBsp } from "./colision-bsp.js";
import { crearNavegacionBots } from "./navegacion.js";
import { DATOS_MAPA_ZM_OUTPOST } from "./mapa-zm_outpost.js";

// === INICIO: Ajustes de los bots ===
// Abrimos el contenedor objeto AJUSTES_BOTS (podés tocar estos valores para hacerlos más fáciles o difíciles)
export const AJUSTES_BOTS = {
  nombres: [
    "Matias_CS", "Nacho99", "Fede.arg", "Santi_ok", "Lucho_zp", "Nico_AWP", "Tomi_LP", "Valen2003",
    "Emi_hs", "Braian_16", "Agus_mza", "Ramiro_cba", "Kevin.exe", "Juli_pro", "Mauri_ros", "Lean_gg",
    "Dami_98", "Fran_xd", "Gabo_cs", "Pato_16", "Sofi_ok", "Mica_zp", "Bauti_arg", "Tadeo97",
    "Chino_hs", "Tincho_LP", "Colo_2005", "Pela_cs", "Alan_ok", "Lucas_99", "Mati.gg", "Joaco_zp"
  ],
  // --- Percepción (todos)
  campoVisionGrados: 110,     // lo que ven sin girar la cabeza
  oidoCerca: 160,             // a esta distancia te notan aunque estés de espaldas (pasos)
  // --- A2: cuántos enemigos visibles alcanzan para dejar de mirar (se revisan de más cerca a más lejos)
  vistosHumano: 3,
  vistosZombie: { novato: 3, experimentado: 4, experto: 5 },
  vistosNemesis: 6,
  maxRayosPercepcion: 16,     // tope de líneas de visión por vistazo (cada una cuesta ~0,0015 ms; incluye respaldos a la cabeza)
  // --- C5: luz. Los zombies y el Nemesis ven todo el alcance (visión nocturna); los humanos dependen de la luz
  alcanceMaximo: 2400,        // nadie ve más lejos que esto
  alcanceLinterna: 2000,      // dentro del cono de una linterna (la propia o la de un compañero cercano)
  mitadConoLinternaGrados: 29, // igual que el SpotLight del cliente (Math.PI / 6.2)
  alcancePenumbra: 700,       // Infección: fuera de cualquier linterna
  alcanceOscuridad: [220, 280], // Nemesis: fuera de cualquier linterna (cada bot con su vista)
  companeroLinterna: 800,     // hasta qué distancia sirve la linterna de un compañero
  delatadoSeg: 1.5,           // el Nemesis que ataca o recibe balazos se ve aunque esté a oscuras
  // --- C4: disparo con 3 rayos (cabeza, pecho y piernas) y blancos que se mueven de costado
  rayosParado: [26, 8, -22],  // alturas desde el centro del casco parado (pies en -36)
  rayosAgachado: [13, 4, -11], // agachado mide la mitad (36 u): pies en -18
  coberturaPunteria: [0, 0.55, 0.8, 1], // según cuántos de los 3 rayos tienen la línea libre
  coberturaSoloCabeza: 0.22,  // si lo único que asoma es la cabeza, el blanco es chico (y todo impacto es cabeza)
  seguimientoLateral: { novato: 2.0, experimentado: 1.5, experto: 1.0 }, // cuánto les cuesta seguir a uno que cruza
  oidoDisparos: 1600,         // los zombies oyen los disparos hasta acá
  memoriaSeg: 5,              // cuánto se acuerdan de dónde vieron/oyeron a alguien
  // --- Humanos
  // (reflejos, puntería, cabeza, Deagle y remate de cada bot se definen por clase en CLASES_BOT)
  punteriaCerca: 0.55,        // probabilidad base de acertar a quemarropa
  punteriaLejos: 0.14,        // probabilidad base de acertar a 2000 unidades
  bunkersEnJuego: 10,          // escondites que se reparten entre los humanos (los 8 de siempre y los 2 del patio)
  grupoMin: 2, grupoMax: 3,
  probErrorHumano: 0.04,       // salir del bunker porque sí: casi nunca
  errorDuracionSeg: [5, 11],
  // --- Humanos con experiencia: apuntan a la cabeza cuando el zombie está cerca y no se dejan agarrar recargando
  cabezaDistancia: [250, 900],  // más cerca que lo primero apuntan de lleno a la cabeza; más lejos que lo segundo, al pecho
  cortarRecargaDistancia: 420,  // con un zombie más cerca que esto cortan la recarga y sacan la otra arma
  cortarRecargaFalta: 0.7,      // (solo si a la recarga le faltaba más que esto)
  retrocederEnPuesto: 190,      // en el bunker, con un zombie más cerca que esto, dan unos pasos atrás sin dejar de tirar
  pasitosSeg: [1.8, 4],         // mientras tiran desde el bunker cambian de lugar cada tanto (no son estatuas)
  pasitosDistancia: [36, 130],
  castigoCongelado: 500,        // uno congelado puede esperar: primero los que se mueven
  premioHerido: 160,            // al que está por caer conviene terminarlo
  fidelidadBlanco: 90,          // no cambian de blanco por unos centímetros
  // --- Zombies
  fidelidadPresa: 600,          // el que no ve a nadie sigue a la misma presa aunque suenen tiros en la otra punta (antes iba y venía)
  fidelidadPresaVista: 350,     // y si la ve, no la suelta por otra apenas más cerca
  fidelidadPerdidaSeg: 3,       // si la acaba de perder de vista la sigue buscando este rato (salvo que otra le quede mucho más cerca)
  rutaFirmeSeg: 3.5,            // de lejos no cambia de camino a cada segundo: solo si la presa se movió más que esto o pasó este tiempo
  rutaFirmeDistancia: 110,
  premioManada: 180,            // cada compañero cercano que va tras un humano lo hace más tentador (hasta 3): llegan juntos
  manadaCerca: 800,
  manadaRadio: 1300,            // sin pistas, sigue a un compañero que esté persiguiendo a alguien más cerca que esto
  cercoDistancia: [140, 520],   // entre estas distancias el que llega por el mismo lado que otro se abre para rodear
  cercoRadio: 150,
  oleadaCadaSeg: 14,            // cada cuánto puede volver a esperar a los demás para entrar juntos
  alcanceGarra: 64,
  garraSegura: 48,
  // --- Granada de fuego de los humanos bot
  probGranada: { novato: 0.3, experimentado: 0.6, experto: 0.85 }, // probabilidad de tirarla al ver un grupo
  grupoGranada: { novato: 3, experimentado: 2, experto: 2 },       // zombies juntos que hacen falta para gastarla
  distanciaGranada: [250, 1100],  // ni encima (se quemaría la oportunidad de escapar) ni demasiado lejos
  errorGranadaGrados: { novato: 6, experimentado: 3, experto: 1.2 }, // puntería al tirarla
  seguroGranadaSeg: [0.5, 0.9],   // lo que tarda en sacar el seguro
  // --- Granada de hielo: se usa de emergencia, cuando un zombie está por agarrarlo
  probHielo: { novato: 0.55, experimentado: 0.8, experto: 0.95 },  // si se acuerda de usarla a tiempo
  seguroHieloSeg: { novato: [0.35, 0.55], experimentado: [0.25, 0.4], experto: [0.15, 0.28] }, // apurado
  hieloDistancia: 320,     // a partir de esta distancia empieza a mirar si el zombie se le viene encima
  hieloEncima: 130,        // más cerca que esto, la tira sí o sí (si se acuerda)
  hieloLlegadaSeg: 1.1,    // o si el zombie llega a su alcance de garra en menos de esto
  // --- Granada Campo de Fuerza: solo para salvarse. La tira a sus pies cuando está por ser agarrado y no le alcanza con el hielo
  probCampo: { novato: 0.55, experimentado: 0.85, experto: 0.97 },   // si se acuerda de usarla a tiempo
  seguroCampoSeg: { novato: [0.35, 0.55], experimentado: [0.2, 0.35], experto: [0.12, 0.25] }, // apurado
  campoDistancia: 480,     // a partir de esta distancia mira si el zombie se le viene encima (entre sacarla y que caiga pasa casi 1 s)
  campoEncima: 150,        // más cerca que esto ya no lo duda
  campoLlegadaSeg: 1.5,    // o si el zombie llega a su alcance de garra en menos de esto
  campoRodeado: 420,       // con dos o más zombies a menos de esto el hielo no alcanza: va el campo
  campoInclinacion: 62,    // grados hacia abajo con que la tira (cae a medio metro)
  campoRefugio: 450,       // un humano en apuros corre a un campo ajeno si está a menos de esto
  campoSalirSeg: 0.8,      // antes de que se apague vuelve a moverse
  campoEmpuje: 420,        // velocidad (u/s) con que la cúpula saca a los zombies que quedaron adentro al encenderse
  campoGolpesSeg: { novato: [2, 4], experimentado: [0.4, 1.2], experto: [0.3, 0.8] }, // cuánto le pega un zombie a la cúpula antes de buscar otra cosa
  // --- Clases de zombie que eligen al subir de nivel (probabilidad según la clase del bot)
  probAlma: { novato: 0.35, experimentado: 0.5, experto: 0.65 },      // a nivel 2 algunos eligen a Nerea (rápida)
  probEnfermera: { novato: 0.35, experimentado: 0.5, experto: 0.65 }, // a nivel 3 algunos eligen una de las tres enfermeras
  probFat: { novato: 0.35, experimentado: 0.5, experto: 0.65 },       // a nivel 5 algunos eligen uno de los tres Gordos
  // --- Escopeta superpuesta (se desbloquea por nivel): arma de corto alcance
  armaEscopeta: "superpuesta410",
  probEscopeta: { novato: 0.3, experimentado: 0.4, experto: 0.5 },    // al desbloquearla algunos la toman como principal
  escopetaSacar: 380,      // con el zombie más cerca que esto vuelve a la escopeta
  escopetaGuardar: 560,    // más lejos que esto la guarda y saca la Desert (el novato tarda más en darse cuenta)
  escopetaMaxTiro: 900,    // sin Desert, más lejos que esto ni gasta cartuchos (el novato sí)
  radioBlanco: 15,         // radio aproximado del cuerpo de un zombie para contar perdigones que pegan
  cubrirseRegenSeg: [3, 5],   // la que regenera se queda más tiempo a cubierto (se cura mientras espera)
  // --- Tanda 3: tácticas de zombies (solo experimentados y expertos; el Nemesis tiene las suyas)
  cubiertaRadio: 320,         // hasta dónde buscan un lugar fuera de la vista de los humanos
  heridoCubrirse: 0.38,       // C: con menos de esta fracción de vida y bajo fuego, se cubre
  cubrirseSeg: [2, 3],
  cubrirseEnfriamientoSeg: 8,
  desistirSeg: 1.25,          // B: tiempo bajo fuego sin avanzar en la boca de un bunker para rotar
  desistirGolpes: 2,          // B: impactos recibidos en ese tiempo para considerar "fuego sostenido"
  desistirAvance: 32,         // B: menos que esto en ese tiempo = no avanza
  // --- E: asedio coordinado (cuando todos los humanos vivos están en bunkers)
  asedioMinimoPorBunker: 4,
  asedioVentaja: 2,           // a cada bunker van al menos tantos zombies como defensores más esto; si no alcanzan, se atacan menos bunkers
  asedioAfuera: [0.25, 0.4],  // se arma aunque quede gente suelta, hasta esta parte de los vivos (y ya armado, tolera un poco más)
  asedioCazadores: 0.35,      // mientras haya sueltos, hasta esta parte de los zombies se dedica a ellos
  asedioReagrupar: [8, 650],  // un empuje de más de tantos segundos y con los suyos desparramados más lejos que esto vuelve a juntarse
  asedioEsperaSeg: [0.1, 0.4], // cuánto esperan juntos a cubierto antes de empujar (poco: el reloj juega para los humanos)
  asedioMaxReunionSeg: 2.5,   // si no se juntan en este tiempo, empujan igual
  asedioFlancoMinimo: 140,    // la entrada secundaria tiene que estar al menos así de lejos de la principal
  asedioMaxPorEntrada: 5,     // más que esto por entrada se traban entre ellos; los que sobran persiguen por su cuenta
  // --- D: Nemesis (barrido del patio y golpe y retirada en bunkers)
  nemesisCorteEscape: 250,    // se corre hasta esto hacia la entrada del bunker más cercano a su presa
  nemesisAtaqueSeg: 2.5,      // golpe y retirada: tiempo máximo encima de un bunker
  nemesisGolpesPorEntrada: 2, // o esta cantidad de zarpazos que pegan
  nemesisDanioRetirada: 0.12, // o esta fracción de su vida perdida en la entrada
  nemesisRetiradaSeg: [2, 3],            // B2: a menos de esto, de frente y con línea libre, el zarpazo pega seguro
  conoGarraGrados: 60,        // B2: el humano tiene que estar dentro de este cono delante del zombie
  pausaGarraSeg: 0.85, pausaGarraNemesisSeg: 0.7,
  aciertoGarra: 0.8,
  olfatoSeg: [4, 8],
  castigoGrupo: 260,          // los zombies prefieren humanos solos: cada compañero cerca "suma" esta distancia         // cada tanto "huelen" más o menos dónde hay humanos (con error)
  errorOlfato: 260,
  empujeBala: 190,
  // D3: el empuje depende del arma (daño), de la distancia y de si fue a la cabeza
  empujeDanioReferencia: 48,  // el daño de la AK-47 = empuje base
  empujeCaida: [300, 1500, 0.5], // a menos de 300 u empuja entero; a 1500 u o más, la mitad
  empujeCabeza: 1.5,
  empujeVelocidadMax: 650,    // tope de velocidad horizontal sumando balas
  finEmpujeVelocidad: 40,     // mantiene la física hasta frenar por debajo de esto
  // D3: destrabe físico en vez de teletransporte
  destrabeSeg: 0.7,
  teletransporteEmergenciaSeg: 20, // solo si en 20 s ni el destrabe ni las rutas nuevas lo sacaron
  // --- Zombies entrando a los bunkers
  probSaltarin: 0.65,         // cuántos zombies entran saltando (para que no les peguen en la cabeza)
  distanciaSaltos: 700,       // empiezan a saltar cuando el humano que ven está a menos de esto
  saltoSinBalasSeg: 2.5,      // y solo si hace esto que no les pegan: en el aire cada bala los empuja y rebotaban en el lugar sin avanzar
  // --- Equilibrio de rondas: si los zombies ganan seguido, los bots zombies juegan un poco peor y los humanos
  // un poco mejor (y al revés), para que las rondas queden parejas. 0 = sin ayuda; positivo = ayuda a los humanos
  equilibrioInicial: { infection: 0.2, nemesis: -0.4, survivor: 0.9, armageddon: -0.85 },
  equilibrioPaso: 0.2,
  equilibrioRango: [-1.5, 1.5],
  equilibrioNemesisVivo: 0.1, // ronda Nemesis que termina por tiempo con él vivo: ayuda un poco a los humanos
  // --- Survivor: el bot que queda solo contra todos con la M249. Sea de la clase que sea juega como un veterano: apunta mejor que
  // un bot humano común (no lo afectan la presión ni moverse) y tira ráfagas largas. Si no, con un zombie encima fallaba la mitad
  // de los tiros y la ronda duraba 20 segundos
  survivor: { punteriaCerca: 0.88, punteriaLejos: 0.28, recargaConZombies: 0.12 },
  // --- Errores humanos (todos)
  probAFK: 0,                 // probabilidad por ronda de quedarse AFK un rato (0 = nadie se queda quieto porque sí)
  afkDuracionSeg: [8, 25],
  pausasPorSeg: 0.002,        // de vez en cuando se frenan un instante
  giradasPorSeg: 0.0015,       // o se dan vuelta sin querer
  // (la torpeza en los saltos se define por clase en CLASES_BOT)
  // --- Rutas: cuántos puntos puede recorrer el buscador de caminos en cada tick (~720 puntos ≈ 1 ms en el juego)
  presupuestoRutasPorTick: 3500,   // ≈ 4,5–5 ms medidos dentro del juego (con ruido y desvíos): margen de sobra en 50 ms
  cupoCampoPorTick: 1750,          // de ese presupuesto, lo máximo para campos compartidos (el resto sigue con A* normales)
  zombiesParaCampoCompartido: 3,   // desde cuántos zombies tras el mismo humano se usa UN cálculo para todos
  vidaCampoSeg: 1.0,               // cuánto dura un cálculo compartido antes de rehacerlo
  // --- Saltos que fallan siempre (se dejan de usar un rato)
  fallasParaProhibirTramo: 3,      // fallas de bots distintos (sin querer y sin choques) para prohibir un salto
  prohibicionTramoSeg: 60          // cuánto dura la prohibición
}; // Cerramos el contenedor objeto AJUSTES_BOTS
// === FIN: Ajustes de los bots ===

// === INICIO: Clases de bots (nivel de juego) ===
// Abrimos el contenedor objeto CLASES_BOT: qué tan bien juega cada tipo de bot (proporción en "parte")
export const CLASES_BOT = {
  // Jugador nuevo: reacciona tarde, vacía el cargador, duda en la cuenta regresiva, va derecho como zombie
  novato: {
    parte: 0.05, reaccion: [0.45, 0.7], punteria: [0.6, 0.8], probCabeza: 0.04, cabezaCerca: 0.1,
    rafaga: [22, 30], pausaRafaga: [0.4, 0.9], gatillo: [1.0, 1.12], rematador: 0, cambiaRapido: false,
    escalona: false, kiting: 0, panico: 0.25, presionPunteria: 0.65, dudaCountdown: [2.5, 6], bunker: "malo",
    torpezaH: [0.08, 0.15], torpezaZ: [0.08, 0.15], saltarin: 0, zigzag: 0, ruidoCamino: [0, 0.05], rodea: false,
    garraAire: 60, oleada: false, flanquea: false, cambiaObjetivo: false, giroHerido: 5, errores: 1.6, probDeagle: 0.1,
    huyeBunkerCaido: 0
  },
  // Jugador habitual: busca bunker enseguida, cambia a la Deagle, hace kiting básico, rodea y ataca en grupo como zombie
  experimentado: {
    parte: 0.35, reaccion: [0.22, 0.34], punteria: [0.9, 1.1], probCabeza: 0.08, cabezaCerca: 0.28,
    rafaga: [6, 13], pausaRafaga: [0.2, 0.6], gatillo: [1.0, 1.3], rematador: 0.6, cambiaRapido: true,
    escalona: false, kiting: 220, panico: 0.05, presionPunteria: 0.8, dudaCountdown: [0, 0.8], bunker: "normal",
    torpezaH: [0.02, 0.06], torpezaZ: [0.03, 0.08], saltarin: 0.55, zigzag: 16, ruidoCamino: [0.15, 0.6], rodea: true,
    garraAire: 0, oleada: true, flanquea: true, cambiaObjetivo: true, giroHerido: 7.5, errores: 1, probDeagle: 0.2,
    huyeBunkerCaido: 0.8
  },
  // Veterano: mejores bunkers en grupo, ráfagas cortas, escalona recargas, oleadas y flanqueos como zombie
  experto: {
    parte: 0.6, reaccion: [0.14, 0.22], punteria: [1.1, 1.3], probCabeza: 0.14, cabezaCerca: 0.42,
    rafaga: [3, 5], pausaRafaga: [0.2, 0.45], gatillo: [1.0, 1.15], rematador: 0.9, cambiaRapido: true,
    escalona: true, kiting: 320, panico: 0, presionPunteria: 0.92, dudaCountdown: [0, 0.2], bunker: "mejor",
    torpezaH: [0.01, 0.03], torpezaZ: [0.02, 0.05], saltarin: 0.9, zigzag: 28, ruidoCamino: [0.3, 0.7], rodea: true,
    garraAire: 0, oleada: true, flanquea: true, cambiaObjetivo: true, giroHerido: 9.5, errores: 0.5, probDeagle: 0.25,
    huyeBunkerCaido: 1
  }
}; // Cerramos el contenedor objeto CLASES_BOT
// === FIN: Clases de bots ===

const OJOS_PARADO = 17;   // los ojos están 17 unidades arriba del centro del casco parado (53 desde los pies)
const OJOS_AGACHADO = 12; // agachado: 30 desde los pies, centro a 18
const COS_MITAD_CAMPO = Math.cos((AJUSTES_BOTS.campoVisionGrados / 2) * Math.PI / 180);
const COS_MITAD_LINTERNA = Math.cos(AJUSTES_BOTS.mitadConoLinternaGrados * Math.PI / 180);
const COS_MITAD_GARRA = Math.cos((AJUSTES_BOTS.conoGarraGrados / 2) * Math.PI / 180);
const OFFSETS_DESTRABE = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [1, 1, 0], [-1, -1, 0], [1, -1, 0], [-1, 1, 0]];
const GIROS_SEPARAR_CS = [0, 0.8, -0.8, 1.6, -1.6].map((g) => [Math.cos(g), Math.sin(g)]);
const DESVIOS_ESQUIVO = [14, -14, 24, -24];
const _entCSBot = { adelante: 0, lado: 0, dirX: 0, dirY: 0, saltar: false, agachar: false, caminar: false, multVelocidad: 1, multGravedad: 1, mirandoArriba: false, escaleraModo: 0 };
const _antesMovBot = [0, 0, 0];
const _antesCampoBot = [0, 0, 0];
const _qDestrabeBot = [0, 0, 0];
const _pasoSepBot = [0, 0, 0];
const _pisoSepBot = [0, 0, 0];
const _rectaPBot = [0, 0, 0];
const _rectaFinBot = [0, 0, 0];
const _trScratchBot = { fraccion: 1, fin: [0, 0, 0], normal: [0, 0, 0], todoSolido: false, empiezaSolido: false };
const _anchoResBot = { izq: 0, der: 0 };
const _velCeroBot = [0, 0, 0];
const _candStandBot = [0, 0, 0];
const _pisoUpBot = [0, 0, 0];
const _pisoDnBot = [0, 0, 0];
const _pisoPopBot = [0, 0, 0];
const _pasoSepArriba = [0, 0, 0];
const _OFFSETS_POP_PISO = [2, 5, 9, 14, 20, 26];
const azar = (a, b) => a + Math.random() * (b - a);
const entre = (rango) => azar(rango[0], rango[1]);
const entero = (a, b) => Math.floor(azar(a, b + 1));
const angulo = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };

// Abrimos función que arma la "personalidad" de un bot según su clase (novato, experimentado o experto)
function crearPerfil(clase) {
  const c = CLASES_BOT[clase] || CLASES_BOT.experimentado;
  return {
    vistaOscuridad: entre(AJUSTES_BOTS.alcanceOscuridad), // C5: cuánto ve a oscuras en ronda Nemesis
    clase,
    reaccion: entre(c.reaccion),
    punteria: entre(c.punteria),
    probCabeza: c.probCabeza,
    cabezaCerca: c.cabezaCerca,         // chance de que el impacto sea a la cabeza con el zombie cerca
    principal: Math.random() < c.probDeagle ? "deagle" : "ak47",
    rematador: Math.random() < c.rematador,
    cambiaRapido: c.cambiaRapido,
    escalona: c.escalona,
    kiting: c.kiting,
    panico: c.panico,
    presionPunteria: c.presionPunteria,
    dudaCountdown: c.dudaCountdown,
    tipoBunker: c.bunker,
    rafaga: c.rafaga,
    pausaRafaga: c.pausaRafaga,
    gatillo: entre(c.gatillo),          // qué tan rápido aprieta (1 = cadencia máxima del arma)
    velocidad: azar(0.9, 1.0),          // algunos corren un poco menos
    duda: clase === "novato" ? azar(0.8, 1.6) : azar(0.3, 1.0),
    ritmoSalto: azar(0.9, 1.15),
    torpezaZ: entre(c.torpezaZ),
    torpezaH: entre(c.torpezaH),
    carril: azar(-12, 12),              // se corren un poco del centro del camino (no van en fila india)
    semilla: Math.floor(Math.random() * 1e9),
    ruidoCamino: entre(c.ruidoCamino),  // cuánto prefieren rutas distintas a la más corta
    rodea: c.rodea,
    giroVigilancia: azar(1.6, 3.2),
    saltarin: Math.random() < c.saltarin * (AJUSTES_BOTS.probSaltarin / 0.65) ? azar(0.5, 1) : 0,
    zigzag: c.zigzag,
    faseZigzag: Math.random() * Math.PI * 2,
    garraAire: c.garraAire,
    oleada: c.oleada,
    flanquea: c.flanquea,
    cambiaObjetivo: c.cambiaObjetivo,
    giroHerido: c.giroHerido,
    errores: c.errores,
    huyeBunkerCaido: c.huyeBunkerCaido,
    paciencia: azar(0.6, 2.2)
  };
} // Cerramos función crearPerfil

// Abrimos función: la personalidad que usa un bot mientras es el Survivor. Es la de un veterano sin errores ni pánico, con las
// ráfagas largas de una ametralladora; al dejar de serlo recupera la suya (ver alCambiarRol)
function crearPerfilSurvivor(propio) {
  return {
    ...crearPerfil("experto"),
    principal: propio.principal, velocidad: 1, reaccion: 0.25, punteria: 1, probCabeza: 0.12, cabezaCerca: 0.12, presionPunteria: 1, panico: 0,
    errores: 0, cambiaRapido: true, rafaga: [18, 40], pausaRafaga: [0.1, 0.25]
  };
} // Cerramos función crearPerfilSurvivor

// Abrimos la clase que maneja a todos los bots de una sala
export class GestorBotsZP {
  // Abrimos el constructor
  constructor(sala) {
    this.sala = sala;
    this.nav = null;
    this.bots = new Map(); // socketFalso -> cerebro
    this.cupoRonda = new Map(); // bunker -> cuántos humanos van a juntarse ahí esta ronda
    this.alertas = new Map();   // bunker -> { o, t } a dónde está disparando el grupo
    this.reservas = new Map();  // punto de aterrizaje -> bot que está saltando hacia ahí
    // Abrimos el contenedor objeto estadisticas (para pruebas y para mirar en `wrangler tail`)
    this.estadisticas = {
      brincos: 0, fila: {}, clases: {}, eventos: {},
      rutas: { busquedas: 0, campos: 0, caminosDeCampo: 0, ticksConCorte: 0, maxExpandidosTick: 0, esperas: [] }
    }; // Cerramos el contenedor objeto estadisticas
    this.bunkerCaido = new Map(); // bunker -> cuándo se infectó alguien adentro
    // Un equilibrio por modo (Infección y Nemesis se juegan muy distinto)
    this.equilibrios = {};
    // Saltos que fallan una y otra vez sin que nadie moleste: se dejan de usar (la red se "cura" sola)
    this.fallasTramo = new Map();  // tramo → { bots: Set de IDs que fallaron, desde: cuándo empezó la cuenta }
    this.tramosRotos = new Map();  // tramo → hasta cuándo está prohibido (vence solo)
    // Cola de pedidos de ruta: cada bot tiene a lo sumo un pedido; se atienden por orden de llegada con presupuesto
    this.colaRutas = new Map();    // cerebro → { destino, evitar, campoDe }
    this.busquedaActiva = null;    // { cerebro, busqueda, desde } — la búsqueda A* que quedó a medias
    this.campos = new Map();
    this.historialPos = new Map();
    this.anchosBuf = null;         // B5: Uint8Array fijo (nav.cantidad * 16, ~203 KB en vez de Map sin techo de 12 MB)
    this.escuadrones = new Map();  // E: bunker → escuadrón que lo asedia
    this.ubicacionHumanos = new Map(); // ID → bunker donde está (-1 = afuera); se actualiza cada segundo
    this.humanosAfuera = 0;
    this.asedioEn = 0;
    this._tickId = 0;
    this._ultimoTickGranada = -1;
  } // Cerramos el constructor

  // Abrimos método: la navegación se arma la primera vez que se necesita
  navegacion() {
    if (!this.nav) this.nav = crearNavegacionBots(DATOS_MAPA_ZM_OUTPOST);
    return this.nav;
  } // Cerramos método navegacion

  cantidad() {
    return this.bots.size;
  }

  cerebroDe(player) {
    return (player && player.__cerebroBot) || null;
  }

  // Abrimos método que agrega bots hasta llegar a "cantidad"
  asegurarBots(cantidad, crearJugador) {
    // Abrimos bucle de creación (elegimos nicks libres al azar para que parezcan jugadores reales)
    while (this.bots.size < cantidad) {
      const usados = new Set();
      for (const pExist of this.sala.players.values()) {
        if (pExist && pExist.name) usados.add(pExist.name);
      }
      const libres = AJUSTES_BOTS.nombres.filter((n) => !usados.has(n));
      const pool = libres.length > 0 ? libres : AJUSTES_BOTS.nombres;
      const nombre = pool[Math.floor(Math.random() * pool.length)];
      const socketFalso = { esBot: true, send() {}, close() {} };
      const player = crearJugador(socketFalso);
      player.bot = true;
      player.name = nombre;
      player.botPingBase = 24 + Math.floor(Math.random() * 45);
      // Cada bot usa un soldado al azar, así se ven todos en partida
      const clasesHumanas = Object.values(CLASES_HUMANOS_SERVIDOR);
      const claseHumana = clasesHumanas[Math.floor(Math.random() * clasesHumanas.length)];
      player.humanClass = claseHumana.id;
      player.humanModel = claseHumana.modelId;
      const clase = this.siguienteClase();
      const cerebro = {
        player, perfil: crearPerfil(clase),
        est: { origen: [0, 0, 0], vel: [0, 0, 0], enSuelo: false, agachado: false, agachadoReal: false },
        camino: [], nodoPrevio: -1, repensarEn: 0, tramoFisico: null, saltoListoEn: 0,
        memoria: new Map(), percibirEn: 0, objetivo: null, vistoDesde: new Map(), desvioMirada: 0,
        arma: "ak47", municion: {}, recargandoHasta: 0, cambioHasta: 0, volverPrincipalEn: 0,
        proximoDisparo: 0, balasRafaga: 0, largoRafaga: 6,
        proximaGarra: 0, olfatoEn: 0, pista: null,
        bunker: -1, puesto: -1, moverEnBunkerEn: 0, errorEn: Infinity, errorHasta: 0,
        ultimaPos: [0, 0, 0], revisarAtascoEn: 0, atascadoSeg: 0, saltarAhora: false, enSalto: false,
        miradaLibre: azar(-Math.PI, Math.PI), miradaObjetivo: azar(-Math.PI, Math.PI), cambiarMiradaEn: 0
      };
      this.bots.set(socketFalso, cerebro);
      Object.defineProperty(player, "__cerebroBot", { value: cerebro, enumerable: false });
      Object.defineProperty(player, "_socket", { value: socketFalso, enumerable: false, writable: true });
      this.reubicar(cerebro);
      this.sala.players.set(socketFalso, player);
      if (this.sala.playersById) this.sala.playersById.set(player.id, player);
      this.sala.broadcast({ type: "join", player: this.sala.serializarJugador(player) }, socketFalso);
      console.log(`[BOT] ${nombre} entró (ID ${player.id}, ${clase})`);
    } // Cerramos bucle de creación
  } // Cerramos método asegurarBots

  // Abrimos método: al terminar cada ronda ajustamos el equilibrio según quién ganó
  alTerminarRonda(ganador) {
    const [min, max] = AJUSTES_BOTS.equilibrioRango;
    const modo = this.sala.roundMode || "infection";
    let e = this.equilibrio;
    // Si se acabó el tiempo con el Nemesis vivo, los humanos aguantaron pero no pudieron con él: no es motivo para jugar peor. Antes
    // contaba como una victoria más y ronda a ronda les bajaba la puntería, hasta que matarlo era imposible
    const nemesisVivo = modo === "nemesis" && ganador === "HUMANS"
      && [...this.sala.players.values()].some((p) => p.role === ROLES.NEMESIS && p.alive);
    if (nemesisVivo) e = Math.min(max, e + AJUSTES_BOTS.equilibrioNemesisVivo);
    else if (ganador === "ZOMBIES") e = Math.min(max, e + AJUSTES_BOTS.equilibrioPaso);
    else if (ganador === "HUMANS") e = Math.max(min, e - AJUSTES_BOTS.equilibrioPaso);
    this.equilibrios[modo] = e;
    console.log(`[BOT] Equilibrio de bots (${modo}): ${e.toFixed(2)} (ganó ${ganador})`);
  } // Cerramos método alTerminarRonda

  // Equilibrio del modo que se está jugando (positivo = ayuda a los humanos)
  get equilibrio() {
    const modo = this.sala.roundMode || "infection";
    return this.equilibrios[modo] ?? (AJUSTES_BOTS.equilibrioInicial[modo] || 0);
  }

  // Abrimos método: suma una estadística (por clase o evento)
  anotar(cerebro, clave, cantidad = 1) {
    const c = (this.estadisticas.clases[cerebro.perfil.clase] ||= {});
    c[clave] = (c[clave] || 0) + cantidad;
  }
  evento(nombre) {
    this.estadisticas.eventos[nombre] = (this.estadisticas.eventos[nombre] || 0) + 1;
  }

  // Abrimos método: reparte las clases respetando las proporciones (siempre hay de las tres)
  siguienteClase() {
    const cuenta = { novato: 0, experimentado: 0, experto: 0 };
    for (const c of this.bots.values()) cuenta[c.perfil.clase]++;
    const total = this.bots.size + 1;
    let mejor = "experimentado", falta = -Infinity;
    for (const [clase, datos] of Object.entries(CLASES_BOT)) {
      const f = datos.parte * total - cuenta[clase] + Math.random() * 0.01;
      if (f > falta) { falta = f; mejor = clase; }
    }
    return mejor;
  } // Cerramos método siguienteClase

  // Abrimos método que saca a todos los bots (cuando no queda ningún jugador real)
  quitarTodos() {
    const nav = this.nav;
    for (const [socketFalso, cerebro] of this.bots) {
      this.sala.players.delete(socketFalso);
      if (this.sala.playersById) this.sala.playersById.delete(cerebro.player.id);
      this.sala.broadcast({ type: "leave", id: cerebro.player.id });
    }
    this.bots.clear();
    // Vaciamos la cola de rutas, campos compartidos y estado táctico de la sala
    this.colaRutas.clear();
    this.busquedaActiva = null;
    if (nav) {
      for (const c of this.campos.values()) nav.liberarCampo(c.campo);
    }
    this.campos.clear();
    this.reservas.clear();
    this.escuadrones.clear();
    this.ubicacionHumanos.clear();
    this.historialPos.clear();
    this.cupoRonda.clear();
    this.alertas.clear();
    this.bunkerCaido.clear();
    this.afueraDesde = 0;
    this.humanosAfuera = 0;
  } // Cerramos método quitarTodos

  // Abrimos método: retira 1 bot para hacer lugar a una persona real cuando la sala llega a maxPlayers
  quitarUnBot() {
    if (this.bots.size === 0) return false;
    let elegido = null;
    // Preferimos sacar un bot no crítico (y si hay alguno muerto, mejor aún)
    for (const par of this.bots.entries()) {
      const p = par[1].player;
      if (!p.alive) { elegido = par; break; }
      if (!this.esRolCritico(p)) elegido = par;
    }
    if (!elegido) elegido = this.bots.entries().next().value;
    if (!elegido) return false;
    const [socketFalso, cerebro] = elegido;
    this.olvidarRutas(cerebro);
    for (const [nodo, dueno] of this.reservas) if (dueno === cerebro) this.reservas.delete(nodo);
    this.historialPos.delete(cerebro.player.id);
    this.ubicacionHumanos.delete(cerebro.player.id);
    if (this.sala.granadas && typeof this.sala.granadas.limpiarJugador === "function") {
      this.sala.granadas.limpiarJugador(cerebro.player);
    }
    this.bots.delete(socketFalso);
    this.sala.players.delete(socketFalso);
    if (this.sala.playersById) this.sala.playersById.delete(cerebro.player.id);
    this.sala.broadcast({ type: "leave", id: cerebro.player.id });
    if (this.sala.roundState === "PLAYING") {
      this.sala.verificarFinDeRonda({ porDesconexion: true });
    }
    return true;
  } // Cerramos método quitarUnBot

  // Abrimos método: ubica a un jugador real en un spawn libre del mapa (evita posición vieja al revivir)
  // ("spawns": lista opcional de spawns permitidos)
  ubicarJugadorEnSpawn(player, spawns = null) {
    const nav = this.navegacion();
    if (!nav || !nav.spawns.length) return;
    const lista = spawns && spawns.length ? spawns : nav.spawns;
    const nodo = lista[Math.floor(Math.random() * lista.length)];
    const c = nav.centroNodo(nodo);
    const agachado = nav.esAgachado(nodo);
    const m = nav.aMundo([c[0], c[1], c[2] + (agachado ? OJOS_AGACHADO : OJOS_PARADO)]);
    player.x = m.x;
    player.y = m.y;
    player.z = m.z;
    player.yaw = azar(-Math.PI, Math.PI);
    player.pitch = 0;
    player.crouch = agachado;
    player.dirtyMove = true;
    this.historialPos.delete(player.id);
  } // Cerramos método ubicarJugadorEnSpawn

  // Abrimos método: manda a un jugador (bot o persona) a uno de los spawns más alejados de "otro" (la mitad más lejana del mapa).
  // En la ronda Survivor los que estaban al lado de él se convierten en zombies: sin esto le pegaban antes de que pudiera reaccionar
  ubicarLejosDe(player, otro) {
    const nav = this.navegacion();
    if (!nav || !nav.spawns.length) return;
    const o = this.origenDe(otro);
    const distancia = (n) => { const q = nav.punto(n); return Math.hypot(q[0] - o[0], q[1] - o[1]); };
    const lejanos = [...nav.spawns].sort((a, b) => distancia(b) - distancia(a)).slice(0, Math.ceil(nav.spawns.length / 2));
    const cerebro = this.cerebroDe(player);
    if (cerebro) this.reubicar(cerebro, true, lejanos);
    else this.ubicarJugadorEnSpawn(player, lejanos);
  } // Cerramos método ubicarLejosDe

  // Abrimos método: "cantidad" de lugares para aparecer parado alrededor de unos spawns, sin que dos jugadores queden encimados
  lugaresJunto(spawns, cantidad) {
    const nav = this.navegacion();
    const lugares = [...spawns];
    const ojos = (n) => { const q = nav.punto(n); return [q[0], q[1], q[2] + OJOS_PARADO]; };
    // Abrimos bucle: una vuelta por cada spawn, sumando de a un lugar por vuelta a la vista de él, hasta completar
    for (let sumo = true; sumo && lugares.length < cantidad;) {
      sumo = false;
      for (const s of spawns) {
        if (lugares.length >= cantidad) break;
        const [x, y, z] = nav.punto(s);
        const nodo = nav.nodosCerca(x, y, z, 220, 24).find((n) => !nav.esAgachado(n) && nav.seVen(ojos(s), ojos(n))
          && lugares.every((o) => { const a = nav.punto(o), b = nav.punto(n); return Math.hypot(a[0] - b[0], a[1] - b[1]) >= 64; }));
        if (nodo !== undefined) { lugares.push(nodo); sumo = true; }
      }
    } // Cerramos bucle de lugares
    return lugares;
  } // Cerramos método lugaresJunto

  // Abrimos método: pone a dos bandos frente a frente, cada uno en una punta del mapa (cuál le toca es al azar) y mirando hacia la otra
  ubicarEnfrentados(bandoA, bandoB) {
    const nav = this.navegacion();
    if (!nav || nav.spawns.length < 2) return;
    // El eje más largo del mapa, según los spawns
    const largo = (eje) => { const v = nav.spawns.map((n) => nav.punto(n)[eje]); return Math.max(...v) - Math.min(...v); };
    const eje = largo(0) >= largo(1) ? 0 : 1;
    const orden = [...nav.spawns].sort((a, b) => nav.punto(a)[eje] - nav.punto(b)[eje]);
    const porPunta = Math.max(1, Math.floor(orden.length / 4)); // el cuarto más alejado de cada lado (en zm_outpost, a 22 metros o más)
    const puntas = [orden.slice(0, porPunta), orden.slice(-porPunta)];
    if (Math.random() < 0.5) puntas.reverse();
    // Abrimos bucle de bandos
    for (const [bando, propios, ajenos] of [[bandoA, puntas[0], puntas[1]], [bandoB, puntas[1], puntas[0]]]) {
      const lugares = this.lugaresJunto(propios, bando.length);
      const frente = nav.aMundo(nav.punto(ajenos[Math.floor(ajenos.length / 2)]));
      bando.forEach((p, i) => {
        const lugar = [lugares[i % lugares.length]];
        const cerebro = this.cerebroDe(p);
        if (cerebro) this.reubicar(cerebro, true, lugar);
        else {
          this.ubicarJugadorEnSpawn(p, lugar);
          p.yaw = Math.atan2(p.x - frente.x, p.z - frente.z);
        }
      });
    } // Cerramos bucle de bandos
  } // Cerramos método ubicarEnfrentados

  // Abrimos método: limpia estado residual de un bot cuando cambia de rol en vivo (infección / Primer Zombie / Nemesis)
  alCambiarRol(player) {
    const cerebro = this.cerebroDe(player);
    if (!cerebro) return;
    this.olvidarRutas(cerebro);
    // Abrimos condicional: el que sale Survivor juega como veterano; el que deja de serlo vuelve a su personalidad (con la
    // escopeta como arma principal si la desbloqueó en el medio)
    if (player.role === ROLES.SURVIVOR) {
      cerebro.perfilPropio ||= cerebro.perfil;
      cerebro.perfil = crearPerfilSurvivor(cerebro.perfilPropio);
      cerebro.errorEn = Infinity; cerebro.errorHasta = 0; cerebro.afkEn = Infinity; cerebro.afkHasta = 0;
    } else if (cerebro.perfilPropio) {
      cerebro.perfilPropio.principal = cerebro.perfil.principal;
      cerebro.perfil = cerebro.perfilPropio;
      cerebro.perfilPropio = null;
    } // Cerramos condicional de personalidad
    // El Survivor se queda en el bunker que ya había elegido (salir a buscar otro lo dejaría a mitad de camino contra todos)
    if (player.role !== ROLES.SURVIVOR || cerebro.bunker < 0) {
      cerebro.bunker = -1;
      cerebro.puesto = -1;
    }
    cerebro.objetivo = null;
    cerebro.memoria.clear();
    cerebro.vistoDesde.clear();
    cerebro.pista = null;
    cerebro.rastroId = null;
    cerebro.camino = [];
    cerebro.repensarEn = 0;
    cerebro.tiroGranada = null;
    cerebro.panicoHasta = 0;
    cerebro.recargandoHasta = 0;
    cerebro.recargandoArma = null;
    cerebro.refugio = null;
    cerebro.escuadron = null;
    cerebro.directo = null;
    cerebro.bazookaApuntandoHasta = 0;
    cerebro.bazookaGuardarEn = 0;
    cerebro._rectaCache = null;
    cerebro.salidaCampo = null;
    cerebro.asedioCampo = null;
    cerebro.campoDestino = null;
    cerebro.mira = null;
    cerebro.mirarObjetivoId = null;
    if (esRolHumano(player.role) && player.weapon) {
      cerebro.arma = player.weapon;
      // El Survivor recibe la M249 con la caja llena (la munición de las otras armas ya la tenía desde el inicio de la ronda)
      const propia = obtenerArmaDeRol(player.role);
      if (propia) {
        (cerebro.municion ||= {})[propia.id] = propia.magSize || 30;
        (cerebro.reserva ||= {})[propia.id] = (CONFIG_MUNICION && CONFIG_MUNICION.modo) === "normal" ? (propia.resMax || 90) : Infinity;
      }
    }
  } // Cerramos método alCambiarRol

  // Abrimos método: pone al bot en un spawn al azar del mapa (inicio de ronda o respawn de zombie)
  // ("spawns": lista opcional de spawns permitidos)
  reubicar(cerebro, esRespawn = false, spawns = null) {
    const nav = this.navegacion();
    const lista = spawns && spawns.length ? spawns : nav.spawns;
    // Al teletransportarse, cualquier camino pedido desde la posición vieja ya no sirve
    this.olvidarRutas(cerebro);
    // Tampoco sirve su posición vieja para estimar la velocidad (daría un pico falso)
    this.historialPos.delete(cerebro.player.id);
    // Ni las tácticas que tenía en curso
    cerebro.refugio = null; cerebro.escuadron = null; cerebro.nem = null; cerebro.golpesRecibidos = [];
    cerebro.tiroGranada = null;
    cerebro.bazookaApuntandoHasta = 0;
    cerebro.bazookaGuardarEn = 0;
    cerebro._rectaCache = null;
    cerebro.salidaCampo = null;
    cerebro.asedioCampo = null;
    cerebro.campoDestino = null;
    cerebro.mira = null;
    cerebro.mirarObjetivoId = null;
    cerebro.sinDirectoHasta = 0;
    cerebro.trabasBunker = 0;
    cerebro.pistaNodo = -1;
    // Un spawn donde no haya nadie parado
    let nodo = lista[Math.floor(Math.random() * lista.length)];
    for (let i = 0; i < 12 && this.chocaConJugador(cerebro, nav.centroNodo(nodo), nav.esAgachado(nodo)); i++) {
      nodo = lista[Math.floor(Math.random() * lista.length)];
    }
    const c = nav.centroNodo(nodo);
    const e = cerebro.est;
    e.origen[0] = c[0]; e.origen[1] = c[1]; e.origen[2] = c[2];
    e.vel[0] = e.vel[1] = e.vel[2] = 0;
    e.enSuelo = false; e.agachado = nav.esAgachado(nodo); e.agachadoReal = nav.esAgachado(nodo);
    cerebro.camino = []; cerebro.nodoPrevio = nodo; cerebro.repensarEn = 0; cerebro.tramoFisico = null;
    // El sorteo de AFK corre al iniciar ronda, no cada vez que un zombie revive
    if (!esRespawn) {
      cerebro.afkEn = Math.random() < AJUSTES_BOTS.probAFK * cerebro.perfil.errores ? Date.now() / 1000 + azar(15, 90) : Infinity;
    }
    cerebro.posLibre = null;
    cerebro.afkHasta = 0; cerebro.pausaHasta = 0; cerebro.giroErrorHasta = 0; cerebro.bloqueadoSeg = 0;
    cerebro.memoria.clear(); cerebro.vistoDesde.clear(); cerebro.objetivo = null; cerebro.pista = null; cerebro.rastroId = null;
    cerebro.olfatoEn = Date.now() / 1000 + entre(AJUSTES_BOTS.olfatoSeg) * 0.5;
    cerebro.bunker = -1; cerebro.puesto = -1; cerebro.errorHasta = 0; cerebro.moverEnBunkerEn = 0;
    cerebro.errorEn = Math.random() < AJUSTES_BOTS.probErrorHumano * cerebro.perfil.errores ? Date.now() / 1000 + azar(25, 95) : Infinity;
    cerebro.decidirEn = 0; cerebro.inicioRonda = Date.now() / 1000; cerebro.llegoRegistrado = false;
    cerebro.panicoHasta = 0; cerebro.bajoPresion = false; cerebro.kiteEn = 0; cerebro.oleadaHasta = 0; cerebro.oleadaEn = 0; cerebro.cazaId = null; cerebro.rutaHacia = null; cerebro.cerco = null; cerebro.manadaEn = 0; cerebro.pasitoEn = 0;
    cerebro.prohibidos = new Map(); cerebro.reeligioNemesis = false; cerebro.huyoDe = -99; cerebro.huidas = 0;
    cerebro.empujado = false; cerebro.empujadoHasta = 0; cerebro.destrabeHasta = 0;
    cerebro.filaAccion = null; cerebro.filaHasta = 0; cerebro.filaSeg = 0;
    cerebro.prefiereSueltosHasta = 0; cerebro.proximaCubierta = 0;
    if (cerebro.trabas) cerebro.trabas.clear();
    cerebro.umbralRecarga = azar(0.4, 0.7);
    cerebro.recargandoArma = null;
    // Armas: cargadores llenos y en la mano el arma que prefiere este bot
    const p = cerebro.player;
    // Al empezar la ronda revisa si ya desbloqueó la escopeta (puede pasar a ser su arma principal)
    this.revisarArmaNivel(cerebro);
    // Reserva igual que un jugador: finita en modo "normal", infinita en "reserva" y en "cargador"
    const modoMunicion = (CONFIG_MUNICION && CONFIG_MUNICION.modo) || "reserva";
    cerebro.municion = {};
    cerebro.reserva = {};
    // Abrimos bucle: cargadores llenos y reserva para cada arma que puede llevar un bot
    for (const id of ["ak47", "deagle", AJUSTES_BOTS.armaEscopeta]) {
      const a = obtenerArmaServidor(id);
      if (!a || a.id !== id) continue;
      cerebro.municion[id] = a.magSize || 30;
      cerebro.reserva[id] = modoMunicion === "normal" ? (a.resMax || 90) : Infinity;
    } // Cerramos bucle de armas
    cerebro.recargandoHasta = 0; cerebro.cambioHasta = 0;
    cerebro.arma = cerebro.perfil.principal;
    if (esRolHumano(p.role)) {
      p.weapon = cerebro.arma;
      // Si los zombies vienen ganando, los humanos con experiencia "compran" chaleco al empezar la ronda
      const e = this.equilibrio || 0;
      if (cerebro.perfil.clase !== "novato" && e > 0.4) p.armorHits = Math.max(p.armorHits || 0, e > 0.9 ? 2 : 1);
    }
    p.yaw = azar(-Math.PI, Math.PI);
    this.escribirPosicion(cerebro);
  } // Cerramos método reubicar

  // Abrimos método que se llama al empezar cada ronda: todos a un spawn y se sortean de nuevo los grupos de bunker
  reubicarTodos() {
    this.escuadrones.clear();
    this.ubicacionHumanos.clear();
    this.reservas.clear();
    this.afueraDesde = 0;
    this.humanosAfuera = 0;
    const nav = this.nav;
    if (nav) {
      for (const c of this.campos.values()) nav.liberarCampo(c.campo);
    }
    this.campos.clear();
    this.colaRutas.clear();
    this.busquedaActiva = null;
    // Entre rondas purgamos saltos cuya prohibición venció y cuentas de fallas viejas (sesiones largas)
    const ahora = Date.now() / 1000;
    for (const [clave, vence] of this.tramosRotos) if (vence <= ahora) this.tramosRotos.delete(clave);
    for (const [clave, registro] of this.fallasTramo) if (ahora - registro.desde > 120) this.fallasTramo.delete(clave);
    this.historialPos.clear(); // posiciones viejas (y de jugadores que ya se fueron)
    this.cupoRonda.clear();
    this.alertas.clear();
    this.bunkerCaido.clear();
    for (const cerebro of this.bots.values()) this.reubicar(cerebro);
  } // Cerramos método reubicarTodos

  // Abrimos método: si el jugador es un bot, lo manda a un spawn (se usa al revivir)
  reubicarSiEsBot(player) {
    const c = this.cerebroDe(player);
    if (c) this.reubicar(c, true);
  } // Cerramos método reubicarSiEsBot

  // Abrimos método: una bala empuja al bot zombie hacia atrás (como le pasa a un jugador zombie)
  // "datos": { danioArma, distanciaMundo, cabeza } (si falta, empuje base como antes)
  empujar(player, dx, dz, datos = {}) {
    const cerebro = this.cerebroDe(player);
    if (!cerebro) return;
    const largo = Math.hypot(dx, dz);
    if (largo < 1e-4) return;
    const A = AJUSTES_BOTS;
    // Proporcional al arma (la Desert empuja más que la AK)
    const porArma = (datos.danioArma || A.empujeDanioReferencia) / A.empujeDanioReferencia;
    // Cae con la distancia (de lejos la bala empuja menos)
    const distancia = datos.distanciaMundo ? datos.distanciaMundo / this.navegacion().escala : 0;
    const [cerca, lejos, minimo] = A.empujeCaida;
    const porDistancia = 1 - (1 - minimo) * Math.min(1, Math.max(0, (distancia - cerca) / (lejos - cerca)));
    // Resistencia al empuje del rol (Nemesis 0.05: casi nada). Ojo: 0 es válido, no se reemplaza por 1
    const resistencia = (player.stats && typeof player.stats.knockbackMult === "number") ? player.stats.knockbackMult : 1;
    if (resistencia <= 0) return;
    // En el aire o durante saltos de tramoFisico se aplica la mitad del empuje (igual que a los jugadores reales)
    const factorAire = !cerebro.est.enSuelo ? 0.5 : 1;
    const fuerza = A.empujeBala * porArma * porDistancia * (datos.cabeza ? A.empujeCabeza : 1)
      * resistencia * factorAire * (1 + 0.6 * Math.max(0, this.equilibrio));
    const antes = Math.hypot(cerebro.est.vel[0], cerebro.est.vel[1]);
    // Física hasta que se disipe el empujón (mínimo 0,1 s para que se note, máximo 0,8 s)
    if (!cerebro.tramoFisico) {
      const ahoraEmpuje = Date.now() / 1000;
      cerebro.empujadoHasta = ahoraEmpuje + 0.1;
      if (!cerebro.empujado) cerebro.empujeDesde = ahoraEmpuje;
      cerebro.empujado = true;
    } else {
      // Marcamos que lo balearon en pleno salto para no culpar ni penalizar el tramo de la red
      cerebro.tramoFisico.empujado = true;
    }
    // El mundo del juego usa z = -y del mapa
    cerebro.est.vel[0] += (dx / largo) * fuerza;
    cerebro.est.vel[1] += (-dz / largo) * fuerza;
    // Tope: varias balas seguidas no lo mandan volando. El tope también se escala con la resistencia (si no, 19
    // humanos tirándole al Nemesis lo arrastraban igual que a un zombie común) y nunca le quita su propia carrera
    const tope = Math.max(antes, A.empujeVelocidadMax * resistencia);
    const h = Math.hypot(cerebro.est.vel[0], cerebro.est.vel[1]);
    if (h > tope) { cerebro.est.vel[0] *= tope / h; cerebro.est.vel[1] *= tope / h; }
  } // Cerramos método empujar

  // === Campo de Fuerza (las reglas están en granadas.js; acá, cómo lo viven los bots) ===

  // Abrimos método: cuánto se metió un casco (en el mapa) en un campo; 0 o menos = afuera. Devuelve unidades del mapa
  metidoEnCampoDe(campo, o, agachado) {
    const e = this.navegacion().escala;
    return metidoEnCampo(campo, o[0] * e, (o[2] - (agachado ? 18 : 36)) * e, -o[1] * e, (agachado ? 36 : 72) * e) / e;
  } // Cerramos método metidoEnCampoDe

  // Abrimos método: antes de moverse, la cúpula empuja hacia afuera al zombie que quedó adentro cuando se encendió
  sacarDeCampos(cerebro, ahora) {
    const g = this.sala.granadas;
    if (g.camposFuerza.size === 0 || !esRolZombie(cerebro.player.role)) { cerebro.salidaCampo = null; return; }
    const est = cerebro.est;
    // Abrimos bucle sobre los campos encendidos
    for (const campo of g.camposFuerza.values()) {
      if (!g.campoFrena(campo, cerebro.player)) continue;
      const metido = this.metidoEnCampoDe(campo, est.origen, est.agachadoReal);
      if (metido <= 0) continue;
      const e = this.navegacion().escala;
      // Hacia afuera desde el centro; si una pared no lo deja, va probando para los costados
      let s = cerebro.salidaCampo;
      if (!s || s.id !== campo.id) s = cerebro.salidaCampo = { id: campo.id, giro: 0, metido: Infinity, desde: ahora, encendio: ahora, caminando: false };
      if (s.caminando && ahora - s.desde < 3 && (cerebro.camino.length || cerebro.tramoFisico) && !g.estaCongelado(cerebro.player, ahora)) return; // está saliendo por su cuenta
      if (ahora - s.desde > 0.25) {
        if (s.metido - metido < 4) s.giro = s.giro > 0 ? -s.giro : -s.giro + 0.7;
        s.metido = metido; s.desde = ahora;
        // Encerrado contra una pared (un cuarto sin otra puerta): busca por la red de caminos el punto de afuera más fácil de alcanzar y sale caminando
        // (congelado o ausente no camina: a ese lo sigue empujando la cúpula)
        if (ahora - s.encendio > 0.8 && !cerebro.tramoFisico && !g.estaCongelado(cerebro.player, ahora) && ahora >= (cerebro.afkHasta || 0)) {
          const camino = this.caminoFueraDelCampo(cerebro, campo);
          if (camino) {
            s.caminando = true;
            this.olvidarRutas(cerebro);
            cerebro.camino = camino; cerebro.nodoPrevio = this.nodoActual(cerebro); cerebro.saltoListoEn = 0;
            cerebro.directo = null; cerebro.empujado = false; cerebro.empujadoHasta = 0;
            est.vel[0] = est.vel[1] = 0;
            return;
          }
        }
      }
      s.caminando = false;
      let dx = est.origen[0] - campo.x / e, dy = est.origen[1] + campo.z / e;
      if (Math.hypot(dx, dy) < 2) { dx = Math.sin(cerebro.player.id); dy = Math.cos(cerebro.player.id); }
      const ang = Math.atan2(dy, dx) + Math.max(-2.8, Math.min(2.8, s.giro));
      est.vel[0] = Math.cos(ang) * AJUSTES_BOTS.campoEmpuje;
      est.vel[1] = Math.sin(ang) * AJUSTES_BOTS.campoEmpuje;
      // Con física libre: si estaba en un salto de la red, lo suelta
      if (cerebro.tramoFisico) {
        if (this.reservas.get(cerebro.tramoFisico.nodo) === cerebro) this.reservas.delete(cerebro.tramoFisico.nodo);
        cerebro.tramoFisico = null;
      }
      cerebro.camino = []; cerebro.directo = null; cerebro.repensarEn = 0;
      if (!cerebro.empujado) cerebro.empujeDesde = ahora;
      cerebro.empujado = true;
      cerebro.empujadoHasta = ahora + 0.1;
      return;
    } // Cerramos bucle de campos
    cerebro.salidaCampo = null; // está afuera de todos
  } // Cerramos método sacarDeCampos

  // Abrimos método: camino por la red desde adentro de un campo hasta el punto de afuera más cercano (null si no hay)
  caminoFueraDelCampo(cerebro, campo) {
    const nav = this.navegacion(), e = nav.escala;
    const desde = this.nodoActual(cerebro);
    const cx = campo.x / e, cy = -campo.z / e, r = campo.radio / e;
    const yo = cerebro.est.origen;
    // Un puñado de puntos repartidos alrededor de la cúpula, del más cercano al más lejano
    const puntos = nav.nodosCerca(cx, cy, campo.y / e, r + 60, 90, false).filter((n) => {
      const c = nav.centroNodo(n);
      return this.metidoEnCampoDe(campo, c, nav.esAgachado(n)) < -6;
    }).map((n) => { const q = nav.punto(n); return { n, d: Math.hypot(q[0] - yo[0], q[1] - yo[1]), ang: Math.floor(Math.atan2(q[1] - cy, q[0] - cx) / 0.8) }; })
      .sort((a, b) => a.d - b.d);
    const vistos = new Set();
    let mejor = null;
    // Abrimos bucle: uno por sector (como mucho 8 búsquedas cortas)
    for (const p of puntos) {
      if (vistos.has(p.ang)) continue;
      vistos.add(p.ang);
      const camino = nav.buscarCamino(desde, p.n);
      if (camino && camino.length && camino[camino.length - 1] === p.n && (!mejor || camino.length < mejor.length)) mejor = camino;
    } // Cerramos bucle de sectores
    return mejor;
  } // Cerramos método caminoFueraDelCampo

  // Abrimos método: después de moverse, el que se metió en un campo queda apoyado en el borde (resbala por la cúpula como por una pared)
  frenarEnCampos(cerebro, antes, agachadoAntes) {
    const g = this.sala.granadas;
    if (g.camposFuerza.size === 0 || !esRolZombie(cerebro.player.role)) return;
    const est = cerebro.est, o = est.origen, e = this.navegacion().escala;
    let toco = false;
    // Abrimos bucle sobre los campos encendidos
    for (const campo of g.camposFuerza.values()) {
      if (!g.campoFrena(campo, cerebro.player)) continue;
      const metido = this.metidoEnCampoDe(campo, o, est.agachadoReal);
      if (metido <= 0 || this.metidoEnCampoDe(campo, antes, agachadoAntes) > 1) continue; // está afuera, o ya estaba adentro (lo saca sacarDeCampos)
      const cx = campo.x / e, cy = -campo.z / e;
      const d = Math.hypot(o[0] - cx, o[1] - cy) || 1;
      const nx = (o[0] - cx) / d, ny = (o[1] - cy) / d;
      const afuera = [o[0] + nx * (metido + 0.1), o[1] + ny * (metido + 0.1), o[2]];
      const lugar = this.pasoLibre(est.agachadoReal ? 3 : 1, o, afuera) ? afuera : antes;
      o[0] = lugar[0]; o[1] = lugar[1];
      const contra = est.vel[0] * nx + est.vel[1] * ny;
      if (contra < 0) { est.vel[0] -= contra * nx; est.vel[1] -= contra * ny; }
      if (cerebro.tramoFisico) cerebro.tramoFisico.empujado = true; // si por esto erra el salto, el tramo no tiene la culpa
      toco = true;
    } // Cerramos bucle de campos
    if (toco) this.escribirPosicion(cerebro);
  } // Cerramos método frenarEnCampos

  // Abrimos método: el campo encendido más cercano al que este humano llega antes de que se apague (null si ninguno)
  campoCercano(cerebro, ahora) {
    const g = this.sala.granadas;
    if (g.camposFuerza.size === 0) return null;
    const p = cerebro.player, e = this.navegacion().escala;
    let mejor = null, mejorD = AJUSTES_BOTS.campoRefugio * e;
    for (const campo of g.camposFuerza.values()) {
      if (campo.nemesisPasa) continue;
      const d = Math.hypot(campo.x - p.x, campo.z - p.z);
      if (d < mejorD && Math.abs(campo.y - (p.y - 1.3)) < 1.2 && campo.hasta - ahora > d / 6 + 2) { mejor = campo; mejorD = d; }
    }
    return mejor;
  } // Cerramos método campoCercano

  // Abrimos método: ¿un compañero ya tiró (o está tirando) un campo al lado suyo? Entonces no gasta el propio
  campoEnCaminoCerca(cerebro) {
    const yo = cerebro.est.origen;
    const cerca = 1.8 * obtenerArmaServidor("campo").granada.radio;
    for (const gr of this.sala.granadas.enVuelo.values()) {
      if (gr.arma === "campo" && Math.hypot(gr.pos[0] - yo[0], gr.pos[1] - yo[1]) < cerca && Math.abs(gr.pos[2] - yo[2]) < 90) return true;
    }
    for (const otro of this.bots.values()) {
      if (otro === cerebro || !otro.tiroGranada || otro.tiroGranada.tipo !== "campo" || otro.tiroGranada.fase !== "seguro" || !otro.player.alive) continue;
      const q = otro.est.origen;
      if (Math.hypot(q[0] - yo[0], q[1] - yo[1]) < cerca && Math.abs(q[2] - yo[2]) < 60) return true;
    }
    return false;
  } // Cerramos método campoEnCaminoCerca

  // Abrimos método: humano bot y campos de fuerza. Si está adentro de uno se queda y dispara desde ahí; si lo persiguen y hay uno cerca, corre
  // a meterse. Devuelve true si eso es lo que hace en este tick
  usarCampo(cerebro, objetivo, ahora) {
    const g = this.sala.granadas;
    if (g.camposFuerza.size === 0) return false;
    const nav = this.navegacion(), e = nav.escala, p = cerebro.player;
    let campo = g.campoQueProtege(p);
    if (campo && (campo.nemesisPasa || campo.hasta - ahora < AJUSTES_BOTS.campoSalirSeg)) return false;
    if (!campo) {
      if (!objetivo || objetivo.d > AJUSTES_BOTS.campoDistancia) return false;
      campo = this.campoCercano(cerebro, ahora);
      if (!campo) return false;
      this.anotar(cerebro, "corrioAUnCampo");
    }
    const cx = campo.x / e, cy = -campo.z / e;
    const lejos = Math.hypot(cerebro.est.origen[0] - cx, cerebro.est.origen[1] - cy);
    cerebro.brincar = false;
    // Abrimos condicional: ya está bien adentro → quieto; si está en el borde o afuera, va hacia el medio
    if (lejos < 72) {
      cerebro.quieto = true;
      cerebro.camino = [];
    } else if (cerebro.campoDestino !== campo.id || (cerebro.camino.length === 0 && !this.tieneRutaPendiente(cerebro))) {
      cerebro.campoDestino = campo.id;
      // Cada uno a su lugar cerca del medio (no todos al mismo punto)
      const ang = p.id * 2.4;
      this.irA(cerebro, nav.nodoCercano(cx + Math.cos(ang) * 40, cy + Math.sin(ang) * 40, campo.y / e));
    } // Cerramos condicional de lugar
    cerebro.repensarEn = ahora + 1;
    return true;
  } // Cerramos método usarCampo

  // Abrimos método: zombie bot frente a un humano protegido. Le pega a la cúpula un rato y después busca a otro; si no hay otro, el que
  // tiene experiencia espera a cubierto a que se apague. Devuelve true si eso ocupó el tick
  asediarCampo(socketFalso, cerebro, presa, campo, ahora) {
    const g = this.sala.granadas, p = cerebro.player, e = this.navegacion().escala;
    const yo = cerebro.est.origen;
    const borde = -this.metidoEnCampoDe(campo, yo, cerebro.est.agachadoReal);
    const clase = cerebro.perfil.clase;
    // Abrimos condicional: recién se encuentra con este campo → cuánto va a insistir
    if (!cerebro.asedioCampo || cerebro.asedioCampo.id !== campo.id) {
      cerebro.asedioCampo = { id: campo.id, hasta: 0, insiste: entre(AJUSTES_BOTS.campoGolpesSeg[clase] || [1, 3]) };
    } // Cerramos condicional de campo nuevo
    const a = cerebro.asedioCampo;
    if (borde > 26) return false; // todavía no llegó a la cúpula: sigue acercándose como siempre
    if (!a.hasta) a.hasta = ahora + a.insiste;
    // Abrimos condicional: se cansó de pegarle → otra presa o a cubierto
    if (ahora >= a.hasta) {
      let otros = 0;
      for (const j of this._vivos || []) if (esRolHumano(j.role) && !g.campoQueProtege(j, p)) otros++;
      if (otros > 0) {
        for (const j of this._vivos) if (esRolHumano(j.role) && g.campoQueProtege(j, p) === campo) cerebro.prohibidos.set(j.id, campo.hasta);
        cerebro.objetivo = null; cerebro.rastroId = null; cerebro.camino = []; cerebro.repensarEn = 0;
        this.anotar(cerebro, "dejoElCampo");
        return false;
      }
      if (clase !== "novato" && campo.hasta - ahora > 1.5) {
        const n = this.buscarCobertura(cerebro);
        a.hasta = ahora + 2;
        if (n >= 0) { this.irARefugio(cerebro, n, Math.max(0.5, campo.hasta - ahora - 1), "campo"); return this.manejarRefugio(cerebro, presa, ahora); }
      }
    } // Cerramos condicional de insistencia
    // Se queda pegado a la cúpula tirando zarpazos (en cada pantalla la cúpula brilla donde le pegan)
    cerebro.directo = null; cerebro.camino = []; cerebro.quieto = true; cerebro.brincar = false;
    cerebro.posFrenado = null;
    if (ahora >= cerebro.proximaGarra && !g.estaCongelado(p, ahora) && !p.bazookaActiva) {
      cerebro.proximaGarra = ahora + (p.role === ROLES.NEMESIS ? AJUSTES_BOTS.pausaGarraNemesisSeg : AJUSTES_BOTS.pausaGarraSeg) * azar(1, 1.7);
      this.sala.broadcast({ type: "zombie_swing", id: p.id, enAire: true }, socketFalso);
      p.ultimoAtaqueEn = ahora;
      this.anotar(cerebro, "golpesAlCampo");
    }
    return true;
  } // Cerramos método asediarCampo

  // Helper para guardar snapshot de coordenadas en memoria sin conservar referencia viva (evita wallhack de 5s)
  guardarMemoria(cerebro, id, o, ahora, visto, jitter = 0) {
    const ox = jitter ? o[0] + azar(-jitter, jitter) : o[0];
    const oy = jitter ? o[1] + azar(-jitter, jitter) : o[1];
    const oz = o[2];
    const prev = cerebro.memoria.get(id);
    if (prev) {
      prev.o[0] = ox; prev.o[1] = oy; prev.o[2] = oz;
      prev.t = ahora;
      prev.visto = visto;
    } else {
      cerebro.memoria.set(id, { o: [ox, oy, oz], t: ahora, visto });
    }
  }

  // Abrimos método: a un bot le pegaron → sabe de dónde vino (se da vuelta a buscar al que le disparó)
  alSerHerido(victima, atacante) {
    const ahora = Date.now() / 1000;
    // Momento del último impacto recibido (el Nemesis baleado se delata en la oscuridad)
    if (victima) victima.ultimoHeridoEn = ahora;
    const c = this.cerebroDe(victima);
    if (!c || !atacante) return;
    this.guardarMemoria(c, atacante.id, this.origenDe(atacante), ahora, false, 0);
    c.heridoEn = ahora;
    // Para saber si está "bajo fuego sostenido" (tácticas de desistir y de cubrirse)
    (c.golpesRecibidos ||= []).push(c.heridoEn);
    if (c.golpesRecibidos.length > 12) c.golpesRecibidos.shift();
  } // Cerramos método alSerHerido

  // Abrimos método: alguien disparó → los zombies que estén cerca lo oyen (throttle 0.3s por tirador)
  oirDisparo(tirador) {
    if (!tirador || !tirador.alive) return;
    const ahora = Date.now() / 1000;
    if (tirador._oidoEn && ahora - tirador._oidoEn < 0.3) return;
    tirador._oidoEn = ahora;
    const o = this.origenDe(tirador);
    // Si disparó un jugador humano real desde un bunker, avisamos a los bots compañeros del mismo bunker hacia dónde tira
    if (!tirador.bot && esRolHumano(tirador.role)) {
      const bTirador = this.bunkerDeJugador(tirador);
      if (bTirador >= 0) {
        const cp = Math.cos(tirador.pitch || 0);
        const fx = -Math.sin(tirador.yaw || 0) * cp;
        const fy = Math.cos(tirador.yaw || 0) * cp;
        const fz = Math.sin(tirador.pitch || 0);
        this.alertas.set(bTirador, { o: [o[0] + fx * 350, o[1] + fy * 350, o[2] + 10 + fz * 350], t: ahora });
      }
    }
    const maxSq = AJUSTES_BOTS.oidoDisparos * AJUSTES_BOTS.oidoDisparos;
    for (const c of this.bots.values()) {
      if (c.player === tirador || !c.player.alive || !esRolZombie(c.player.role)) continue;
      const yo = c.est.origen;
      const dx = o[0] - yo[0], dy = o[1] - yo[1], dz = o[2] - yo[2];
      if (dx * dx + dy * dy + dz * dz > maxSq) continue;
      const previo = c.memoria.get(tirador.id);
      if (previo && previo.visto && ahora - previo.t < 1) continue; // lo está viendo: no hace falta
      this.guardarMemoria(c, tirador.id, o, ahora, false, 90);
    }
  } // Cerramos método oirDisparo

  // Abrimos método que copia la posición de la física al jugador (solo marca dirtyMove si algo cambió; Math.round evita strings toFixed)
  escribirPosicion(cerebro) {
    const nav = this.navegacion();
    const o = cerebro.est.origen;
    const ojos = cerebro.est.agachadoReal ? OJOS_AGACHADO : OJOS_PARADO;
    const p = cerebro.player;
    const esc100 = nav.escala * 100;
    const nx = Math.round(o[0] * esc100) / 100;
    const ny = Math.round((o[2] + ojos) * esc100) / 100;
    const nz = Math.round(-o[1] * esc100) / 100;
    const ncrouch = Boolean(cerebro.est.agachadoReal);
    const ninAir = !cerebro.est.enSuelo;
    const nyaw = Math.round((p.yaw || 0) * 1000) / 1000;
    const npitch = Math.round((p.pitch || 0) * 1000) / 1000;
    if (nx !== p.x || ny !== p.y || nz !== p.z || ncrouch !== p.crouch || ninAir !== p.inAir || nyaw !== p._yawSnap || npitch !== p._pitchSnap) {
      p.x = nx;
      p.y = ny;
      p.z = nz;
      p.crouch = ncrouch;
      p.inAir = ninAir;
      p._yawSnap = nyaw;
      p._pitchSnap = npitch;
      p.dirtyMove = true;
    }
  } // Cerramos método escribirPosicion

  // Abrimos método: origen del casco (unidades) de cualquier jugador (cero alocaciones: bots devuelven est.origen, reales usan caché)
  origenDe(jugador) {
    const c = jugador && jugador.__cerebroBot;
    if (c) return c.est.origen;
    const nav = this.navegacion();
    let cache = jugador._origenMapa;
    if (!cache) {
      cache = [0, 0, 0];
      Object.defineProperty(jugador, "_origenMapa", { value: cache, enumerable: false });
      Object.defineProperty(jugador, "_origenKey", { value: "", enumerable: false, writable: true });
    }
    if (jugador._omX !== jugador.x || jugador._omY !== jugador.y || jugador._omZ !== jugador.z || jugador._omC !== jugador.crouch) {
      const invE = 1 / nav.escala;
      cache[0] = jugador.x * invE;
      cache[1] = -jugador.z * invE;
      cache[2] = jugador.y * invE - (jugador.crouch ? OJOS_AGACHADO : OJOS_PARADO);
      jugador._omX = jugador.x;
      jugador._omY = jugador.y;
      jugador._omZ = jugador.z;
      jugador._omC = jugador.crouch;
    }
    return cache;
  } // Cerramos método origenDe

  pies(cerebro) {
    return cerebro.est.origen[2] - (cerebro.est.agachadoReal ? 18 : 36);
  }

  nodoActual(cerebro) {
    const o = cerebro.est.origen;
    return this.navegacion().nodoCercano(o[0], o[1], this.pies(cerebro));
  }

  // Abrimos el método principal: se llama 20 veces por segundo desde el bucle de snapshots
  actualizar(dt, ahora = Date.now() / 1000) {
    if (this.bots.size === 0) return;
    this._tickId++;
    const jugando = this.sala.roundState === "PLAYING";
    // Cacheamos lista plana de jugadores vivos y conteos por bando una sola vez por tick
    const vivos = (this._vivos ||= []);
    vivos.length = 0;
    let vivosH = 0, vivosZ = 0;
    for (const j of this.sala.players.values()) {
      if (!j.alive || j.role === ROLES.SPECTATOR) continue;
      vivos.push(j);
      if (esRolZombie(j.role)) vivosZ++;
      else if (esRolHumano(j.role)) vivosH++;
    }
    this._vivosH = vivosH;
    this._vivosZ = vivosZ;
    // Primero se reparten los caminos pedidos en el tick anterior (con presupuesto fijo)
    this.procesarRutas(ahora);
    // Cada segundo: dónde están los humanos (bunker o afuera) y escuadrones de asedio
    if (jugando && ahora >= this.asedioEn) { this.asedioEn = ahora + 1; this.actualizarAsedio(ahora); }
    // Abrimos bucle de bots
    for (const [socketFalso, cerebro] of this.bots) {
      const p = cerebro.player;
      if (!p.alive || p.role === ROLES.SPECTATOR) {
        // Si murió a mitad de un salto, liberamos al instante su reserva para no trabar a los demás
        if (cerebro.tramoFisico) {
          if (this.reservas.get(cerebro.tramoFisico.nodo) === cerebro) this.reservas.delete(cerebro.tramoFisico.nodo);
          cerebro.tramoFisico = null;
        }
        continue;
      }
      try {
        // AFK: solo chequeamos esRolCritico cuando realmente dispara o está activo (O(1) con conteos cacheados)
        if ((jugando && ahora >= cerebro.afkEn) || ahora < cerebro.afkHasta) {
          const critico = p.role === ROLES.NEMESIS || p.esPrimerZombie || (esRolZombie(p.role) ? this._vivosZ <= 1 : this._vivosH <= 1);
          if (jugando && ahora >= cerebro.afkEn) {
            cerebro.afkEn = Infinity;
            if (!critico) {
              cerebro.afkHasta = ahora + entre(AJUSTES_BOTS.afkDuracionSeg);
              console.log(`[BOT] ${p.name} quedó AFK`);
            } else {
              this.evento("afk_evitado_por_rol_critico");
            }
          }
          if (critico && ahora < cerebro.afkHasta) { cerebro.afkHasta = 0; this.evento("afk_cortado_por_rol_critico"); }
        }
        // Al llegar a nivel 3 algunos bots eligen una enfermera (una sola vez por bot)
        this.revisarClaseZombie(socketFalso, cerebro);
        // Si sube de nivel en plena ronda puede adoptar la escopeta (la saca cuando esté tranquilo)
        this.revisarArmaNivel(cerebro);
        if (ahora < cerebro.afkHasta) {
          cerebro.mirar = null; cerebro.directo = null; cerebro.quieto = true; cerebro.objetivo = null;
        } else {
          if (jugando) this.percibir(cerebro, ahora);
          if (esRolZombie(p.role)) {
            if (jugando) this.pensarZombie(socketFalso, cerebro, ahora);
            else { cerebro.quieto = true; cerebro.camino = []; cerebro.mirar = null; cerebro.directo = null; }
          } else {
            this.pensarHumano(socketFalso, cerebro, ahora, jugando);
          }
          // Errores chiquitos: frenarse un instante o darse vuelta sin querer (nunca en medio de un combate, salto ni en el Nemesis)
          const enCombate = Boolean(cerebro.objetivo || cerebro.directo || cerebro.tramoFisico || p.role === ROLES.NEMESIS);
          if (!enCombate && Math.random() < dt * AJUSTES_BOTS.pausasPorSeg * cerebro.perfil.errores) {
            cerebro.pausaHasta = ahora + azar(0.4, 1.4);
          }
          if (p.role !== ROLES.NEMESIS && Math.random() < dt * AJUSTES_BOTS.giradasPorSeg * cerebro.perfil.errores) {
            cerebro.giroErrorHasta = ahora + azar(0.6, 1.5);
            cerebro.giroErrorYaw = p.yaw + Math.PI + azar(-0.7, 0.7);
          }
          if (ahora < cerebro.giroErrorHasta && !cerebro.objetivo) {
            const o = cerebro.est.origen;
            cerebro.mirar = [o[0] - Math.sin(cerebro.giroErrorYaw) * 200, o[1] + Math.cos(cerebro.giroErrorYaw) * 200, o[2]];
            cerebro.giro = 5;
          }
        }
        this.sacarDeCampos(cerebro, ahora);
        const o = cerebro.est.origen;
        _antesCampoBot[0] = o[0]; _antesCampoBot[1] = o[1]; _antesCampoBot[2] = o[2];
        const agachadoAntes = cerebro.est.agachadoReal;
        this.mover(cerebro, dt, ahora);
        this.frenarEnCampos(cerebro, _antesCampoBot, agachadoAntes);
        this.asegurarFueraDeParedes(cerebro);
      } catch (e) {
        console.error("[BOT ERROR]", (e && e.stack) || e);
      }
    } // Cerramos bucle de bots
  } // Cerramos método actualizar

  // === Percepción: solo lo que se ve (con campo de visión y sin atravesar paredes) o se oye ===
  percibir(cerebro, ahora) {
    if (ahora < cerebro.percibirEn) return;
    // Cada bot mira el mundo a su propio ritmo (así no reaccionan todos en el mismo instante)
    cerebro.percibirEn = ahora + azar(0.18, 0.32);
    const nav = this.navegacion();
    const p = cerebro.player;
    const zombie = esRolZombie(p.role);
    const yo = cerebro.est.origen;
    const ojos = [yo[0], yo[1], yo[2] + (cerebro.est.agachadoReal ? OJOS_AGACHADO : OJOS_PARADO)];
    const adelanteX = -Math.sin(p.yaw), adelanteY = Math.cos(p.yaw);
    let mejor = null;
    const candidatos = [];
    // Abrimos bucle: todos los enemigos vivos con su distancia (y de paso actualizamos su velocidad estimada)
    for (const otro of this.sala.players.values()) {
      if (otro === p || !otro.alive || otro.role === ROLES.SPECTATOR) continue;
      if (zombie ? !esRolHumano(otro.role) : !esRolZombie(otro.role)) continue;
      const o = this.origenDe(otro);
      const d = Math.hypot(o[0] - yo[0], o[1] - yo[1], o[2] - yo[2]);
      if (d > AJUSTES_BOTS.alcanceMaximo) continue;
      this.velocidadDe(otro, o, ahora);
      candidatos.push({ jugador: otro, o, d });
    } // Cerramos bucle de candidatos
    candidatos.sort((a, b) => a.d - b.d);
    const visibles = [];
    // A2: no hay un tope de "los 4 más cercanos" (antes un enemigo detrás de una pared tapaba a los demás).
    // Se revisan todos de cerca a lejos: primero lo barato (cono, oído, luz) y recién después la línea de visión;
    // se deja de mirar al juntar suficientes visibles según el rol y la clase
    const clase = cerebro.perfil.clase;
    const suficientes = p.role === ROLES.NEMESIS ? AJUSTES_BOTS.vistosNemesis
      : zombie ? (AJUSTES_BOTS.vistosZombie[clase] || 4) : AJUSTES_BOTS.vistosHumano;
    const presupuestoRayos = { usados: 0 };
    // Abrimos bucle de candidatos ordenados por distancia
    for (const c of candidatos) {
      if (visibles.length >= suficientes || presupuestoRayos.usados >= AJUSTES_BOTS.maxRayosPercepcion) break;
      const hx = c.o[0] - yo[0], hy = c.o[1] - yo[1];
      const h = Math.hypot(hx, hy) || 1;
      const dentroDelCampo = (hx * adelanteX + hy * adelanteY) / h >= COS_MITAD_CAMPO;
      if (!dentroDelCampo && c.d > AJUSTES_BOTS.oidoCerca) continue;
      // C5: ¿hay luz suficiente para verlo a esta distancia? (de cerca se lo oye y se lo nota igual)
      if (c.d > AJUSTES_BOTS.oidoCerca && c.d > this.alcanceVision(cerebro, c, ahora, presupuestoRayos)) continue;
      presupuestoRayos.usados++;
      // Rayo al pecho; si está tapado, uno de respaldo a la cabeza (alguien que asoma solo la cabeza detrás de una caja)
      if (!nav.seVen(ojos, [c.o[0], c.o[1], c.o[2] + 8])) {
        const cabeza = c.jugador.crouch ? AJUSTES_BOTS.rayosAgachado[0] : AJUSTES_BOTS.rayosParado[0];
        presupuestoRayos.usados++;
        if (!nav.seVen(ojos, [c.o[0], c.o[1], c.o[2] + cabeza])) continue;
      }
      this.guardarMemoria(cerebro, c.jugador.id, c.o, ahora, true, 0);
      if (!cerebro.vistoDesde.has(c.jugador.id)) cerebro.vistoDesde.set(c.jugador.id, ahora);
      visibles.push(c);
    } // Cerramos bucle de candidatos ordenados
    // Para decidir a quién atacar solo cuentan los enemigos que conoce (vistos u oídos hace poco), no todos los del mapa
    const conocidos = candidatos.filter((c) => cerebro.memoria.has(c.jugador.id));
    mejor = this.elegirObjetivo(cerebro, visibles, conocidos, ahora);
    // Los que dejamos de ver empiezan de cero el tiempo de reacción
    for (const [id] of cerebro.vistoDesde) {
      const m = cerebro.memoria.get(id);
      if (!m || !m.visto || ahora - m.t > 0.6) cerebro.vistoDesde.delete(id);
    }
    // Olvidamos lo viejo, los muertos y los que cambiaron de bando (ej. humano recién infectado)
    for (const [id, m] of cerebro.memoria) {
      const j = this.sala.buscarJugadorPorId(id);
      const sigueEnemigo = j && j.alive && (zombie ? esRolHumano(j.role) : esRolZombie(j.role));
      if (!sigueEnemigo || ahora - m.t > AJUSTES_BOTS.memoriaSeg) cerebro.memoria.delete(id);
    }
    cerebro.objetivo = mejor;
  } // Cerramos método percibir

  // Abrimos método: velocidad estimada de un jugador según sus últimas posiciones (sirve igual para bots y personas)
  velocidadDe(jugador, o = null, ahora = Date.now() / 1000) {
    const pos = o || this.origenDe(jugador);
    const h = this.historialPos.get(jugador.id);
    // Abrimos condicional: primera vez que lo miramos → velocidad cero
    if (!h) {
      this.historialPos.set(jugador.id, { o: [pos[0], pos[1], pos[2]], t: ahora, v: [0, 0, 0] });
      return _velCeroBot;
    } // Cerramos condicional de primera vez
    const dt = ahora - h.t;
    // Abrimos condicional: recalculamos cada 0,1 s como mínimo mutando in-place (0 alocaciones)
    if (dt >= 0.1) {
      if (dt > 1) {
        h.v[0] = 0; h.v[1] = 0; h.v[2] = 0;
      } else {
        const invDt = 1 / dt;
        h.v[0] = (pos[0] - h.o[0]) * invDt;
        h.v[1] = (pos[1] - h.o[1]) * invDt;
        h.v[2] = (pos[2] - h.o[2]) * invDt;
      }
      h.o[0] = pos[0]; h.o[1] = pos[1]; h.o[2] = pos[2];
      h.t = ahora;
    } // Cerramos condicional de recálculo
    return h.v;
  } // Cerramos método velocidadDe

  // Abrimos método: ¿una linterna ilumina el punto "o"? (linterna prendida, dentro de su cono y de su alcance)
  iluminaA(jugador, o) {
    if (!jugador.flashlight || !jugador.alive) return false;
    const desde = this.origenDe(jugador);
    const ojos = jugador.crouch ? OJOS_AGACHADO : OJOS_PARADO;
    const dx = o[0] - desde[0], dy = o[1] - desde[1], dz = o[2] - (desde[2] + ojos);
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 > AJUSTES_BOTS.alcanceLinterna * AJUSTES_BOTS.alcanceLinterna) return false;
    if (d2 < 1) return true;
    const d = Math.sqrt(d2);
    // Dirección de la linterna = hacia donde mira (misma convención de ángulos que los bots)
    const cp = Math.cos(jugador.pitch || 0);
    const fx = -Math.sin(jugador.yaw || 0) * cp, fy = Math.cos(jugador.yaw || 0) * cp, fz = Math.sin(jugador.pitch || 0);
    return (dx * fx + dy * fy + dz * fz) / d >= COS_MITAD_LINTERNA;
  } // Cerramos método iluminaA

  // Abrimos método: true si es una ronda con Nemesis (Nemesis o Armageddon): apagón total y sin asedios a los bunkers
  rondaDeNemesis() {
    return this.sala.roundMode === "nemesis" || this.sala.roundMode === "armageddon";
  } // Cerramos método rondaDeNemesis

  // Abrimos método: hasta qué distancia puede ver este bot al candidato "c" según la luz (C5)
  alcanceVision(cerebro, c, ahora, presupuestoRayos = null) {
    const p = cerebro.player;
    // Zombies y Nemesis: visión nocturna, alcance completo
    if (esRolZombie(p.role)) return AJUSTES_BOTS.alcanceMaximo;
    const aOscuras = this.sala.roundState === "PLAYING" && this.rondaDeNemesis();
    const alcanceBase = aOscuras ? cerebro.perfil.vistaOscuridad : AJUSTES_BOTS.alcancePenumbra;
    // Corte rápido: si ya entra en el alcance base (penumbra/oscuridad), no hace falta probar linternas
    if (c.d <= alcanceBase) return alcanceBase;
    // Un zombie (o el Nemesis) que está atacando o recibiendo balazos se delata al instante (O(1) antes del bucle de compañeros)
    const j = c.jugador;
    if (ahora - (j.ultimoAtaqueEn || 0) < AJUSTES_BOTS.delatadoSeg || ahora - (j.ultimoHeridoEn || 0) < AJUSTES_BOTS.delatadoSeg) {
      return AJUSTES_BOTS.alcanceLinterna;
    }
    // Su propia linterna lo ilumina
    if (this.iluminaA(p, c.o)) return AJUSTES_BOTS.alcanceLinterna;
    const yo = cerebro.est.origen;
    const vivos = this._vivos || [];
    const maxCompSq = AJUSTES_BOTS.companeroLinterna * AJUSTES_BOTS.companeroLinterna;
    // Abrimos bucle: la linterna de algún compañero cercano lo ilumina (reservamos rayos para escaneo directo de enemigos)
    const topeLinterna = Math.max(0, AJUSTES_BOTS.maxRayosPercepcion - 6);
    let rayosComp = 0;
    for (let i = 0; i < vivos.length; i++) {
      const otro = vivos[i];
      if (otro === p || !esRolHumano(otro.role) || !otro.flashlight) continue;
      if (rayosComp >= 2 || (presupuestoRayos && presupuestoRayos.usados >= topeLinterna)) break;
      const o = this.origenDe(otro);
      const dx = o[0] - yo[0], dy = o[1] - yo[1], dz = o[2] - yo[2];
      if (dx * dx + dy * dy + dz * dz > maxCompSq) continue;
      // Su linterna tiene que llegar de verdad (sin una pared en el medio)
      if (this.iluminaA(otro, c.o)) {
        rayosComp++;
        if (presupuestoRayos) presupuestoRayos.usados++;
        if (this.navegacion().seVen([o[0], o[1], o[2] + (otro.crouch ? OJOS_AGACHADO : OJOS_PARADO)], [c.o[0], c.o[1], c.o[2] + 8])) {
          return AJUSTES_BOTS.alcanceLinterna;
        }
      }
    } // Cerramos bucle de compañeros
    return alcanceBase;
  } // Cerramos método alcanceVision

  // Abrimos método: entre los que ve, a quién atiende (barrido lineal O(K) sin arrays temporales)
  elegirObjetivo(cerebro, visibles, todos, ahora) {
    if (!visibles.length) return null;
    const p = cerebro.player;
    const nav = this.navegacion();
    // Humano: el más urgente. El experto dentro de su bunker frena primero al que encabeza el empuje en 3D (con peso extra a la altura Z)
    if (esRolHumano(p.role) && cerebro.perfil.clase !== "novato") {
      const A = AJUSTES_BOTS;
      const defiende = cerebro.perfil.clase === "experto" && cerebro.bunker >= 0 && cerebro.quieto;
      const a = defiende ? nav.punto(nav.bunkers[cerebro.bunker].ancla) : null;
      const actual = cerebro.objetivo && cerebro.objetivo.jugador;
      let mejor = visibles[0], mejorVal = Infinity;
      for (let i = 0; i < visibles.length; i++) {
        const v = visibles[i], j = v.jugador;
        let val = v.d;
        if (defiende) {
          const dz = (v.o[2] - (j.crouch ? 18 : 36)) - a[2];
          val = Math.hypot(v.o[0] - a[0], v.o[1] - a[1], dz * 2);
        }
        // Uno congelado puede esperar; al que está por caer conviene terminarlo; y no salta de blanco por unos centímetros
        if (this.sala.granadas.estaCongelado(j)) val += A.castigoCongelado;
        else val -= A.premioHerido * (1 - Math.min(1, j.hp / Math.max(1, (j.stats && j.stats.maxHp) || j.hp)));
        if (j === actual) val -= A.fidelidadBlanco;
        if (val < mejorVal) { mejorVal = val; mejor = v; }
      }
      return mejor;
    }
    if (!esRolZombie(p.role)) return visibles[0];
    // Los que están adentro de un campo de fuerza no se pueden agarrar: primero los demás
    if (this.sala.granadas.camposFuerza.size) {
      const libres = visibles.filter((v) => !this.sala.granadas.campoQueProtege(v.jugador, p));
      if (libres.length) visibles = libres;
    }
    // Zombies que ya no pueden llegar a alguien lo dejan de lado un rato si hay otro humano vivo en el mapa
    let lista = visibles.filter((v) => !((cerebro.prohibidos.get(v.jugador.id) || 0) > ahora));
    if (!lista.length) {
      let hayOtroHumano = false;
      const vivos = this._vivos || [];
      for (let i = 0; i < vivos.length; i++) {
        const otro = vivos[i];
        if (!esRolHumano(otro.role)) continue;
        if (!((cerebro.prohibidos.get(otro.id) || 0) > ahora)) { hayOtroHumano = true; break; }
      }
      if (hayOtroHumano) return null;
      lista = visibles;
    }
    if (lista.length === 1) {
      if (p.role !== ROLES.NEMESIS && this.sigueConLaPerdida(cerebro, lista[0], visibles, ahora)) return null;
      cerebro.cazaId = lista[0].jugador.id;
      return lista[0];
    }
    const contarHumanosCerca = (v) => {
      let n = 0;
      const vx = v.o[0], vy = v.o[1], vz = v.o[2];
      for (let i = 0; i < todos.length; i++) {
        const t = todos[i];
        if (t === v) continue;
        if (Math.abs(t.o[2] - vz) > 110) continue;
        const dx = t.o[0] - vx, dy = t.o[1] - vy;
        if (dx * dx + dy * dy < 90000) n++;
      }
      return n;
    };
    // D: Nemesis
    if (p.role === ROLES.NEMESIS) {
      let mejor = lista[0], mejorVal = Infinity;
      const hayAfuera = this.humanosAfuera > 0;
      for (let i = 0; i < lista.length; i++) {
        const v = lista[i];
        const val = hayAfuera
          ? v.d + ((this.ubicacionHumanos.get(v.jugador.id) ?? -1) >= 0 ? 3000 : 0)
          : v.d + 200 * contarHumanosCerca(v);
        if (val < mejorVal) { mejorVal = val; mejor = v; }
      }
      return mejor;
    }
    // Zombies: prefieren la zona donde hay MENOS humanos (calculado 1 sola vez por candidato)
    const castigo = AJUSTES_BOTS.castigoGrupo * (cerebro.perfil.clase === "novato" ? 0.4 : 1);
    let elegido = lista[0], mejorVal = Infinity, cercaElegido = 0, cercaPrimero = 0;
    for (let i = 0; i < lista.length; i++) {
      const v = lista[i];
      const cerca = contarHumanosCerca(v);
      if (i === 0) cercaPrimero = cerca;
      let val = v.d + castigo * cerca;
      if (cerebro.perfil.flanquea) val -= (cerca === 0 ? 300 : 0) + this.puntosDeDescuido(cerebro, v, ahora);
      // Sostiene a su presa y prefiere a la que ya persiguen otros: así llegan varios juntos
      if (v.jugador.id === cerebro.cazaId) val -= AJUSTES_BOTS.fidelidadPresaVista;
      val -= AJUSTES_BOTS.premioManada * Math.min(3, this.manadaTras(cerebro, v.jugador.id));
      if (val < mejorVal) { mejorVal = val; elegido = v; cercaElegido = cerca; }
    }
    if (cercaElegido < cercaPrimero) this.evento("zombie_elige_zona_con_menos_humanos");
    if (this.sigueConLaPerdida(cerebro, elegido, visibles, ahora)) return null;
    cerebro.cazaId = elegido.jugador.id;
    return elegido;
  } // Cerramos método elegirObjetivo

  // Abrimos método: cuánto "descuido" se le nota a un humano visto (nada de leer su clase interna)
  //   recargando o cambiando de arma (se ve y se oye) ..... 200
  //   no está mirando hacia este zombie .................. 120
  //   fuera de cualquier bunker .......................... 150
  //   no disparó en los últimos 3 segundos ............... 80
  puntosDeDescuido(cerebro, v, ahora) {
    const nav = this.navegacion();
    const j = v.jugador;
    const yo = cerebro.est.origen;
    let puntos = 0;
    const c = this.cerebroDe(j);
    const recargando = c ? (ahora < c.recargandoHasta || ahora < c.cambioHasta) : (ahora < (j.recargandoHasta || 0) || ahora < (j.cambioHasta || 0));
    if (recargando) puntos += 200;
    // Hacia dónde mira el humano (misma convención de ángulo que los bots) contra la dirección hacia el zombie
    const mx = -Math.sin(j.yaw || 0), my = Math.cos(j.yaw || 0);
    const dx = yo[0] - v.o[0], dy = yo[1] - v.o[1], d = Math.hypot(dx, dy) || 1;
    if ((mx * dx + my * dy) / d < 0) puntos += 120;
    const nodo = nav.nodoCercano(v.o[0], v.o[1], v.o[2] - (j.crouch ? 18 : 36));
    if (!nav.enBunker(nodo)) puntos += 150;
    if (ahora - (j.ultimoDisparoEn || 0) > 3) puntos += 80;
    return puntos;
  } // Cerramos método puntosDeDescuido

  // Abrimos método: cuántos de los zombies que tiene CERCA van tras ese humano (así los vecinos eligen al mismo y llegan juntos)
  manadaTras(cerebro, id) {
    const yo = cerebro.est.origen, max = AJUSTES_BOTS.manadaCerca;
    let n = 0;
    for (const c of this.bots.values()) {
      if (c === cerebro || c.cazaId !== id || !c.player.alive || !esRolZombie(c.player.role)) continue;
      const o = c.est.origen;
      if (Math.abs(o[0] - yo[0]) < max && Math.abs(o[1] - yo[1]) < max) n++;
    }
    return n;
  } // Cerramos método manadaTras

  // Abrimos método: ¿conviene seguir atrás de la presa que se acaba de esconder en vez de ir por esta otra que se ve?
  sigueConLaPerdida(cerebro, otra, visibles, ahora) {
    const id = cerebro.cazaId;
    if (id == null || otra.jugador.id === id || otra.d < 300 || visibles.some((v) => v.jugador.id === id)) return false;
    const m = cerebro.memoria.get(id);
    if (!m || ahora - m.t > AJUSTES_BOTS.fidelidadPerdidaSeg || (cerebro.prohibidos.get(id) || 0) > ahora) return false;
    const yo = cerebro.est.origen;
    return Math.hypot(m.o[0] - yo[0], m.o[1] - yo[1], m.o[2] - yo[2]) < otra.d * 1.4;
  } // Cerramos método sigueConLaPerdida

  // Abrimos método: ¿vale la pena calcular otra vez el camino hacia "o"? De lejos sostiene la ruta que eligió (si no, dudaba entre dos)
  valeRepensar(cerebro, o, ahora) {
    const A = AJUSTES_BOTS, u = cerebro.rutaHacia, yo = cerebro.est.origen;
    const firme = u && cerebro.camino.length > 0 && ahora - u.t < A.rutaFirmeSeg
      && Math.hypot(o[0] - u.o[0], o[1] - u.o[1]) < A.rutaFirmeDistancia && Math.abs(o[2] - u.o[2]) < 60
      && Math.hypot(o[0] - yo[0], o[1] - yo[1]) > 300;
    if (firme) return false;
    cerebro.rutaHacia = { o: [o[0], o[1], o[2]], t: ahora };
    return true;
  } // Cerramos método valeRepensar

  // Abrimos método: a quién va a buscar un zombie que no ve a nadie. Antes iba hacia el ÚLTIMO tiro que había sonado: con humanos
  // tirando en las dos puntas del mapa daba media vuelta a cada segundo y no llegaba nunca. Ahora elige uno (cerca y, si puede,
  // el mismo que sus compañeros) y lo sostiene
  recuerdoDeCaza(cerebro, ahora) {
    const A = AJUSTES_BOTS;
    const yo = cerebro.est.origen;
    let mejor = null, mejorVal = Infinity;
    for (const [id, m] of cerebro.memoria) {
      if ((cerebro.prohibidos.get(id) || 0) > ahora) continue;
      const val = Math.hypot(m.o[0] - yo[0], m.o[1] - yo[1]) + Math.abs(m.o[2] - yo[2]) * 1.5 + (ahora - m.t) * 60
        - (id === cerebro.cazaId ? A.fidelidadPresa : 0) - A.premioManada * Math.min(3, this.manadaTras(cerebro, id));
      if (val < mejorVal) { mejorVal = val; mejor = { id, ...m }; }
    }
    if (mejor) cerebro.cazaId = mejor.id;
    return mejor;
  } // Cerramos método recuerdoDeCaza

  // Abrimos método: sin ninguna pista, sigue a la manada: va hacia el humano que está viendo su compañero más cercano
  pistaDeManada(cerebro) {
    const yo = cerebro.est.origen;
    let mejor = null, mejorD = AJUSTES_BOTS.manadaRadio;
    for (const c of this.bots.values()) {
      if (c === cerebro || !c.objetivo || !c.player.alive || !esRolZombie(c.player.role)) continue;
      const o = c.est.origen, d = Math.hypot(o[0] - yo[0], o[1] - yo[1]) + Math.abs(o[2] - yo[2]) * 1.5;
      const j = c.objetivo.jugador;
      if (d < mejorD && j.alive && esRolHumano(j.role) && !((cerebro.prohibidos.get(j.id) || 0) > Date.now() / 1000)) { mejorD = d; mejor = c.objetivo; }
    }
    return mejor;
  } // Cerramos método pistaDeManada

  // Abrimos método: el recuerdo más reciente (visto u oído) de un enemigo (respeta objetivos prohibidos tras rotar)
  recuerdoMasReciente(cerebro, ahora = 0) {
    let mejor = null;
    for (const [id, m] of cerebro.memoria) {
      if (ahora > 0 && cerebro.prohibidos && (cerebro.prohibidos.get(id) || 0) > ahora) continue;
      if (!mejor || m.t > mejor.t) mejor = { id, ...m };
    }
    return mejor;
  } // Cerramos método recuerdoMasReciente

  // Abrimos método: el bot gira la mirada como una persona real (inercia en yaw y pitch, retraso de seguimiento, deriva natural y retroceso)
  mirarHacia(cerebro, o, dt, velocidadGiro = 6.5, esCombate = false) {
    const yo = cerebro.est.origen;
    const p = cerebro.player;
    const perfil = cerebro.perfil || {};
    const clase = perfil.clase || "experimentado";
    const esZ = esRolZombie(p.role);
    const ahora = Date.now() / 1000;
    let m = cerebro.mira;
    if (!m) {
      m = cerebro.mira = {
        objId: null,
        posX: o[0], posY: o[1], posZ: o[2],
        errYaw: 0, errPitch: 0,
        destErrYaw: 0, destErrPitch: 0,
        proxErrEn: 0,
        velYaw: 0, velPitch: 0,
        retroYaw: 0, retroPitch: 0,
        fase: Math.random() * Math.PI * 2
      };
    }

    // Punto seguido con retraso visual humano (al cambiar de blanco o al esquivar, la mira tarda un instante en alcanzarlo)
    let tx = o[0], ty = o[1], tz = o[2];
    if (esCombate) {
      const objId = cerebro.mirarObjetivoId ?? null;
      if (objId !== m.objId) {
        m.objId = objId;
        const desvInit = clase === "novato" ? 0.20 : clase === "experimentado" ? 0.13 : 0.08;
        m.destErrYaw = azar(-desvInit, desvInit);
        m.destErrPitch = azar(-desvInit * 0.65, desvInit * 0.65);
        m.proxErrEn = ahora + azar(0.25, 0.55);
        const distInit = Math.max(40, Math.hypot(o[0] - yo[0], o[1] - yo[1]));
        const blend = 0.55;
        m.posX = yo[0] + (o[0] - yo[0]) * blend + (-Math.sin(p.yaw || 0) * distInit) * (1 - blend);
        m.posY = yo[1] + (o[1] - yo[1]) * blend + (Math.cos(p.yaw || 0) * distInit) * (1 - blend);
        m.posZ = o[2] + azar(-12, 8);
      } else {
        const distObj = Math.hypot(o[0] - yo[0], o[1] - yo[1]);
        const cercaBoost = distObj < 320 ? (1 + (1 - distObj / 320) * 0.65) : 1.0;
        const kSeg = (esZ
          ? (clase === "experto" ? 6.4 : 5.0)
          : (clase === "experto" ? 8.6 : clase === "experimentado" ? 6.8 : 5.2)) * cercaBoost;
        const fSeg = 1 - Math.exp(-kSeg * dt);
        m.posX += (o[0] - m.posX) * fSeg;
        m.posY += (o[1] - m.posY) * fSeg;
        m.posZ += (o[2] - m.posZ) * (fSeg * 0.78);
      }
      tx = m.posX; ty = m.posY; tz = m.posZ;

      // Deriva humana continua (nadie sostiene la mira clavada a 0° sobre la cabeza)
      if (ahora >= m.proxErrEn) {
        const ampY = esZ
          ? (p.role === ROLES.NEMESIS ? 0.10 : 0.14)
          : (clase === "novato" ? 0.12 : clase === "experimentado" ? 0.085 : 0.052);
        const ampP = esZ
          ? 0.08
          : (clase === "novato" ? 0.085 : clase === "experimentado" ? 0.06 : 0.04);
        const multPresion = cerebro.bajoPresion ? 1.25 : 1.0;
        m.destErrYaw = azar(-ampY, ampY) * multPresion;
        m.destErrPitch = azar(-ampP, ampP) * multPresion;
        m.proxErrEn = ahora + azar(0.38, 0.95);
      }
      const fErr = 1 - Math.exp(-4.2 * dt);
      m.errYaw += (m.destErrYaw - m.errYaw) * fErr;
      m.errPitch += (m.destErrPitch - m.errPitch) * fErr;
    } else {
      m.objId = null;
      m.posX = o[0]; m.posY = o[1]; m.posZ = o[2];
      const fCero = 1 - Math.exp(-5 * dt);
      m.errYaw *= (1 - fCero);
      m.errPitch *= (1 - fCero);
    }

    // Decaimiento suave del retroceso acumulado de disparos
    const kRetro = Math.exp(-7.5 * dt);
    m.retroYaw *= kRetro;
    m.retroPitch *= kRetro;

    // Micro-oscilación orgánica de mano/cabeza
    const swayYaw = Math.sin(ahora * 2.1 + m.fase) * (esCombate ? 0.014 : 0.022);
    const swayPitch = Math.cos(ahora * 1.7 + m.fase) * (esCombate ? 0.010 : 0.014);

    const fx = tx - yo[0], fy = ty - yo[1];
    const horiz = Math.max(1, Math.hypot(fx, fy));
    const yawIdeal = Math.atan2(-fx, fy);
    const pitchIdeal = Math.max(-1.05, Math.min(1.05, Math.atan2(tz - yo[2], horiz) * 0.88));

    const yawObjetivo = angulo(yawIdeal + m.errYaw + swayYaw + m.retroYaw);
    const pitchObjetivo = Math.max(-1.1, Math.min(1.1, pitchIdeal + m.errPitch + swayPitch + m.retroPitch));

    // Velocidad angular humana (resorte amortiguado con tope realista en YAW y PITCH)
    const topeClase = esZ
      ? (p.role === ROLES.NEMESIS ? 5.6 : 5.2)
      : (clase === "novato" ? 4.4 : clase === "experimentado" ? 5.9 : 7.4);
    const maxYaw = Math.min(velocidadGiro || topeClase, topeClase * 1.15);
    const maxPitch = maxYaw * 0.65;

    const difYawObj = angulo(yawObjetivo - (p.yaw || 0));
    const difPitchObj = pitchObjetivo - (p.pitch || 0);

    const rigidez = esCombate ? (clase === "experto" ? 58 : clase === "experimentado" ? 44 : 32) : 36;
    const amort = esCombate ? (clase === "experto" ? 13.5 : clase === "experimentado" ? 11.5 : 9.8) : 11.5;
    m.velYaw += (difYawObj * rigidez - m.velYaw * amort) * dt;
    m.velPitch += (difPitchObj * rigidez * 0.8 - m.velPitch * amort) * dt;
    m.velYaw = Math.max(-maxYaw, Math.min(maxYaw, m.velYaw));
    m.velPitch = Math.max(-maxPitch, Math.min(maxPitch, m.velPitch));

    p.yaw = angulo((p.yaw || 0) + m.velYaw * dt);
    p.pitch = Math.max(-1.15, Math.min(1.15, (p.pitch || 0) + m.velPitch * dt));

    const yawReal = Math.atan2(-(o[0] - yo[0]), o[1] - yo[1]);
    return Math.abs(angulo(yawReal - p.yaw));
  } // Cerramos método mirarHacia

  // Abrimos método: pide un camino hasta un punto de la red. No se calcula en el momento: entra en la cola de
  // rutas, que se atiende al principio de cada tick con un presupuesto fijo (así nunca se pasa del tick de 50 ms).
  // Mientras espera (1 o 2 ticks como mucho, normalmente), el bot sigue con su camino anterior.
  // "campoDe": ID del humano que persigue (si muchos zombies van tras él, comparten un solo cálculo)
  // "posHumano": dónde está ese humano (para reutilizar el cálculo mientras no se mueva más de 64 u)
  // Abrimos método: indica si el bot ya tiene una búsqueda A* o campo compartido pendiente de entrega
  tieneRutaPendiente(cerebro) {
    if (this.colaRutas.has(cerebro)) return true;
    if (this.busquedaActiva && this.busquedaActiva.cerebro === cerebro) return true;
    for (const c of this.campos.values()) if (c.esperando.has(cerebro)) return true;
    return false;
  } // Cerramos método tieneRutaPendiente

  irA(cerebro, destino, evitar = null, campoDe = null, posHumano = null) {
    // ¿Se trabó hace poco? Entonces necesita una ruta propia que rodee esos puntos (ni atajo ni campo compartido)
    const ahora = Date.now() / 1000;
    let trabado = false;
    if (cerebro.trabas && cerebro.trabas.size) {
      for (const hasta of cerebro.trabas.values()) if (hasta > ahora) { trabado = true; break; }
    }
    if (trabado) campoDe = null;
    // Si ya está en curso un A* hacia el mismo destino, no duplicamos un segundo pedido; si cambió de destino, cancelamos el viejo
    if (this.busquedaActiva && this.busquedaActiva.cerebro === cerebro) {
      if (campoDe === null && this.busquedaActiva.busqueda.hasta === destino) return;
      this.busquedaActiva = null;
    }
    // Si ya está esperando un campo compartido vigente para el mismo humano, mantenemos la espera sin reiniciarla
    if (campoDe !== null && campoDe !== undefined) {
      const campoAct = this.campos.get(campoDe);
      if (campoAct && !campoAct.campo.terminada && campoAct.esperando.has(cerebro)) {
        const cerca = posHumano && campoAct.pos &&
          Math.hypot(posHumano[0] - campoAct.pos[0], posHumano[1] - campoAct.pos[1], posHumano[2] - campoAct.pos[2]) < 64;
        if (cerca && ahora - campoAct.creadoEn < AJUSTES_BOTS.vidaCampoSeg) return;
      }
    }
    // Cancelamos cualquier espera en campos compartidos viejos para que no pisen este nuevo destino
    for (const c of this.campos.values()) c.esperando.delete(cerebro);
    // Si ya había un pedido de este bot, lo reemplazamos (Map mantiene su lugar en la fila y la hora del pedido)
    const anterior = this.colaRutas.get(cerebro);
    this.colaRutas.set(cerebro, { destino, evitar, campoDe, posHumano, pedidoEn: anterior ? anterior.pedidoEn : ahora });
    if (!cerebro.esperaDesde) cerebro.esperaDesde = ahora;
  } // Cerramos método irA

  // Abrimos método: descarta los pedidos de ruta pendientes de un bot
  olvidarRutas(cerebro) {
    cerebro.esperaDesde = 0;
    this.colaRutas.delete(cerebro);
    if (this.busquedaActiva && this.busquedaActiva.cerebro === cerebro) this.busquedaActiva = null;
    for (const c of this.campos.values()) c.esperando.delete(cerebro);
  } // Cerramos método olvidarRutas

  // Abrimos método: opciones de búsqueda propias del bot (ruido personal, puntos trabados, saltos prohibidos)
  opcionesRuta(cerebro, evitar) {
    const ahora = Date.now() / 1000;
    // Puntos donde se trabó hace poco: solo alocamos Set si hay trabas vigentes
    let prohibir = null;
    if (cerebro.trabas && cerebro.trabas.size) {
      for (const [n, hasta] of cerebro.trabas) {
        if (hasta > ahora) { (prohibir ||= new Set()).add(n); }
        else cerebro.trabas.delete(n);
      }
    }
    // Los puntos que quedaron adentro de un campo de fuerza son muy caros para un zombie: lo rodea
    const g = this.sala.granadas;
    if (g.camposFuerza.size && esRolZombie(cerebro.player.role)) {
      for (const campo of g.camposFuerza.values()) {
        if (!g.campoFrena(campo, cerebro.player)) continue;
        const e = this.navegacion().escala;
        campo.nodos ||= this.navegacion().nodosCerca(campo.x / e, -campo.z / e, campo.y / e, (campo.radio + 0.4) / e, 90, false);
        for (const n of campo.nodos) (prohibir ||= new Set()).add(n);
      }
    }
    return { semilla: cerebro.perfil.semilla, ruido: cerebro.perfil.ruidoCamino, evitar, prohibir, tramosProhibidos: this.tramosRotos, ahora, pesoHeuristica: 1.35 };
  } // Cerramos método opcionesRuta

  // Abrimos método: le entrega al bot el camino calculado (desde el punto donde estaba al pedirlo)
  aplicarCamino(cerebro, desde, camino) {
    // Estadística: cuánto esperó este bot desde que pidió el camino
    // Abrimos condicional: registramos la espera solo si había un pedido en curso
    if (cerebro.esperaDesde) {
      const espera = Date.now() / 1000 - cerebro.esperaDesde;
      const est = this.estadisticas.rutas;
      if (est.esperas.length < 2000) {
        est.esperas.push(espera);
      } else {
        est._idxEspera = ((est._idxEspera || 0) + 1) % 2000;
        est.esperas[est._idxEspera] = espera;
      }
      cerebro.esperaDesde = 0;
    } // Cerramos condicional de espera
    if (!cerebro.player.alive) return;
    let lista = camino || [];
    let previo = desde;
    // Si mientras esperaba ya avanzó por los primeros puntos del camino, los recortamos (así no vuelve para atrás)
    const actual = this.nodoActual(cerebro);
    const hasta = Math.min(lista.length - 1, 6);
    // Abrimos bucle: buscamos su punto actual entre los primeros del camino
    for (let i = 0; i < hasta; i++) {
      if (lista[i] === actual) { previo = actual; lista = lista.slice(i + 1); break; }
    } // Cerramos bucle de recorte
    cerebro.camino = lista;
    cerebro.nodoPrevio = previo;
    cerebro.saltoListoEn = 0;
    // Si el destino es inalcanzable (camino vacío), evitamos re-encolar A* de mapa entero cada tick
    if (lista.length === 0) {
      cerebro.repensarEn = Math.max(cerebro.repensarEn || 0, Date.now() / 1000 + azar(1.2, 2.2));
      if (cerebro.refugio) cerebro.refugio = null;
    }
  } // Cerramos método aplicarCamino

  // Abrimos método: atiende la cola de rutas con el presupuesto del tick (se llama al principio de actualizar)
  procesarRutas(ahora) {
    const nav = this.navegacion();
    let presupuesto = AJUSTES_BOTS.presupuestoRutasPorTick;
    const est = (this.estadisticas.rutas ||= { busquedas: 0, campos: 0, caminosDeCampo: 0, ticksConCorte: 0, maxExpandidosTick: 0, esperas: [] });
    let usadoTick = 0;
    let usadoCampos = 0; // lo que ya se llevaron los campos compartidos en este tick
    // Abrimos bucle: mientras quede presupuesto y haya trabajo (con tope de vueltas por seguridad)
    for (let vueltas = 0; presupuesto > 0 && vueltas < 200; vueltas++) {
      // 1) Una búsqueda A* que quedó a medias en el tick anterior sigue primero
      if (this.busquedaActiva) {
        const a = this.busquedaActiva;
        // Abrimos condicional: si el dueño murió mientras esperaba, la búsqueda se descarta sin gastar más
        if (!a.cerebro.player.alive) {
          a.cerebro.esperaDesde = 0;
          this.busquedaActiva = null;
          continue;
        } // Cerramos condicional de dueño muerto
        const usados = nav.avanzarBusqueda(a.busqueda, presupuesto);
        presupuesto -= usados; usadoTick += usados;
        // Abrimos condicional: terminó → se la damos al bot
        if (a.busqueda.terminada) {
          this.busquedaActiva = null;
          this.aplicarCamino(a.cerebro, a.desde, a.busqueda.camino);
          est.busquedas++;
        } // Cerramos condicional de búsqueda terminada
        continue;
      }
      // 2) Un campo compartido a medio calcular con zombies aún esperando (solo hasta su cupo del tick)
      let campoPendiente = null;
      const cupoCampo = Math.min(presupuesto, AJUSTES_BOTS.cupoCampoPorTick - usadoCampos);
      if (cupoCampo > 0) {
        for (const [idCampo, c] of this.campos) {
          if (c.campo.terminada) continue;
          if (c.esperando.size === 0) {
            // Nadie espera este campo inconcluso: lo reciclamos en vez de desperdiciar CPU
            nav.liberarCampo(c.campo);
            this.campos.delete(idCampo);
            continue;
          }
          campoPendiente = c;
          break;
        }
      }
      if (campoPendiente) {
        const usados = nav.avanzarCampo(campoPendiente.campo, cupoCampo);
        presupuesto -= usados; usadoTick += usados; usadoCampos += usados;
        // Abrimos condicional: si no avanzó nada (cupo agotado), seguimos con la cola para no girar en vacío
        if (usados === 0) usadoCampos = AJUSTES_BOTS.cupoCampoPorTick;
        // Cerramos condicional de cupo agotado
        // Abrimos condicional: terminó → todos los zombies que esperaban reciben su camino
        if (campoPendiente.campo.terminada) {
          est.campos++;
          for (const c of campoPendiente.esperando) this.entregarDesdeCampo(c, campoPendiente.campo);
          campoPendiente.esperando.clear();
        } // Cerramos condicional de campo terminado
        continue;
      }
      // 3) El próximo pedido de la cola
      const siguiente = this.colaRutas.entries().next();
      if (siguiente.done) break;
      const [cerebro, pedido] = siguiente.value;
      this.colaRutas.delete(cerebro);
      if (!cerebro.player.alive) { cerebro.esperaDesde = 0; continue; }
      // Abrimos condicional: pedido de un zombie que persigue a un humano junto con otros → campo compartido
      if (pedido.campoDe !== null && pedido.campoDe !== undefined) {
        const existente = this.campos.get(pedido.campoDe);
        // Si ya hay un campo compartido en progreso (sin terminar y reciente), dejamos que termine para servir a todos
        // en vez de descartarlo y reiniciarlo desde 0 cuando el humano corre >64u
        if (existente && !existente.campo.terminada && ahora - existente.creadoEn < AJUSTES_BOTS.vidaCampoSeg * 1.5) {
          existente.esperando.add(cerebro);
          continue;
        }
        // Sirve el que ya terminó si es reciente y el humano casi no se movió
        const cerca = existente && pedido.posHumano && existente.pos &&
          Math.hypot(pedido.posHumano[0] - existente.pos[0], pedido.posHumano[1] - existente.pos[1], pedido.posHumano[2] - existente.pos[2]) < 64;
        const fresco = existente && cerca && ahora - existente.creadoEn < AJUSTES_BOTS.vidaCampoSeg;
        if (fresco && existente.campo.terminada) { this.entregarDesdeCampo(cerebro, existente.campo); continue; }
        // Campo nuevo hacia el humano (los zombies que esperaban el anterior pasan a esperar este)
        const nuevo = { campo: nav.crearCampo(pedido.destino, { tramosProhibidos: this.tramosRotos, ahora }), creadoEn: ahora, pos: pedido.posHumano, esperando: new Set([cerebro]) };
        // Abrimos condicional: el campo viejo se recicla (sus esperas pasan al nuevo)
        if (existente) {
          for (const c of existente.esperando) nuevo.esperando.add(c);
          nav.liberarCampo(existente.campo);
        } // Cerramos condicional de reciclado
        this.campos.set(pedido.campoDe, nuevo);
        continue;
      } // Cerramos condicional de campo compartido
      // Búsqueda A* normal, con las preferencias del bot
      const desde = this.nodoActual(cerebro);
      this.busquedaActiva = { cerebro, desde, busqueda: nav.crearBusqueda(desde, pedido.destino, this.opcionesRuta(cerebro, pedido.evitar)) };
    } // Cerramos bucle de la cola
    if (presupuesto <= 0) est.ticksConCorte++;
    est.maxExpandidosTick = Math.max(est.maxExpandidosTick, usadoTick);
    est.expandidosTotal = (est.expandidosTotal || 0) + usadoTick;
    est.ultimoTick = usadoTick;
    // Limpiamos campos viejos (y que ya nadie espera)
    // Abrimos bucle: campos viejos que ya nadie espera vuelven al depósito para reciclarse
    for (const [id, c] of this.campos) {
      if (ahora - c.creadoEn > AJUSTES_BOTS.vidaCampoSeg * 3 && c.esperando.size === 0) {
        nav.liberarCampo(c.campo);
        this.campos.delete(id);
      }
    } // Cerramos bucle de limpieza
  } // Cerramos método procesarRutas

  // Abrimos método: camino de un zombie bajando por un campo compartido (si desde ahí no se llega, A* normal)
  entregarDesdeCampo(cerebro, campo) {
    if (!cerebro.player.alive) { cerebro.esperaDesde = 0; return; }
    const nav = this.navegacion();
    const desde = this.nodoActual(cerebro);
    const camino = nav.caminoDesdeCampo(campo, desde);
    // Abrimos condicional: sin camino por el campo → pedido normal a la cola
    if (!camino) { this.colaRutas.set(cerebro, { destino: campo.objetivo, evitar: null, campoDe: null }); return; }
    this.aplicarCamino(cerebro, desde, camino);
    this.estadisticas.rutas.caminosDeCampo++;
  } // Cerramos método entregarDesdeCampo

  // Abrimos método: al desbloquear la escopeta (por nivel) el bot decide una sola vez si la adopta como principal
  revisarArmaNivel(cerebro) {
    if (cerebro.escopetaDecidida) return;
    const id = AJUSTES_BOTS.armaEscopeta;
    const escopeta = obtenerArmaServidor(id);
    if (!escopeta || escopeta.id !== id) return;
    const p = cerebro.player;
    const nivel = p.level || 1;
    if (nivel < (escopeta.minLevel || 1)) return;
    cerebro.escopetaDecidida = true;
    if (Math.random() < (AJUSTES_BOTS.probEscopeta[cerebro.perfil.clase] || 0.4)) {
      cerebro.perfil.principal = id;
      console.log(`[BOT] ${p.name} eligió la escopeta (nivel ${nivel})`);
      this.evento("eligio_escopeta");
    }
  } // Cerramos método revisarArmaNivel

  // Abrimos método: al llegar a nivel 2/3/5 el bot decide a lo sumo 1 clase por tick (evita doble broadcast en saltos de nivel)
  revisarClaseZombie(socketFalso, cerebro) {
    const p = cerebro.player;
    const nivel = p.level || 1;
    // Decisión de nivel 2: Nerea (rápida)
    if (!cerebro.claseAlmaDecidida) {
      const alma = CLASES_ZOMBIES_SERVIDOR.zombie_alma;
      if (alma && nivel >= alma.minLevel) {
        cerebro.claseAlmaDecidida = true;
        if (Math.random() < (AJUSTES_BOTS.probAlma[cerebro.perfil.clase] || 0.5)) {
          this.sala.elegirClaseZombieJugador(p, alma, socketFalso);
          console.log(`[BOT] ${p.name} eligió a Nerea (nivel ${nivel})`);
          this.evento("eligio_alma");
          return;
        }
      }
    }
    // Decisión de nivel 3: una de las tres enfermeras, al azar (son iguales en todo menos el aspecto)
    if (!cerebro.claseZombieDecidida) {
      const enfermeras = [CLASES_ZOMBIES_SERVIDOR.zombie_enfermera, CLASES_ZOMBIES_SERVIDOR.zombie_cirujana, CLASES_ZOMBIES_SERVIDOR.zombie_suero];
      const enfermera = enfermeras[Math.floor(Math.random() * enfermeras.length)];
      if (enfermera && nivel >= enfermera.minLevel) {
        cerebro.claseZombieDecidida = true;
        if (Math.random() < (AJUSTES_BOTS.probEnfermera[cerebro.perfil.clase] || 0.5)) {
          this.sala.elegirClaseZombieJugador(p, enfermera, socketFalso);
          console.log(`[BOT] ${p.name} eligió a la ${enfermera.nombre} (nivel ${nivel})`);
          this.evento("eligio_enfermera");
          return;
        }
      }
    }
    // Decisión de nivel 5: uno de los tres Gordos, al azar (son iguales en todo menos el aspecto)
    if (!cerebro.claseFatDecidida) {
      const gordos = [CLASES_ZOMBIES_SERVIDOR.zombie_fat, CLASES_ZOMBIES_SERVIDOR.zombie_reventado, CLASES_ZOMBIES_SERVIDOR.zombie_hierro];
      const fat = gordos[Math.floor(Math.random() * gordos.length)];
      if (fat && nivel >= fat.minLevel) {
        cerebro.claseFatDecidida = true;
        if (Math.random() < (AJUSTES_BOTS.probFat[cerebro.perfil.clase] || 0.5)) {
          this.sala.elegirClaseZombieJugador(p, fat, socketFalso);
          console.log(`[BOT] ${p.name} eligió al ${fat.nombre} (nivel ${nivel})`);
          this.evento("eligio_fat");
        }
      }
    }
  } // Cerramos método revisarClaseZombie

  // Abrimos método: granada de fuego de un humano bot. Devuelve true mientras está en pleno tiro (no dispara)
  manejarGranada(socketFalso, cerebro, ahora) {
    const p = cerebro.player;
    const tiro = cerebro.tiroGranada;
    // Abrimos condicional: ya está tirando
    if (tiro) {
      cerebro.mirar = tiro.mirar;
      // Abrimos condicional: terminó de sacar el seguro → la suelta
      if (tiro.fase === "seguro" && ahora >= tiro.tirarEn) {
        const nav = this.navegacion();
        // Abrimos condicional: la de hielo se apunta de nuevo al soltarla (el zombie se siguió moviendo)
        if (tiro.tipo === "hielo" && tiro.objetivoId != null) {
          const zombie = this.sala.buscarJugadorPorId(tiro.objetivoId);
          if (zombie && zombie.alive) {
            const dir = this.apuntarHielo(cerebro, zombie, ahora);
            if (dir) {
              tiro.dir = dir;
              const yoAhora = cerebro.est.origen;
              tiro.mirar = [yoAhora[0] + dir[0] * 300, yoAhora[1] + dir[1] * 300, yoAhora[2] + 17 + dir[2] * 300];
              cerebro.mirar = tiro.mirar;
            }
          }
        } // Cerramos condicional de reapuntado
        const salio = this.sala.granadas.lanzar(p, tiro.tipo || "fuego", { x: p.x, y: p.y, z: p.z }, nav.aMundo(tiro.dir));
        if (salio && tiro.tipo === "hielo") { this.anotar(cerebro, "hielosTirados"); console.log(`[BOT] ${p.name} tiró una granada de hielo a un zombie que lo iba a agarrar`); }
        if (salio && tiro.tipo === "campo") { this.anotar(cerebro, "camposTirados"); console.log(`[BOT] ${p.name} tiró un campo de fuerza a sus pies: lo estaban por agarrar`); }
        this.anotar(cerebro, salio ? "granadasTiradas" : "granadasFallidas");
        tiro.fase = "tirada";
        tiro.volverEn = ahora + 0.35;
      } else if (tiro.fase === "tirada" && ahora >= tiro.volverEn) {
        // Vuelve al arma que tenía en la mano
        cerebro.tiroGranada = null;
        cerebro.arma = null;
        this.cambiarArma(socketFalso, cerebro, tiro.armaAnterior || this.armaPrincipal(cerebro), ahora);
        cerebro.cambioHasta = ahora + azar(0.32, 0.48);
        return false;
      } // Cerramos condicional de fases del tiro
      return true;
    } // Cerramos condicional de tiro en curso
    const A = AJUSTES_BOTS;
    const clase = cerebro.perfil.clase;
    const yo = cerebro.est.origen;
    // --- Campo de fuerza: emergencia. Nunca en la ronda del Nemesis (lo atraviesa) ni si ya hay un campo a mano
    if (this.sala.granadas.cantidad(p, "campo") > 0 && ahora >= (cerebro.proximaRevisionCampo || 0) && ahora >= cerebro.cambioHasta
      && !obtenerConfigModo(this.sala.roundMode).nemesisCruzaCampo) {
      cerebro.proximaRevisionCampo = ahora + 0.15;
      const amenaza = this.amenazaInminente(cerebro, ahora, A.campoDistancia, A.campoEncima, A.campoLlegadaSeg);
      // Abrimos condicional: lo están por agarrar, está parado en el piso y no tiene un campo encendido donde meterse
      if (amenaza && cerebro.est.enSuelo && !cerebro.tramoFisico && !this.sala.granadas.campoQueProtege(p)
        && !this.campoCercano(cerebro, ahora) && !this.campoEnCaminoCerca(cerebro)) {
        let rodeado = 0;
        for (const [id, m] of cerebro.memoria) {
          const z = m.visto && ahora - m.t < 0.8 ? this.sala.buscarJugadorPorId(id) : null;
          if (z && z.alive && esRolZombie(z.role) && !this.sala.granadas.estaCongelado(z) && Math.hypot(m.o[0] - yo[0], m.o[1] - yo[1]) < A.campoRodeado) rodeado++;
        }
        // Con un solo zombie común y una de hielo encima, alcanza con congelarlo: el campo se guarda
        const hace_falta = rodeado >= 2 || amenaza.jugador.role === ROLES.NEMESIS || !(this.sala.granadas.cantidad(p, "hielo") > 0);
        // Abrimos condicional: hace falta (y se acordó a tiempo: el novato se olvida bastante)
        if (hace_falta && Math.random() < (A.probCampo[clase] || 0.8)) {
          const oz = this.origenDe(amenaza.jugador);
          const rumbo = Math.atan2(oz[1] - yo[1], oz[0] - yo[0]), baja = A.campoInclinacion * Math.PI / 180;
          const dir = [Math.cos(baja) * Math.cos(rumbo), Math.cos(baja) * Math.sin(rumbo), -Math.sin(baja)];
          this.empezarTiroGranada(socketFalso, cerebro, ahora, "campo", dir, entre(A.seguroCampoSeg[clase] || [0.2, 0.35]), amenaza.jugador.id);
          return true;
        } else if (hace_falta) cerebro.proximaRevisionCampo = ahora + 1.2; // dudó: recién lo vuelve a pensar en un rato
        // Cerramos condicional de uso
      } // Cerramos condicional de amenaza
    } // Cerramos condicional de campo de fuerza
    // --- Granada de hielo: emergencia, un zombie está por agarrarlo (no corta una recarga que ya está por terminar salvo zombie encima)
    if (this.sala.granadas.cantidad(p, "hielo") > 0 && ahora >= (cerebro.proximaRevisionHielo || 0) && ahora >= cerebro.cambioHasta) {
      cerebro.proximaRevisionHielo = ahora + 0.15;
      const amenaza = this.amenazaInminente(cerebro, ahora);
      // Abrimos condicional: hay un zombie encima
      if (amenaza && !(cerebro.recargandoArma && cerebro.recargandoHasta - ahora < 0.30 && amenaza.d > A.hieloEncima)) {
        // Abrimos condicional: no siempre se acuerda a tiempo (el novato se olvida bastante)
        if (Math.random() < (A.probHielo[clase] || 0.7)) {
          const seguro = entre(A.seguroHieloSeg[clase] || [0.25, 0.4]);
          const dir = this.apuntarHielo(cerebro, amenaza.jugador, ahora, seguro);
          if (dir) {
            this.empezarTiroGranada(socketFalso, cerebro, ahora, "hielo", dir, seguro, amenaza.jugador.id);
            this.anotar(cerebro, "hielosDeEmergencia");
            return true;
          }
        } else {
          cerebro.proximaRevisionHielo = ahora + 1.2; // dudó: recién lo vuelve a pensar en un rato
          this.anotar(cerebro, "hielosOlvidados");
        } // Cerramos condicional de reacción
      } // Cerramos condicional de amenaza
    } // Cerramos condicional de granada de hielo
    // --- Granada de fuego: contra grupos de zombies a media distancia
    if (!(this.sala.granadas.cantidad(p, "fuego") > 0) || ahora < (cerebro.proximaRevisionGranada || 0) || ahora < cerebro.recargandoHasta || ahora < cerebro.cambioHasta) return false;
    cerebro.proximaRevisionGranada = ahora + azar(0.4, 0.8);
    // Zombies vivos que vio hace muy poco (solo lo que ve, filtrando muertos o cambiados de bando)
    const vistos = [];
    for (const [id, m] of cerebro.memoria) {
      if (!m.visto || ahora - m.t >= 1.5) continue;
      const z = this.sala.buscarJugadorPorId(id);
      if (z && z.alive && esRolZombie(z.role)) vistos.push(m.o);
    }
    if (vistos.length < (A.grupoGranada[clase] || 2)) return false;
    // Con un zombie encima (3D) no hay tiempo de sacar el seguro
    if (vistos.some((o) => Math.hypot(o[0] - yo[0], o[1] - yo[1], o[2] - yo[2]) < 150)) return false;
    // Abrimos bucle: el grupo más numeroso dentro de la distancia útil
    let mejor = null;
    for (const o of vistos) {
      const d = Math.hypot(o[0] - yo[0], o[1] - yo[1], o[2] - yo[2]);
      if (d < A.distanciaGranada[0] || d > A.distanciaGranada[1]) continue;
      const grupo = vistos.filter((q) => Math.hypot(q[0] - o[0], q[1] - o[1]) < 200 && Math.abs(q[2] - o[2]) < 100);
      if (!mejor || grupo.length > mejor.grupo.length) mejor = { o, grupo };
    } // Cerramos bucle de grupos
    if (!mejor || mejor.grupo.length < (A.grupoGranada[clase] || 2)) return false;
    if (Math.random() >= (A.probGranada[clase] || 0.4)) return false;
    // Centro del grupo, a la altura de los pies (ahí conviene que caiga)
    const centro = [0, 1, 2].map((k) => mejor.grupo.reduce((t, q) => t + q[k], 0) / mejor.grupo.length);
    centro[2] -= 26;
    const dir = this.apuntarGranada(cerebro, centro);
    if (!dir) { this.anotar(cerebro, "granadaSinTiroLimpio"); return false; }
    // Saca la granada y empieza a sacarle el seguro
    this.empezarTiroGranada(socketFalso, cerebro, ahora, "fuego", dir, entre(A.seguroGranadaSeg), null);
    return true;
  } // Cerramos método manejarGranada

  // Abrimos método: saca una granada y empieza a sacarle el seguro (la suelta manejarGranada cuando se cumple el tiempo)
  empezarTiroGranada(socketFalso, cerebro, ahora, tipo, dir, seguro, objetivoId) {
    const p = cerebro.player;
    const yo = cerebro.est.origen;
    // Abrimos el contenedor objeto con el tiro en curso
    cerebro.tiroGranada = {
      fase: "seguro",
      tipo,
      objetivoId,
      tirarEn: ahora + seguro,
      dir,
      mirar: [yo[0] + dir[0] * 300, yo[1] + dir[1] * 300, yo[2] + 17 + dir[2] * 300],
      armaAnterior: cerebro.arma
    }; // Cerramos el contenedor objeto tiroGranada
    p.weapon = tipo;
    cerebro.cambioHasta = ahora + seguro + 0.7;
    this.sala.broadcast({ type: "weapon_switch", id: p.id, weapon: tipo, slot: "grenade" }, socketFalso);
    cerebro.mirar = cerebro.tiroGranada.mirar;
  } // Cerramos método empezarTiroGranada

  // Abrimos método: ¿hay un zombie (que ve) a punto de agarrarlo? Devuelve { jugador, d } o null
  amenazaInminente(cerebro, ahora, distancia = AJUSTES_BOTS.hieloDistancia, encima = AJUSTES_BOTS.hieloEncima, llegadaSeg = AJUSTES_BOTS.hieloLlegadaSeg) {
    const A = AJUSTES_BOTS;
    const yo = cerebro.est.origen;
    let peor = null;
    // Abrimos bucle sobre lo que vio hace muy poco (nada de saber dónde están los que no ve)
    for (const [id, m] of cerebro.memoria) {
      if (!m.visto || ahora - m.t > 0.4) continue;
      const zombie = this.sala.buscarJugadorPorId(id);
      if (!zombie || !zombie.alive || !esRolZombie(zombie.role)) continue;
      // Uno que ya está congelado no es una amenaza (se ve el bloque de hielo)
      if (this.sala.granadas.estaCongelado(zombie)) continue;
      const dx = yo[0] - m.o[0], dy = yo[1] - m.o[1];
      const d = Math.hypot(dx, dy);
      if (d > distancia || Math.abs(m.o[2] - yo[2]) > 90) continue;
      // Qué tan rápido se le acerca (velocidad del zombie hacia él)
      const v = this.velocidadDe(zombie, m.o, ahora);
      const acercando = (v[0] * dx + v[1] * dy) / (d || 1);
      const llegada = acercando > 40 ? Math.max(0, d - A.alcanceGarra) / acercando : Infinity;
      // Abrimos condicional: encima, o llegando enseguida
      if (d < encima || llegada < llegadaSeg) {
        if (!peor || d < peor.d) peor = { jugador: zombie, d };
      } // Cerramos condicional de amenaza
    } // Cerramos bucle de memoria
    return peor;
  } // Cerramos método amenazaInminente

  // Abrimos método: dirección (en el mapa) para que la granada de hielo le pegue al zombie en el cuerpo
  // (explota al tocarlo). Calcula dónde va a estar al soltarla y prueba inclinaciones simulando el vuelo real
  apuntarHielo(cerebro, zombie, ahora, demora = 0) {
    const config = obtenerArmaServidor("hielo").granada;
    if (!config) return null;
    const yo = cerebro.est.origen;
    const ojos = [yo[0], yo[1], yo[2] + (cerebro.est.agachadoReal ? OJOS_AGACHADO : OJOS_PARADO)];
    const oz = this.origenDe(zombie);
    const v = this.velocidadDe(zombie, oz, ahora);
    // Donde va a estar el pecho del zombie cuando la granada llegue (demora del seguro + unos 0,2 s de vuelo)
    const t = demora + 0.2;
    const pecho = [oz[0] + v[0] * t, oz[1] + v[1] * t, oz[2] + 8];
    const errorRad = (AJUSTES_BOTS.errorGranadaGrados[cerebro.perfil.clase] || 3) * Math.PI / 180;
    const rumbo = Math.atan2(pecho[1] - ojos[1], pecho[0] - ojos[0]) + azar(-errorRad, errorRad);
    let mejor = null;
    // Abrimos bucle: inclinaciones de mira (grados, positivo = hacia abajo; barrido liviano de 7 ángulos)
    for (let grados = -10; grados <= 50; grados += 10) {
      const pRad = grados * Math.PI / 180 + azar(-errorRad, errorRad);
      const vista = [Math.cos(pRad) * Math.cos(rumbo), Math.cos(pRad) * Math.sin(rumbo), -Math.sin(pRad)];
      // Abrimos el contenedor objeto de prueba (mismo vuelo que una granada real, sin agregarla al juego)
      const prueba = { pos: ojos.slice(), vel: this.sala.granadas.velocidadLanzamiento(vista, config), config, quieta: false }; // Cerramos el contenedor objeto prueba
      let cerca = Infinity;
      // Abrimos bucle de 0,6 s de vuelo: lo más cerca que pasa del pecho
      for (let i = 0; i < 12 && !prueba.quieta; i++) {
        this.sala.granadas.mover(prueba, 0.05);
        cerca = Math.min(cerca, Math.hypot(prueba.pos[0] - pecho[0], prueba.pos[1] - pecho[1], (prueba.pos[2] - pecho[2]) * 0.6));
      } // Cerramos bucle de vuelo
      if (!mejor || cerca < mejor.cerca) mejor = { vista, cerca };
    } // Cerramos bucle de inclinaciones
    // Solo la tira si realmente pasa dentro del alcance útil de congelamiento (evita desperdiciarla contra paredes)
    return (mejor && mejor.cerca <= (config.radio || 240) * 0.9) ? mejor.vista : null;
  } // Cerramos método apuntarHielo

  // Abrimos método: dirección (en el mapa) para que la granada caiga en "destino".
  // Tope de 1 bot/tick + barrido grueso (paso 0.1s) → refinado fino (0.05s) para evitar picos en Workers
  apuntarGranada(cerebro, destino) {
    if (this._ultimoTickGranada === this._tickId) return null;
    this._ultimoTickGranada = this._tickId;
    const nav = this.navegacion();
    const config = obtenerArmaServidor("fuego").granada;
    if (!config) return null;
    const yo = cerebro.est.origen;
    const ojos = [yo[0], yo[1], yo[2] + (cerebro.est.agachadoReal ? OJOS_AGACHADO : OJOS_PARADO)];
    const dx = destino[0] - ojos[0], dy = destino[1] - ojos[1];
    const errorRad = (AJUSTES_BOTS.errorGranadaGrados[cerebro.perfil.clase] || 3) * Math.PI / 180;
    const rumbo = Math.atan2(dy, dx) + azar(-errorRad, errorRad);
    let mejor = null;
    // Abrimos función: prueba una inclinación de mira (grados, positivo = hacia abajo) simulando el vuelo
    const probar = (grados, pasoSim) => {
      const p = (grados * Math.PI / 180) + azar(-errorRad, errorRad);
      const vista = [Math.cos(p) * Math.cos(rumbo), Math.cos(p) * Math.sin(rumbo), -Math.sin(p)];
      const fin = this.sala.granadas.simularTrayectoria(ojos, this.sala.granadas.velocidadLanzamiento(vista, config), config, pasoSim);
      const errorFin = Math.hypot(fin[0] - destino[0], fin[1] - destino[1], fin[2] - destino[2]);
      if (!mejor || errorFin < mejor.error) {
        if (nav.seVen([fin[0], fin[1], fin[2] + 8], [destino[0], destino[1], destino[2] + 26])) mejor = { vista, error: errorFin, grados };
      }
    }; // Cerramos función probar
    // Barrido grueso rápido (paso 0.1s = 2x menos raycasts)
    for (let grados = -35; grados <= 70; grados += 15) probar(grados, 0.1);
    // Refinado exacto (0.05s) solo alrededor del mejor candidato
    if (mejor) { const g0 = mejor.grados; mejor = null; probar(g0, 0.05); probar(g0 - 7, 0.05); probar(g0 + 7, 0.05); }
    // Solo la tira si cae cerca del grupo (si no, la guarda para otra oportunidad)
    return mejor && mejor.error < 150 ? mejor.vista : null;
  } // Cerramos método apuntarGranada

  // Abrimos método: ¿este jugador cumple un rol del que depende la ronda? (Nemesis, primer zombie, último de su bando)
  esRolCritico(p) {
    if (p.role === ROLES.NEMESIS || p.esPrimerZombie) return true;
    const zombie = esRolZombie(p.role);
    let mismoBando = 0;
    // Abrimos bucle: contamos los vivos de su mismo bando
    for (const otro of this.sala.players.values()) {
      if (!otro.alive || otro.role === ROLES.SPECTATOR) continue;
      if (zombie ? esRolZombie(otro.role) : esRolHumano(otro.role)) mismoBando++;
    } // Cerramos bucle de conteo
    return mismoBando <= 1;
  } // Cerramos método esRolCritico

  // Abrimos método: ¿cuántos bots zombies vivos persiguen a este humano?
  perseguidoresDe(id) {
    let cantidad = 0;
    for (const c of this.bots.values()) if (c.persigueA === id && c.player.alive && esRolZombie(c.player.role)) cantidad++;
    return cantidad;
  } // Cerramos método perseguidoresDe

  // === Bunkers ===
  elegirBunker(cerebro, excluir = -99) {
    const nav = this.navegacion();
    if (!nav.bunkers.length) return -2;
    const tipo = cerebro.perfil.tipoBunker;
    // Novato: a veces se queda suelto en el piso o elige un escondite cualquiera (aunque tenga varias entradas)
    if (tipo === "malo") {
      const r = Math.random();
      if (r < 0.35) return -2;
      if (r < 0.7) { const i = Math.floor(Math.random() * nav.bunkers.length); return i === excluir ? -2 : i; }
    }
    const ahora = Date.now() / 1000;
    let disponibles = nav.bunkers.slice(0, AJUSTES_BOTS.bunkersEnJuego).map((b, i) => i)
      .filter((i) => i !== excluir && !(excluir !== -99 && ahora - (this.bunkerCaido.get(i) || -1e9) < 12));
    // Experto: los mejores lugares. Si la ronda YA arrancó y se anunció el Nemesis (información pública), evita los
    // túneles agachados. En la cuenta regresiva el modo todavía no se sorteó, así que ahí no se aplica (no hay trampa)
    if (tipo === "mejor") {
      const nemesisAnunciado = this.sala.roundState === "PLAYING" && this.rondaDeNemesis();
      const filtro = disponibles.filter((i) => !(nemesisAnunciado && nav.esAgachado(nav.bunkers[i].ancla)));
      disponibles = (filtro.length ? filtro : disponibles).slice(0, 4);
    }
    if (!disponibles.length) return -2;
    const ocupacion = new Map();
    for (const otro of this.bots.values()) {
      if (otro !== cerebro && otro.bunker >= 0 && otro.player.alive && esRolHumano(otro.player.role)) {
        ocupacion.set(otro.bunker, (ocupacion.get(otro.bunker) || 0) + 1);
      }
    }
    const cupo = (i) => {
      if (!this.cupoRonda.has(i)) this.cupoRonda.set(i, Math.min(nav.bunkers[i].cupo, entero(AJUSTES_BOTS.grupoMin, AJUSTES_BOTS.grupoMax)));
      return this.cupoRonda.get(i);
    };
    const empezados = disponibles.filter((i) => (ocupacion.get(i) || 0) > 0 && (ocupacion.get(i) || 0) < cupo(i));
    if (empezados.length) return empezados[Math.floor(Math.random() * empezados.length)];
    const vacios = disponibles.filter((i) => !ocupacion.get(i));
    const lista = vacios.length ? vacios : disponibles;
    const yo = cerebro.est.origen;
    let mejor = lista[0], mejorD = Infinity;
    for (let k = 0; k < 3; k++) {
      const i = lista[Math.floor(Math.random() * lista.length)];
      const a = nav.punto(nav.bunkers[i].ancla);
      const d = Math.hypot(a[0] - yo[0], a[1] - yo[1]);
      if (d < mejorD) { mejorD = d; mejor = i; }
    }
    return mejor;
  } // Cerramos método elegirBunker

  elegirPuesto(cerebro) {
    const nav = this.navegacion();
    // Suelto (sin bunker): un lugar del piso cerca de donde está (sin ordenar: se elige al azar)
    if (cerebro.bunker === -2) {
      const yo = cerebro.est.origen;
      const cerca = nav.nodosCerca(yo[0], yo[1], nav.pisoPrincipal, 500, 10, false).filter((n) => !nav.esAgachado(n));
      return cerca.length ? cerca[Math.floor(Math.random() * cerca.length)] : this.nodoActual(cerebro);
    }
    const b = nav.bunkers[cerebro.bunker];
    // Lugares libres: al menos a 36 unidades del puesto de cada compañero (así no quedan pegados)
    const usados = [];
    for (const otro of this.bots.values()) if (otro !== cerebro && otro.bunker === cerebro.bunker && otro.puesto >= 0) usados.push(nav.punto(otro.puesto));
    const libres = b.nodos.filter((n) => { const q = nav.punto(n); return usados.every((u) => Math.hypot(u[0] - q[0], u[1] - q[1]) >= 36 || Math.abs(u[2] - q[2]) > 60); });
    const lista = libres.length ? libres : b.nodos;
    return lista[Math.floor(Math.random() * lista.length)];
  } // Cerramos método elegirPuesto

  // Abrimos método: otro lugar del mismo bunker, a unos pasos, libre y con el zombie a la vista (-1 si no hay)
  puestoVecino(cerebro, objetivo) {
    const nav = this.navegacion();
    const [min, max] = AJUSTES_BOTS.pasitosDistancia;
    const yo = cerebro.est.origen, pies = this.pies(cerebro);
    const usados = [];
    for (const otro of this.bots.values()) if (otro !== cerebro && otro.bunker === cerebro.bunker && otro.puesto >= 0 && otro.player.alive) usados.push(nav.punto(otro.puesto));
    const cerca = nav.bunkers[cerebro.bunker].nodos.filter((n) => {
      const q = nav.punto(n), d = Math.hypot(q[0] - yo[0], q[1] - yo[1]);
      return d >= min && d <= max && Math.abs(q[2] - pies) < 20 && !nav.esAgachado(n)
        && usados.every((u) => Math.hypot(u[0] - q[0], u[1] - q[1]) >= 36);
    });
    const blanco = [objetivo.o[0], objetivo.o[1], objetivo.o[2] + 8];
    for (let i = 0; i < 5 && cerca.length; i++) {
      const n = cerca[Math.floor(Math.random() * cerca.length)], c = nav.centroNodo(n);
      if (nav.seVen([c[0], c[1], c[2] + OJOS_PARADO], blanco)) return n;
    }
    return -1;
  } // Cerramos método puestoVecino

  // === Humanos ===
  pensarHumano(socketFalso, cerebro, ahora, jugando) {
    const nav = this.navegacion();
    // Validamos que el objetivo siga vivo y siendo zombie, y leemos su posición VIVA (evita rematar/kiting a cadáveres o congelar coords de jugadores reales)
    const objRaw = jugando ? cerebro.objetivo : null;
    let objetivo = null;
    if (objRaw && objRaw.jugador && objRaw.jugador.alive && esRolZombie(objRaw.jugador.role)) {
      const oVivo = this.origenDe(objRaw.jugador);
      const yoH = cerebro.est.origen;
      objetivo = { jugador: objRaw.jugador, o: oVivo, d: Math.hypot(oVivo[0] - yoH[0], oVivo[1] - yoH[1], oVivo[2] - yoH[2]) };
    } else if (objRaw) {
      cerebro.objetivo = null;
    }
    const perfil = cerebro.perfil;
    cerebro.mirar = null;
    cerebro.mirarObjetivoId = null;
    cerebro.giro = 6.5;
    cerebro.quieto = false;
    cerebro.brincar = false;
    cerebro.caminando = false;

    // --- WAITING: paseo tranquilo por el mapa (todavía no hay partida)
    if (this.sala.roundState === "WAITING") {
      cerebro.bunker = -1;
      cerebro.caminando = true;
      if (!this.tieneRutaPendiente(cerebro) && (cerebro.camino.length === 0 || ahora >= cerebro.repensarEn)) {
        this.irA(cerebro, Math.floor(Math.random() * nav.cantidad));
        cerebro.repensarEn = ahora + azar(6, 14);
      }
      return;
    }

    // --- Presión: varios zombies vivos cerca o el Nemesis a la vista (pierde puntería; algunos entran en pánico)
    let cercanos = 0, nemesisCerca = false;
    for (const [id, m] of cerebro.memoria) {
      if (!m.visto || ahora - m.t > 1.2) continue;
      const j = this.sala.buscarJugadorPorId(id);
      if (!j || !j.alive || !esRolZombie(j.role)) continue;
      const d = Math.hypot(m.o[0] - cerebro.est.origen[0], m.o[1] - cerebro.est.origen[1], m.o[2] - cerebro.est.origen[2]);
      if (d < 500) cercanos++;
      if (j.role === ROLES.NEMESIS && d < 900) nemesisCerca = true;
    }
    const presion = cercanos >= 2 || nemesisCerca;
    if (presion && !cerebro.bajoPresion && jugando && ahora - (cerebro.ultimoPanico || 0) > 20 && Math.random() < perfil.panico) {
      cerebro.ultimoPanico = ahora;
      // Pánico: sale corriendo por una mala ruta
      cerebro.panicoHasta = ahora + azar(3, 6);
      const yo = cerebro.est.origen;
      const lejos = nav.nodosCerca(yo[0], yo[1], this.pies(cerebro), 900, 400, false).filter((n) => !nav.esAgachado(n));
      if (lejos.length) this.irA(cerebro, lejos[Math.floor(Math.random() * lejos.length)]);
      this.anotar(cerebro, "panicos");
      console.log(`[BOT] ${cerebro.player.name} entró en pánico`);
    }
    cerebro.bajoPresion = presion;

    // --- Granada de fuego: si está en pleno tiro (sacando el seguro o recién tirada), solo mira hacia donde tira
    const tirandoGranada = jugando && this.manejarGranada(socketFalso, cerebro, ahora);
    // --- A quién mira: al zombie que ve; si no, a donde vio/oyó uno; si no, a donde dispara su grupo; si no, vigila
    if (tirandoGranada) {
      // (cerebro.mirar ya apunta hacia el tiro)
    } else if (objetivo) {
      // Apunta al pecho de lejos y va subiendo hacia la cabeza a medida que el zombie se acerca; mirarHacia suma deriva e inercia humana
      const sube = this.buscaCabeza(cerebro, objetivo.d) * Math.min(1, perfil.cabezaCerca / 0.4);
      cerebro.mirar = [objetivo.o[0], objetivo.o[1], objetivo.o[2] + (objetivo.jugador.crouch ? 2 + 9 * sube : 3 + 19 * sube)];
      cerebro.mirarObjetivoId = objetivo.jugador.id;
      this.manejarArmas(socketFalso, cerebro, objetivo, ahora);
      this.disparar(socketFalso, cerebro, objetivo, ahora);
    } else {
      this.manejarArmas(socketFalso, cerebro, null, ahora);
      const recuerdo = jugando ? this.recuerdoMasReciente(cerebro) : null;
      const alerta = cerebro.bunker >= 0 ? this.alertas.get(cerebro.bunker) : null;
      if (recuerdo && ahora - recuerdo.t < 2.5) {
        cerebro.mirar = [recuerdo.o[0], recuerdo.o[1], recuerdo.o[2] + 10];
        // Si le pegaron por la espalda gira rápido (el experto tarda ~0,2 s en darse vuelta)
        cerebro.giro = ahora - (cerebro.heridoEn || 0) < 0.8 ? perfil.giroHerido : 5;
      } else if (alerta && ahora - alerta.t < 2 && ahora - alerta.t > cerebro.perfil.reaccion * 0.6) {
        // Un compañero está tirando: se da vuelta a ver qué pasa (con su propio retraso)
        cerebro.mirar = alerta.o;
        cerebro.giro = 6;
      }
    }

    // --- Campo de fuerza: mientras lo tira se queda en el lugar; adentro de uno (o corriendo hacia uno) no hace otra cosa que disparar
    if (jugando) {
      if (cerebro.tiroGranada && cerebro.tiroGranada.tipo === "campo") { cerebro.quieto = true; cerebro.camino = []; return; }
      if (this.usarCampo(cerebro, objetivo, ahora)) { cerebro.panicoHasta = 0; return; }
    }

    // --- Pánico en curso: corre sin pensar (no cancelamos mientras la ruta asincrónica sigue en cola)
    if (ahora < cerebro.panicoHasta) {
      if (cerebro.camino.length === 0 && !this.tieneRutaPendiente(cerebro)) cerebro.panicoHasta = 0;
      return;
    }

    // --- Kiting: si un zombie se le viene encima fuera del bunker (o es el Nemesis), retrocede disparando
    const pPuesto = cerebro.puesto >= 0 ? nav.punto(cerebro.puesto) : null;
    const enPuesto = Boolean(pPuesto
      && Math.hypot(pPuesto[0] - cerebro.est.origen[0], pPuesto[1] - cerebro.est.origen[1]) < 30
      && Math.abs(pPuesto[2] - this.pies(cerebro)) < 48);
    const contraNemesis = objetivo && objetivo.jugador.role === ROLES.NEMESIS;
    // (si los zombies vienen perdiendo, los humanos se confían y se alejan menos)
    const distanciaKite = perfil.kiting * (contraNemesis ? 1.6 : 1) * Math.min(1, 1 + 0.3 * this.equilibrio);
    if (objetivo && perfil.kiting > 0 && objetivo.d < distanciaKite
      && (!enPuesto || (contraNemesis && perfil.clase === "experto") || (objetivo.d < AJUSTES_BOTS.retrocederEnPuesto && !this.sala.granadas.estaCongelado(objetivo.jugador)))) {
      if (ahora >= cerebro.kiteEn) {
        cerebro.kiteEn = ahora + 0.6;
        const yo = cerebro.est.origen;
        const alejX = yo[0] - objetivo.o[0], alejY = yo[1] - objetivo.o[1];
        const alejL = Math.hypot(alejX, alejY) || 1;
        const ux = alejX / alejL, uy = alejY / alejL;
        const ojosKite = [yo[0], yo[1], yo[2] + (cerebro.est.agachadoReal ? OJOS_AGACHADO : OJOS_PARADO)];
        let mejor = -1, mejorPunt = -Infinity;
        for (const n of nav.nodosCerca(yo[0], yo[1], this.pies(cerebro), 260, 40)) {
          if (nav.esAgachado(n)) continue;
          const q = nav.punto(n);
          const dZ = Math.hypot(q[0] - objetivo.o[0], q[1] - objetivo.o[1]);
          if (dZ <= objetivo.d + 16) continue;
          const qx = q[0] - yo[0], qy = q[1] - yo[1];
          const qL = Math.hypot(qx, qy) || 1;
          const dot = (qx * ux + qy * uy) / qL;
          // Evitamos nodos detrás de una pared o en dirección hacia el zombie
          if (dot < -0.15) continue;
          const cN = nav.centroNodo(n);
          if (!nav.seVen(ojosKite, [cN[0], cN[1], cN[2] + 8])) continue;
          const punt = dZ + dot * 80;
          if (punt > mejorPunt) { mejorPunt = punt; mejor = n; }
        }
        if (mejor >= 0) { this.irA(cerebro, mejor); this.anotar(cerebro, "kiting"); }
      }
      // Contra el Nemesis el experto se mueve saltando para que no lo agarre
      cerebro.brincar = contraNemesis && perfil.clase === "experto";
      return;
    }

    // --- El experto no se encierra en un túnel contra el Nemesis: busca otro lugar
    if (this.rondaDeNemesis() && perfil.clase === "experto" && !cerebro.reeligioNemesis && cerebro.bunker >= 0 && jugando) {
      cerebro.reeligioNemesis = true;
      if (nav.esAgachado(nav.bunkers[cerebro.bunker].ancla)) { cerebro.bunker = -1; this.evento("experto_sale_del_tunel_por_nemesis"); }
    }

    // --- Bunker caído: si infectaron a alguien adentro, el experto se va enseguida (el experimentado a veces, el novato no)
    if (cerebro.bunker >= 0 && jugando && cerebro.huyoDe !== cerebro.bunker && (cerebro.huidas || 0) < 2) {
      const caido = this.bunkerCaido.get(cerebro.bunker);
      if (caido && ahora - caido < 6 && ahora - caido > (perfil.clase === "experto" ? 0.1 : 1)) {
        cerebro.huyoDe = cerebro.bunker;
        if (Math.random() < perfil.huyeBunkerCaido) {
          const viejo = cerebro.bunker;
          cerebro.huidas = (cerebro.huidas || 0) + 1;
          cerebro.bunker = this.elegirBunker(cerebro, viejo);
          if (cerebro.bunker !== viejo) {
            cerebro.puesto = this.elegirPuesto(cerebro);
            this.irA(cerebro, cerebro.puesto);
            this.anotar(cerebro, "huidasBunkerCaido");
            console.log(`[BOT] ${cerebro.player.name} abandona el bunker caído`);
          }
        }
      }
    }

    // Abrimos condicional: elegir bunker (en la cuenta regresiva cada clase decide a su ritmo)
    if (cerebro.bunker === -1) {
      if (!cerebro.decidirEn) {
        cerebro.decidirEn = ahora + entre(perfil.dudaCountdown);
        // El novato duda dando vueltas cerca
        if (perfil.clase === "novato" && cerebro.decidirEn - ahora > 1) {
          const yo = cerebro.est.origen;
          const cerca = nav.nodosCerca(yo[0], yo[1], this.pies(cerebro), 200, 40);
          if (cerca.length) this.irA(cerebro, cerca[Math.floor(Math.random() * cerca.length)]);
        }
      }
      if (ahora < cerebro.decidirEn) return;
      cerebro.bunker = this.elegirBunker(cerebro);
      if (cerebro.bunker === -1) return;
      cerebro.puesto = this.elegirPuesto(cerebro);
      this.irA(cerebro, cerebro.puesto);
      cerebro.repensarEn = ahora + 3;
    } // Cerramos condicional de elección de bunker

    // --- "Error humano": sale del bunker un rato
    if (jugando && ahora >= cerebro.errorEn) {
      cerebro.errorEn = Infinity;
      cerebro.errorHasta = ahora + entre(AJUSTES_BOTS.errorDuracionSeg);
      const yo = cerebro.est.origen;
      let destino = -1;
      for (let i = 0; i < 30 && destino < 0; i++) {
        const n = Math.floor(Math.random() * nav.cantidad);
        const q = nav.punto(n);
        const d = Math.hypot(q[0] - yo[0], q[1] - yo[1]);
        if (d > 250 && d < 900 && !nav.esAgachado(n)) destino = n;
      }
      if (destino >= 0) this.irA(cerebro, destino);
      console.log(`[BOT] ${cerebro.player.name} salió del bunker (error humano)`);
    }
    if (cerebro.errorHasta > 0) {
      if (ahora < cerebro.errorHasta) {
        // Si ya llegó al punto exterior del "error humano", sigue vigilando o patrullando cerca en vez de congelarse como estatua
        if (cerebro.camino.length === 0 && !this.tieneRutaPendiente(cerebro)) {
          if (objetivo) {
            cerebro.errorHasta = 0;
            this.irA(cerebro, cerebro.puesto);
            cerebro.repensarEn = ahora + 2;
            return;
          }
          const yoErr = cerebro.est.origen;
          const cercaErr = nav.nodosCerca(yoErr[0], yoErr[1], this.pies(cerebro), 220, 40).filter((n) => !nav.esAgachado(n));
          if (cercaErr.length) this.irA(cerebro, cercaErr[Math.floor(Math.random() * cercaErr.length)]);
        }
        return;
      }
      cerebro.errorHasta = 0;
      this.irA(cerebro, cerebro.puesto);
      cerebro.repensarEn = ahora + 3;
      return;
    }

    // --- En camino o en el bunker
    const puesto = nav.punto(cerebro.puesto);
    const o = cerebro.est.origen;
    const llego = Math.hypot(puesto[0] - o[0], puesto[1] - o[1]) < 24 && Math.abs(puesto[2] - this.pies(cerebro)) < 30;
    if (llego) {
      cerebro.camino = [];
      cerebro.quieto = true;
      if (!cerebro.llegoRegistrado) {
        cerebro.llegoRegistrado = true;
        this.anotar(cerebro, "llegadas");
        this.anotar(cerebro, "segundosHastaBunker", ahora - cerebro.inicioRonda);
      }
      // Tirando desde el bunker cambia de lugar cada tanto, a un puesto cercano desde donde también lo ve
      if (objetivo && perfil.kiting > 0 && cerebro.bunker >= 0 && ahora >= (cerebro.pasitoEn || 0)) {
        if (cerebro.pasitoEn) {
          const n = this.puestoVecino(cerebro, objetivo);
          if (n >= 0) { cerebro.puesto = n; this.irA(cerebro, n); cerebro.repensarEn = ahora + 3; cerebro.quieto = false; this.anotar(cerebro, "pasitos"); }
        }
        cerebro.pasitoEn = ahora + entre(AJUSTES_BOTS.pasitosSeg);
      }
      if (cerebro.moverEnBunkerEn === 0) {
        cerebro.moverEnBunkerEn = ahora + azar(7, 15);
      } else if (ahora >= cerebro.moverEnBunkerEn) {
        cerebro.moverEnBunkerEn = ahora + azar(7, 15);
        if (Math.random() < 0.5 && !objetivo) {
          cerebro.puesto = this.elegirPuesto(cerebro);
          this.irA(cerebro, cerebro.puesto);
          cerebro.quieto = false;
        }
      }
      // Vigilancia: orienta su sector hacia la entrada del bunker (o hacia espacio abierto), nunca clavado contra la pared trasera
      if (!cerebro.mirar) {
        if (ahora >= cerebro.cambiarMiradaEn) {
          cerebro.cambiarMiradaEn = ahora + azar(1.2, 3.6);
          let yawBase = cerebro.miradaLibre;
          if (cerebro.bunker >= 0 && nav.bunkers[cerebro.bunker] && nav.bunkers[cerebro.bunker].listaEntradas && nav.bunkers[cerebro.bunker].listaEntradas.length) {
            const ents = nav.bunkers[cerebro.bunker].listaEntradas;
            let entCerca = ents[0], entD = Infinity;
            for (let i = 0; i < ents.length; i++) {
              const ec = ents[i].centro;
              const d = Math.hypot(ec[0] - o[0], ec[1] - o[1]);
              if (d < entD) { entD = d; entCerca = ents[i]; }
            }
            const ref = entCerca.afuera != null ? nav.punto(entCerca.afuera) : entCerca.centro;
            yawBase = Math.atan2(-(ref[0] - o[0]), ref[1] - o[1]);
            cerebro.miradaObjetivo = angulo(yawBase + azar(-0.85, 0.85));
          } else {
            // Suelto afuera: elige una dirección con línea libre en vez de mirar directo a un muro
            const ojosVig = [o[0], o[1], o[2] + (cerebro.est.agachadoReal ? OJOS_AGACHADO : OJOS_PARADO)];
            let elegida = angulo(cerebro.miradaLibre + azar(-1.3, 1.3));
            for (let k = 0; k < 4; k++) {
              const cand = k === 0 ? elegida : azar(-Math.PI, Math.PI);
              if (nav.seVen(ojosVig, [ojosVig[0] - Math.sin(cand) * 180, ojosVig[1] + Math.cos(cand) * 180, ojosVig[2]])) {
                elegida = cand;
                break;
              }
            }
            cerebro.miradaObjetivo = elegida;
          }
        }
        cerebro.miradaLibre = angulo(cerebro.miradaLibre + Math.max(-0.07, Math.min(0.07, angulo(cerebro.miradaObjetivo - cerebro.miradaLibre) * 0.14)));
        cerebro.mirar = [o[0] - Math.sin(cerebro.miradaLibre) * 300, o[1] + Math.cos(cerebro.miradaLibre) * 300, o[2]];
        cerebro.giro = cerebro.perfil.giroVigilancia;
      }
      return;
    }
    if (cerebro.camino.length === 0 || ahora >= cerebro.repensarEn) {
      this.irA(cerebro, cerebro.puesto);
      cerebro.repensarEn = ahora + 3;
    }
  } // Cerramos método pensarHumano

  // Abrimos método: cambia el arma en la mano (todos lo ven en el modelo del bot)
  cambiarArma(socketFalso, cerebro, id, ahora) {
    const p = cerebro.player;
    if (cerebro.arma === id) return;
    const arma = obtenerArmaServidor(id);
    cerebro.arma = id;
    p.weapon = id;
    cerebro.cambioHasta = ahora + azar(0.45, 0.7);
    cerebro.recargandoHasta = 0;
    cerebro.recargandoArma = null;
    cerebro.balasRafaga = 0;
    this.sala.broadcast({ type: "weapon_switch", id: p.id, weapon: id, slot: arma.slot }, socketFalso);
  } // Cerramos método cambiarArma

  // Abrimos método: el arma principal de este bot (la de su rol si tiene una propia, como el Survivor; si no, la que prefiere)
  armaPrincipal(cerebro) {
    const propia = obtenerArmaDeRol(cerebro.player.role);
    return propia ? propia.id : cerebro.perfil.principal;
  } // Cerramos método armaPrincipal

  // Abrimos método: la otra arma que lleva encima (principal + Desert; si la principal es la Desert, el AK)
  armaAlterna(cerebro, id) {
    const principal = this.armaPrincipal(cerebro);
    if (id === "deagle") return principal === "deagle" ? "ak47" : principal;
    return "deagle";
  } // Cerramos método armaAlterna

  // Abrimos método: decide cuándo sacar la Desert, cuándo volver al arma principal y cuándo recargar
  manejarArmas(socketFalso, cerebro, objetivo, ahora) {
    const p = cerebro.player;
    if (!p.stats || !p.stats.hasWeapon || ahora < cerebro.cambioHasta) return;
    // Abrimos condicional: recargando. Si se le viene uno encima y falta para terminar, corta la recarga y saca la otra arma
    if (ahora < cerebro.recargandoHasta) {
      const otra = this.armaAlterna(cerebro, cerebro.arma);
      if (objetivo && cerebro.perfil.cambiaRapido && objetivo.d < AJUSTES_BOTS.cortarRecargaDistancia
        && cerebro.recargandoHasta - ahora > AJUSTES_BOTS.cortarRecargaFalta && (cerebro.municion[otra] || 0) > 0
        && !this.sala.granadas.estaCongelado(objetivo.jugador)) {
        this.cambiarArma(socketFalso, cerebro, otra, ahora);
        cerebro.volverPrincipalEn = ahora + azar(2.5, 4.5);
        this.anotar(cerebro, "recargasCortadas");
      }
      return;
    } // Cerramos condicional de recarga
    // Si terminó una recarga en curso, recién ahora cargamos las balas (evita cancelar recarga gratis)
    if (cerebro.recargandoArma) {
      this.cargarDesdeReserva(cerebro, cerebro.recargandoArma);
      cerebro.recargandoArma = null;
      cerebro.umbralRecarga = azar(0.4, 0.7);
    }
    const principal = this.armaPrincipal(cerebro);
    const otraEnMano = this.armaAlterna(cerebro, cerebro.arma);
    const escopeta = AJUSTES_BOTS.armaEscopeta;
    // Arma en mano sin balas ni reserva (modo "normal"): cualquier clase y a cualquier distancia saca la otra si tiene
    // Abrimos condicional: arma vacía del todo y la otra con balas
    if (this.sinMunicion(cerebro, cerebro.arma) && !this.sinMunicion(cerebro, otraEnMano)) {
      this.cambiarArma(socketFalso, cerebro, otraEnMano, ahora);
      cerebro.volverPrincipalEn = ahora + azar(4, 8);
      return;
    } // Cerramos condicional de arma vacía
    // Abrimos condicional: peleando
    if (objetivo) {
      const vida = objetivo.jugador.hp / Math.max(1, (objetivo.jugador.stats && objetivo.jugador.stats.maxHp) || objetivo.jugador.hp);
      // Rematar con la Desert a un zombie que ya casi cae
      if (cerebro.perfil.rematador && cerebro.arma === "ak47" && vida < 0.22 && objetivo.d < 1000 && cerebro.municion.deagle > 0) {
        this.cambiarArma(socketFalso, cerebro, "deagle", ahora);
        cerebro.volverPrincipalEn = ahora + azar(3, 6);
        return;
      }
      // Escopeta: es de corto alcance. Lejos saca la Desert; cuando el zombie se acerca vuelve a la escopeta
      if (principal === escopeta) {
        const novato = cerebro.perfil.clase === "novato";
        const guardar = AJUSTES_BOTS.escopetaGuardar * (novato ? 1.5 : 1);
        if (cerebro.arma === escopeta && objetivo.d > guardar && (cerebro.municion.deagle || 0) > 0) {
          this.cambiarArma(socketFalso, cerebro, "deagle", ahora);
          cerebro.volverPrincipalEn = ahora + azar(0.8, 1.6);
          return;
        }
        if (cerebro.arma === "deagle" && objetivo.d < AJUSTES_BOTS.escopetaSacar && ahora >= cerebro.volverPrincipalEn && (cerebro.municion[escopeta] || 0) > 0) {
          this.cambiarArma(socketFalso, cerebro, escopeta, ahora);
          return;
        }
      } // Cerramos condicional de escopeta
      // Se quedó sin balas con el zombie encima: cambia en vez de recargar (el novato no: recarga ahí nomás)
      if (cerebro.perfil.cambiaRapido && cerebro.municion[cerebro.arma] <= 0 && objetivo.d < 600 && cerebro.municion[otraEnMano] > 0) {
        this.cambiarArma(socketFalso, cerebro, otraEnMano, ahora);
        cerebro.volverPrincipalEn = ahora + azar(4, 8);
        return;
      }
      if (cerebro.municion[cerebro.arma] <= 0) this.recargar(socketFalso, cerebro, ahora);
      return;
    } // Cerramos condicional de pelea
    // Tranquilo: vuelve a su arma preferida y recarga lo que gastó (si la preferida quedó sin nada, no vuelve)
    if (cerebro.arma !== principal && ahora >= cerebro.volverPrincipalEn && !this.sinMunicion(cerebro, principal)) {
      this.cambiarArma(socketFalso, cerebro, principal, ahora);
      return;
    }
    const lleno = obtenerArmaServidor(cerebro.arma).magSize || 30;
    // El Survivor tarda casi 6 segundos en cambiar la caja: si hay zombies cerca, no recarga hasta que le quedan pocas balas
    const umbral = p.role === ROLES.SURVIVOR && this.recuerdoMasReciente(cerebro)
      ? AJUSTES_BOTS.survivor.recargaConZombies : (cerebro.umbralRecarga || 0.55);
    if (cerebro.municion[cerebro.arma] < lleno * umbral) {
      // El experto escalona: si un compañero del bunker está recargando y hay zombies cerca, espera y cubre
      if (cerebro.perfil.escalona && cerebro.bunker >= 0 && cerebro.municion[cerebro.arma] > 0 && this.recuerdoMasReciente(cerebro)) {
        for (const otro of this.bots.values()) {
          if (otro !== cerebro && otro.bunker === cerebro.bunker && esRolHumano(otro.player.role) && ahora < otro.recargandoHasta) {
            this.anotar(cerebro, "recargasEscalonadas");
            return;
          }
        }
      }
      this.recargar(socketFalso, cerebro, ahora);
    }
    // La otra arma (la que no tiene en mano) también se recarga "sola" con el tiempo, con la reserva real
    if (cerebro.municion[otraEnMano] <= 0 && Math.random() < 0.01) this.cargarDesdeReserva(cerebro, otraEnMano);
  } // Cerramos método manejarArmas

  // Abrimos método: ¿el arma no tiene ni balas en el cargador ni en la reserva? (solo pasa en modo "normal")
  sinMunicion(cerebro, id) {
    const reserva = cerebro.reserva ? cerebro.reserva[id] : Infinity;
    return (cerebro.municion[id] || 0) <= 0 && !(reserva > 0);
  } // Cerramos método sinMunicion

  // Abrimos método: pasa balas de la reserva al cargador (devuelve cuántas cargó). Respeta CONFIG_MUNICION
  cargarDesdeReserva(cerebro, id) {
    const arma = obtenerArmaServidor(id);
    const lleno = arma.magSize || 30;
    const faltan = Math.max(0, lleno - (cerebro.municion[id] || 0));
    const hay = cerebro.reserva ? cerebro.reserva[id] : Infinity;
    const carga = Math.min(faltan, hay);
    // Abrimos condicional: si hay algo para cargar, lo pasamos
    if (carga > 0) {
      cerebro.municion[id] = (cerebro.municion[id] || 0) + carga;
      if (cerebro.reserva && Number.isFinite(cerebro.reserva[id])) cerebro.reserva[id] -= carga;
    } // Cerramos condicional de carga
    return carga;
  } // Cerramos método cargarDesdeReserva

  recargar(socketFalso, cerebro, ahora) {
    const arma = obtenerArmaServidor(cerebro.arma);
    if ((cerebro.municion[cerebro.arma] || 0) >= (arma.magSize || 30)) return;
    // Sin reserva (modo "normal"): no puede recargar; el manejo de armas intentará la otra
    if (!(cerebro.reserva && cerebro.reserva[cerebro.arma] > 0)) return;
    cerebro.recargandoHasta = ahora + (arma.reloadTime || 2.4) * azar(1, 1.1);
    cerebro.recargandoArma = cerebro.arma;
    this.sala.broadcast({ type: "weapon_reload", id: cerebro.player.id, weapon: arma.id }, socketFalso);
  }

  // Abrimos método: cuánto apunta a la cabeza según lo cerca que está el zombie (0 = al pecho, 1 = de lleno a la cabeza)
  buscaCabeza(cerebro, d) {
    const [cerca, lejos] = AJUSTES_BOTS.cabezaDistancia;
    return Math.max(0, Math.min(1, (lejos - d) / (lejos - cerca)));
  } // Cerramos método buscaCabeza

  // Abrimos método de disparo de un bot humano
  disparar(socketFalso, cerebro, enemigo, ahora) {
    const p = cerebro.player;
    if (!p.stats || !p.stats.hasWeapon) return;
    if (!enemigo || !enemigo.jugador || !enemigo.jugador.alive || !esRolZombie(enemigo.jugador.role)) return;
    if (ahora < cerebro.recargandoHasta || ahora < cerebro.cambioHasta) return;
    if ((cerebro.municion[cerebro.arma] || 0) <= 0) return;
    // Reflejos propios: cada bot tarda distinto en reaccionar desde que lo vio
    const desde = cerebro.vistoDesde.get(enemigo.jugador.id);
    const esSurvivor = p.role === ROLES.SURVIVOR;
    if (desde === undefined || ahora - desde < cerebro.perfil.reaccion * (1 - 0.25 * this.equilibrio)) return;
    if (ahora < cerebro.proximoDisparo) return;
    // Umbral amplio (30°): los bots disparan ráfagas aunque la mira humana esté todavía alcanzando a un Nemesis rápido
    // (la probabilidad de impacto abajo ya penaliza los tiros con desvioMirada alto)
    if (cerebro.desvioMirada > 0.52) return;

    // C4: tres rayos al blanco usando su posición VIVA (evita disparar a través de paredes por caché de 0.32 s)
    const nav = this.navegacion();
    const yoOjos = cerebro.est.origen;
    const posEnemigo = this.origenDe(enemigo.jugador);
    const distEnemigo = Math.hypot(posEnemigo[0] - yoOjos[0], posEnemigo[1] - yoOjos[1], posEnemigo[2] - yoOjos[2]);
    const ojosTirador = [yoOjos[0], yoOjos[1], yoOjos[2] + (cerebro.est.agachadoReal ? OJOS_AGACHADO : OJOS_PARADO)];
    const alturas = enemigo.jugador.crouch ? AJUSTES_BOTS.rayosAgachado : AJUSTES_BOTS.rayosParado;
    const libres = [false, false, false];
    let cuantosLibres = 0;
    // Abrimos bucle de los tres rayos
    for (let r = 0; r < 3; r++) {
      libres[r] = nav.seVen(ojosTirador, [posEnemigo[0], posEnemigo[1], posEnemigo[2] + alturas[r]]);
      if (libres[r]) cuantosLibres++;
    } // Cerramos bucle de rayos
    if (cuantosLibres === 0) return;

    const arma = obtenerArmaServidor(cerebro.arma);
    const perdigones = Math.max(1, Math.floor(Number(arma.perdigones) || 1));
    const esEscopeta = perdigones > 1;
    // Con la escopeta no gasta cartuchos en un zombie lejano (el novato sí, total "algo le pega")
    if (esEscopeta && cerebro.perfil.clase !== "novato" && distEnemigo > AJUSTES_BOTS.escopetaMaxTiro) return;
    // En modo "cargador" el cargador nunca baja (como zp_human_unlimited_ammo para el cargador)
    if (!(CONFIG_MUNICION && CONFIG_MUNICION.modo === "cargador")) cerebro.municion[cerebro.arma]--;
    const balaEnRafaga = ++cerebro.balasRafaga;
    const esPistola = arma.id === "deagle";
    // Cadencia "humana": nadie aprieta al ritmo perfecto del arma; con la Desert aún menos
    cerebro.proximoDisparo = ahora + (arma.fireRate || 0.1) * cerebro.perfil.gatillo * (esPistola ? azar(1.3, 2.3) : esEscopeta ? azar(1.4, 2.6) : azar(1, 1.3));
    if (esEscopeta) cerebro.balasRafaga = 0; // la escopeta no hace ráfagas: tiro a tiro
    if (!esPistola && !esEscopeta && cerebro.balasRafaga >= cerebro.largoRafaga) {
      cerebro.balasRafaga = 0;
      cerebro.largoRafaga = entero(cerebro.perfil.rafaga[0], cerebro.perfil.rafaga[1]);
      cerebro.proximoDisparo = ahora + entre(cerebro.perfil.pausaRafaga);
    }

    if (typeof this.sala.encolarDisparo === "function") {
      this.sala.encolarDisparo(p.id, arma.id);
    } else {
      this.sala.broadcast({ type: "weapon_fire", id: p.id, weapon: arma.id }, socketFalso);
    }
    // Retroceso visual realista en la mira del bot al disparar (se nota al espectearlo)
    if (cerebro.mira) {
      const kRec = esEscopeta ? 2.4 : esPistola ? 1.45 : 1.0;
      cerebro.mira.retroPitch = Math.min(0.18, (cerebro.mira.retroPitch || 0) + azar(0.016, 0.032) * kRec);
      cerebro.mira.retroYaw = Math.max(-0.12, Math.min(0.12, (cerebro.mira.retroYaw || 0) + azar(-0.020, 0.020) * kRec));
    }
    p.ultimoDisparoEn = ahora;
    this.oirDisparo(p);
    if (cerebro.bunker >= 0) this.alertas.set(cerebro.bunker, { o: [posEnemigo[0], posEnemigo[1], posEnemigo[2] + 10], t: ahora });

    const t = Math.min(1, distEnemigo / 2000);
    const punteria = esSurvivor ? AJUSTES_BOTS.survivor : AJUSTES_BOTS;
    let prob = (punteria.punteriaCerca + (punteria.punteriaLejos - punteria.punteriaCerca) * t) * cerebro.perfil.punteria;
    if (esPistola) prob *= 1.15;
    if (esEscopeta) prob *= 1.35; // la nube de perdigones perdona errores de puntería
    if (balaEnRafaga > 4 && !esSurvivor) prob *= 0.8; // el retroceso abre la ráfaga (incluida la última bala)
    if (!cerebro.quieto && !esSurvivor) prob *= 0.7;
    if (!cerebro.est.enSuelo) prob *= 0.5;                       // saltando no se apunta bien
    if (cerebro.bajoPresion) prob *= cerebro.perfil.presionPunteria; // bajo presión pierde puntería
    prob *= 1 + 0.4 * this.equilibrio;
    // C4: cobertura parcial (detrás de una caja solo asoma la cabeza, por ejemplo)
    prob *= (libres[0] && cuantosLibres === 1) ? AJUSTES_BOTS.coberturaSoloCabeza : AJUSTES_BOTS.coberturaPunteria[cuantosLibres];
    // C4: blanco que cruza de costado. Lo que cuenta es la velocidad angular (de cerca cruza "más rápido")
    const v = this.velocidadDe(enemigo.jugador, posEnemigo, ahora);
    const lx = posEnemigo[0] - yoOjos[0], ly = posEnemigo[1] - yoOjos[1];
    const lh = Math.hypot(lx, ly) || 1;
    // Lo que cruza de costado y lo que salta (bunny hop) cuesta seguirlo
    const lateral = Math.abs((v[0] * ly - v[1] * lx) / lh) + Math.abs(v[2]) * 0.5;
    const angular = lateral / Math.max(100, distEnemigo);
    // (encima del Survivor el blanco ocupa toda la mira: que se mueva de costado ya no lo salva)
    const costado = esSurvivor ? Math.min(1, distEnemigo / 400) : 1;
    prob /= 1 + angular * costado * (AJUSTES_BOTS.seguimientoLateral[cerebro.perfil.clase] || 1.5);
    // Coherencia visual: cuanto más corrida esté la mira humana del blanco, menor chance de acertar
    prob *= Math.max(0.45, 1 - (cerebro.desvioMirada || 0) * 1.4);
    this.anotar(cerebro, "tiros");
    // Abrimos condicional: la bala pega
    if (Math.random() < prob) {
      const yo = cerebro.est.origen;
      const largo = Math.max(1, distEnemigo);
      // Solo puede ser a la cabeza si la cabeza está a la vista; si es lo único que asoma, todo impacto es a la cabeza
      const soloCabeza = libres[0] && cuantosLibres === 1;
      const pf = cerebro.perfil;
      const probCabeza = pf.probCabeza + (pf.cabezaCerca - pf.probCabeza) * this.buscaCabeza(cerebro, distEnemigo);
      const cabeza = libres[0] && (soloCabeza || Math.random() < probCabeza * (esPistola ? 1.4 : 1));
      this.anotar(cerebro, "aciertos");
      // Escopeta: la nube se abre con la distancia; cuenta cuántos perdigones entran en el cuerpo del zombie
      if (esEscopeta) {
        const abertura = Math.max(1, distEnemigo * (Number(arma.dispersion) || 0.05));
        // Si solo asoma la cabeza, el blanco es mucho más chico (pegan menos perdigones)
        const radio = AJUSTES_BOTS.radioBlanco * (soloCabeza ? 0.45 : 1);
        const fraccion = Math.min(1, Math.pow(radio / abertura, 2));
        let enCabeza = 0, enCuerpo = 0;
        // Abrimos bucle: cada perdigón pega o no según la fracción de la nube que cubre el blanco
        for (let i = 0; i < perdigones; i++) {
          if (Math.random() >= fraccion) continue;
          if (libres[0] && (soloCabeza || Math.random() < probCabeza)) enCabeza++;
          else enCuerpo++;
        } // Cerramos bucle de perdigones
        if (enCabeza + enCuerpo === 0) return;
        if (enCabeza) this.anotar(cerebro, "cabezas");
        this.sala.procesarImpactoPerdigones(socketFalso, p, {
          impactos: [{ targetId: enemigo.jugador.id, cuerpo: enCuerpo, cabeza: enCabeza, dx: (posEnemigo[0] - yo[0]) / largo, dy: 0, dz: -(posEnemigo[1] - yo[1]) / largo }]
        });
        return;
      } // Cerramos condicional de escopeta
      if (cabeza) this.anotar(cerebro, "cabezas");
      this.sala.procesarImpactoBala(socketFalso, p, {
        targetId: enemigo.jugador.id,
        isHeadshot: cabeza,
        dx: (posEnemigo[0] - yo[0]) / largo,
        dy: 0,
        dz: -(posEnemigo[1] - yo[1]) / largo
      });
    } // Cerramos condicional de bala que pega
  } // Cerramos método disparar

  // Abrimos método auxiliar: arma el Set de nodos usados por otros zombies solo cuando se pide una ruta (sin .slice())
  construirEvitar(cerebro) {
    if (!cerebro.perfil.rodea) return null;
    const evitar = new Set();
    for (const otro of this.bots.values()) {
      if (otro === cerebro || !otro.player.alive || !esRolZombie(otro.player.role)) continue;
      const cam = otro.camino;
      const lim = cam.length < 25 ? cam.length : 25;
      for (let i = 0; i < lim; i++) evitar.add(cam[i]);
    }
    return evitar.size ? evitar : null;
  } // Cerramos método construirEvitar

  // === Zombies y Nemesis ===
  pensarZombie(socketFalso, cerebro, ahora) {
    const nav = this.navegacion();
    const perfil = cerebro.perfil;
    cerebro.mirar = null;
    cerebro.mirarObjetivoId = null;
    cerebro.giro = 6;
    cerebro.directo = null;
    cerebro.quieto = false;
    cerebro.caminando = false;
    cerebro.bunker = -1;
    cerebro.puesto = -1;
    const yo = cerebro.est.origen;
    const presaRaw = cerebro.objetivo;
    const presa = (presaRaw && presaRaw.jugador && presaRaw.jugador.alive && esRolHumano(presaRaw.jugador.role))
      ? { jugador: presaRaw.jugador, o: this.origenDe(presaRaw.jugador), d: presaRaw.d }
      : null;

    // Quedó encerrado adentro de un campo de fuerza y está saliendo: nada más hasta que esté afuera
    if (cerebro.salidaCampo && cerebro.salidaCampo.caminando && cerebro.camino.length) return;
    const esNemesis = cerebro.player.role === ROLES.NEMESIS;
    const tactico = !esNemesis && perfil.clase !== "novato"; // experimentados y expertos
    cerebro.empujandoAsedio = false;
    // Mantenimiento de la bazooka del Nemesis bot: siempre corre arriba aunque pierda presa, se congele o se cubra
    if (esNemesis) {
      const pNem = cerebro.player;
      const congeladoNem = this.sala.granadas.estaCongelado(pNem, ahora);
      if (cerebro.bazookaGuardarEn && ahora >= cerebro.bazookaGuardarEn) {
        cerebro.bazookaGuardarEn = 0;
        if (pNem.bazookaActiva) {
          pNem.bazookaActiva = false;
          this.sala.broadcast({ type: "nemesis_bazooka_mode", id: pNem.id, equipped: false }, socketFalso);
        }
      }
      if (cerebro.bazookaApuntandoHasta && (!presa || congeladoNem || cerebro.refugio)) {
        cerebro.bazookaApuntandoHasta = 0;
        if (pNem.bazookaActiva) {
          pNem.bazookaActiva = false;
          this.sala.broadcast({ type: "nemesis_bazooka_mode", id: pNem.id, equipped: false }, socketFalso);
        }
      }
    }
    // Muestra de avance cada 1,25 s (para saber si está trabado bajo fuego)
    if (!cerebro.muestraAvance || ahora - cerebro.muestraAvance.t >= AJUSTES_BOTS.desistirSeg) {
      cerebro.avanceReciente = cerebro.muestraAvance ? Math.hypot(yo[0] - cerebro.muestraAvance.o[0], yo[1] - cerebro.muestraAvance.o[1]) : Infinity;
      cerebro.muestraAvance = { o: yo.slice(), t: ahora };
    }
    // Refugio en curso (cubrirse herido, esperar la oleada, golpe y retirada del Nemesis)
    if (this.manejarRefugio(cerebro, presa, ahora)) return;
    // Asedio coordinado: reunión a cubierto y empuje en bloque
    if (!esNemesis && this.manejarEscuadron(cerebro, presa, ahora)) return;
    if (esNemesis) this.pensarNemesis(cerebro, presa, ahora);
    if (cerebro.refugio && this.manejarRefugio(cerebro, presa, ahora)) return;

    // Abrimos condicional: ve a un humano
    if (presa) {
      const difAltura = presa.o[2] - yo[2];
      const horizontal = Math.hypot(presa.o[0] - yo[0], presa.o[1] - yo[1]);
      cerebro.mirar = [presa.o[0], presa.o[1], presa.o[2] + (presa.jugador.crouch ? 1 : 2)];
      cerebro.mirarObjetivoId = presa.jugador.id;
      const presaEnBunker = (this.ubicacionHumanos.get(presa.jugador.id) ?? -1) >= 0;
      // C: herido y bajo fuego → se cubre 2-3 s fuera de la vista y vuelve (no durante el empuje de un asedio)
      if (tactico && !cerebro.empujandoAsedio && ahora >= (cerebro.proximaCubierta || 0)
        && cerebro.player.hp < AJUSTES_BOTS.heridoCubrirse * ((cerebro.player.stats && cerebro.player.stats.maxHp) || cerebro.player.hp)
        && this.golpesEn(cerebro, 1, ahora) > 0 && horizontal > AJUSTES_BOTS.alcanceGarra + 120
        && ((cerebro.player.stats && cerebro.player.stats.regenPerSec) > 0 || this.zombiesCerca(cerebro, yo, 400) === 0)) {
        cerebro.proximaCubierta = ahora + AJUSTES_BOTS.cubrirseEnfriamientoSeg;
        const n = this.buscarCobertura(cerebro);
        // La que regenera (Enfermera) aprovecha para curarse: se queda más tiempo a cubierto
        const regenera = (cerebro.player.stats && cerebro.player.stats.regenPerSec) > 0;
        const espera = entre(regenera ? AJUSTES_BOTS.cubrirseRegenSeg : AJUSTES_BOTS.cubrirseSeg);
        if (n >= 0) { this.irARefugio(cerebro, n, espera, "herido"); this.manejarRefugio(cerebro, presa, ahora); return; }
      }
      // B: en la boca de un bunker, bajo fuego y sin avanzar, mientras quedan humanos sueltos → rota a otra presa
      if (tactico && !cerebro.empujandoAsedio && presaEnBunker && this.humanosAfuera > 0 && horizontal < 450
        && this.golpesEn(cerebro, AJUSTES_BOTS.desistirSeg, ahora) >= AJUSTES_BOTS.desistirGolpes
        && cerebro.avanceReciente < AJUSTES_BOTS.desistirAvance) {
        const b = this.ubicacionHumanos.get(presa.jugador.id);
        // Todos los de ese bunker quedan descartados un rato; va a buscar a los sueltos
        for (const [id, bj] of this.ubicacionHumanos) if (bj === b) cerebro.prohibidos.set(id, ahora + 10);
        cerebro.prefiereSueltosHasta = ahora + 12;
        cerebro.rastroId = null;
        cerebro.objetivo = null;
        this.anotar(cerebro, "desistioYRoto");
        const n = this.buscarCobertura(cerebro);
        if (n >= 0) { this.irARefugio(cerebro, n, 0.6, "rotar"); this.manejarRefugio(cerebro, null, ahora); }
        else { cerebro.camino = []; cerebro.repensarEn = 0; }
        return;
      }
      if (horizontal < 260 && Math.abs(difAltura) < 16 && !cerebro.tramoFisico
        && ahora >= (cerebro.sinDirectoHasta || 0)
        && !(difAltura > -8 && tocaEscaleraBsp(nav.col, yo, cerebro.est.agachadoReal))
        && this.rectaSegura(cerebro, presa.o, ahora, presa.jugador.id)) cerebro.directo = presa.o;
      // El novato tira zarpazos al aire antes de estar en rango
      if (perfil.garraAire && !this.sala.granadas.estaCongelado(cerebro.player) && horizontal >= AJUSTES_BOTS.alcanceGarra && horizontal < AJUSTES_BOTS.alcanceGarra + perfil.garraAire && ahora >= cerebro.proximaGarra) {
        cerebro.proximaGarra = ahora + AJUSTES_BOTS.pausaGarraSeg * azar(0.85, 1.35);
        this.sala.broadcast({ type: "zombie_swing", id: cerebro.player.id, enAire: true }, socketFalso);
        cerebro.player.ultimoAtaqueEn = ahora;
        this.anotar(cerebro, "garrazosAlAire");
      }
      // Zombie con experiencia: no entra solo a un pasillo lleno de balas; espera 1-2 s a que lleguen otros para empujar juntos
      // B3: espera a los compañeros en un punto a cubierto cercano (sin cobertura, no frena: quedarse quieto a la
      // vista solo regala balas). Fuera de los asedios, que tienen su propia reunión
      if (perfil.oleada && !esNemesis && !cerebro.escuadron && ahora >= (cerebro.oleadaEn || 0) && horizontal > 200 && horizontal < 650) {
        cerebro.oleadaEn = ahora + AJUSTES_BOTS.oleadaCadaSeg;
        // Abrimos condicional: llega solo, pero vienen otros atrás
        if (this.zombiesCerca(cerebro, presa.o, 450) === 0 && this.zombiesCerca(cerebro, yo, 900) > 0) {
          // Cobertura acá nomás y que no lo aleje de la presa: esperar no puede ser salir corriendo para atrás
          const n = this.buscarCobertura(cerebro, 170, (k) => {
            const q = nav.punto(k);
            return Math.hypot(q[0] - presa.o[0], q[1] - presa.o[1]) < horizontal + 40 && Math.abs(q[2] - this.pies(cerebro)) < 40;
          });
          if (n >= 0) { this.irARefugio(cerebro, n, azar(1, 2), "oleada"); this.anotar(cerebro, "esperasDeOleada"); this.manejarRefugio(cerebro, presa, ahora); return; }
        } // Cerramos condicional de llegada en solitario
      }
      // Zarpazo (B2): de frente (cono de 60°) y con línea libre. Solo calculamos trigonometría si está en rango y listo
      const p = cerebro.player;
      // Bazooka del Nemesis bot: si tiene línea libre a un humano a media/larga distancia y pasó la recarga de 30s, dispara cohete!
      if (esNemesis && !this.sala.granadas.estaCongelado(p, ahora)) {
        const ojosNem = [yo[0], yo[1], yo[2] + (cerebro.est.agachadoReal ? OJOS_AGACHADO : OJOS_PARADO)];
        // Apunta al pecho/pies (crouch -4, parado +6) para que el cohete no pase por arriba de humanos agachados
        const blancoNem = [presa.o[0], presa.o[1], presa.o[2] + (presa.jugador.crouch ? -4 : 6)];
        const distMinCohete = 110;
        if (cerebro.bazookaApuntandoHasta) {
          if (horizontal < distMinCohete) {
            // Si el humano se metió encima mientras apuntaba, guarda la bazooka de inmediato para pegar garra
            cerebro.bazookaApuntandoHasta = 0;
            if (p.bazookaActiva) {
              p.bazookaActiva = false;
              this.sala.broadcast({ type: "nemesis_bazooka_mode", id: p.id, equipped: false }, socketFalso);
            }
          } else if (ahora >= cerebro.bazookaApuntandoHasta) {
            cerebro.bazookaApuntandoHasta = 0;
            let disparoCohete = false;
            if (nav.seVen(ojosNem, blancoNem) && horizontal >= distMinCohete) {
              // Sutil dispersión humana en el cohete del Nemesis (no es un aimbot láser perfecto)
              const disp = Math.min(48, horizontal * 0.045);
              const dx = blancoNem[0] + azar(-disp, disp) - ojosNem[0];
              const dy = blancoNem[1] + azar(-disp, disp) - ojosNem[1];
              const dz = blancoNem[2] + azar(-disp * 0.45, disp * 0.45) - ojosNem[2];
              const l = Math.hypot(dx, dy, dz) || 1;
              const origM = nav.aMundo(ojosNem);
              const dirM = { x: dx / l, y: dz / l, z: -dy / l };
              this.sala.granadas.dispararCoheteNemesis(p, origM, dirM);
              disparoCohete = true;
            }
            cerebro.bazookaGuardarEn = ahora + (disparoCohete ? 0.90 : 0.25);
          }
        } else if ((!p.bazookaListoEn || ahora >= p.bazookaListoEn) && horizontal >= 180 && horizontal <= 1500 && nav.seVen(ojosNem, blancoNem)) {
          p.bazookaActiva = true;
          this.sala.broadcast({ type: "nemesis_bazooka_mode", id: p.id, equipped: true }, socketFalso);
          cerebro.bazookaApuntandoHasta = ahora + 1.15; // Aviso visual claro con la bazooka levantada antes de disparar
        }
      }
      // La presa está adentro de un campo de fuerza: le pega a la cúpula, busca a otro o espera a cubierto
      const campo = this.sala.granadas.camposFuerza.size ? this.sala.granadas.campoQueProtege(presa.jugador, p) : null;
      if (campo && this.asediarCampo(socketFalso, cerebro, presa, campo, ahora)) return;
      const ojosGarra = [yo[0], yo[1], yo[2] + (cerebro.est.agachadoReal ? OJOS_AGACHADO : OJOS_PARADO)];
      const enDistGarra = horizontal < AJUSTES_BOTS.alcanceGarra && Math.abs(difAltura) < 56;
      const lineaGarra = enDistGarra && (
        nav.seVen(ojosGarra, [presa.o[0], presa.o[1], presa.o[2] + 8])
        || nav.seVen(ojosGarra, [presa.o[0], presa.o[1], presa.o[2] + (presa.jugador.crouch ? AJUSTES_BOTS.rayosAgachado[0] : AJUSTES_BOTS.rayosParado[0])])
      );
      if (!cerebro.bazookaApuntandoHasta && lineaGarra && ahora >= cerebro.proximaGarra
        && !this.sala.granadas.estaCongelado(p, ahora)
        && (((presa.o[0] - yo[0]) * (-Math.sin(p.yaw)) + (presa.o[1] - yo[1]) * Math.cos(p.yaw)) / (horizontal || 1) >= COS_MITAD_GARRA)) {
        cerebro.proximaGarra = ahora + (p.role === ROLES.NEMESIS ? AJUSTES_BOTS.pausaGarraNemesisSeg : AJUSTES_BOTS.pausaGarraSeg) * azar(0.85, 1.35) * (1 + 0.35 * this.equilibrio);
        let pega = true;
        // Abrimos condicional: en el borde del alcance, un humano que se corre de costado puede esquivarlo
        if (horizontal >= AJUSTES_BOTS.garraSegura) {
          const v = this.velocidadDe(presa.jugador, presa.o, ahora);
          const lateral = Math.abs((v[0] * (presa.o[1] - yo[1]) - v[1] * (presa.o[0] - yo[0])) / (horizontal || 1));
          pega = Math.random() < AJUSTES_BOTS.aciertoGarra * (1 - 0.3 * this.equilibrio) * Math.max(0.3, 1 - lateral / 400);
        } // Cerramos condicional de borde
        const impactoReal = pega ? Boolean(this.sala.procesarGarra(socketFalso, p, { targetId: presa.jugador.id })) : false;
        this.sala.broadcast({ type: "zombie_swing", id: p.id, enAire: !impactoReal }, socketFalso);
        p.ultimoAtaqueEn = ahora;
        if (impactoReal && cerebro.nem) cerebro.nem.golpes++;
      }
      // Entrando al bunker: los "saltarines" van saltando para que no les peguen siempre en la cabeza.
      // El Nemesis NO va saltando: con su gravedad baja cada salto lo deja mucho tiempo en el aire sin poder
      // doblar ni seguir el camino, y así no llegaba a los humanos. Salta solo cuando hace falta: en los saltos
      // de la red de caminos (escalones, cajas, huecos) y para destrabarse
      const saltarin = esNemesis ? 0 : perfil.saltarin;
      cerebro.brincar = saltarin > 0 && horizontal < AJUSTES_BOTS.distanciaSaltos && horizontal > AJUSTES_BOTS.alcanceGarra + 20
        && this.golpesEn(cerebro, AJUSTES_BOTS.saltoSinBalasSeg, ahora) === 0;
      // Fila: si el de adelante es otro zombie y no avanza, cada uno reacciona distinto
      if (this.manejarFila(cerebro, ahora)) return;
      // Sin avanzar hace rato fuera de rango REAL de garra (alineado con lineaGarra): elimina zona muerta de 64..72u
      const enRangoGarra = lineaGarra;
      if (!enRangoGarra && !cerebro.tramoFisico && !this.sala.granadas.estaCongelado(p)) {
        const movido = Math.hypot(yo[0] - (cerebro.posFrenado || yo)[0], yo[1] - (cerebro.posFrenado || yo)[1], yo[2] - (cerebro.posFrenado || yo)[2]);
        if (!cerebro.posFrenado || movido > 24) { cerebro.posFrenado = yo.slice(); cerebro.frenadoDesde = ahora; }
        else if (ahora - cerebro.frenadoDesde > 2.8 && !(cerebro.filaSeg > 0)) {
          this.alTrabarse(cerebro, this.nodoActual(cerebro));
          if (cerebro.destinoActual >= 0) (cerebro.trabas ||= new Map()).set(cerebro.destinoActual, ahora + 5);
          // Si hay otros humanos vivos, incluso un novato evita quedarse mirando para siempre a alguien al que no llega
          let otrosVivos = 0;
          for (const j of this.sala.players.values()) if (j.alive && esRolHumano(j.role) && j.id !== presa.jugador.id) otrosVivos++;
          if (otrosVivos > 0) {
            cerebro.prohibidos.set(presa.jugador.id, ahora + (perfil.cambiaObjetivo ? 10 : 6));
            cerebro.rastroId = null;
            cerebro.objetivo = null;
            this.anotar(cerebro, "cambiosDeObjetivo");
          } else if (cerebro.trabas) {
            // Es el último humano (o único objetivo): limpiamos trabas viejas para que insistan subiendo sin rendirse
            cerebro.trabas.clear();
          }
          cerebro.frenadoDesde = ahora;
        }
      } else cerebro.posFrenado = null;
      if (!cerebro.directo && !cerebro.tramoFisico && (ahora >= cerebro.repensarEn || (cerebro.camino.length === 0 && !this.tieneRutaPendiente(cerebro)))
        && (esNemesis || this.valeRepensar(cerebro, presa.o, ahora))) {
        // De lejos no van todos al mismo punto en el piso (en alturas/pasarelas angostas evitamos dispersar al vacío)
        const enAltura = (presa.o[2] - (presa.jugador.crouch ? 18 : 36)) > nav.pisoPrincipal + 24;
        const dispersion = horizontal > 450 && !esNemesis && !enAltura ? 140 : 0;
        // (cada uno siempre hacia el mismo costado: con un punto al azar distinto en cada cálculo dudaba entre dos caminos)
        let hacia = [presa.o[0] + Math.cos(perfil.faseZigzag) * dispersion, presa.o[1] + Math.sin(perfil.faseZigzag) * dispersion, presa.o[2]];
        // D: el Nemesis no va derecho a un humano suelto: se corre hacia la entrada de bunker más cercana a él
        // (le corta la ruta de escape)
        if (esNemesis && !presaEnBunker && horizontal > 350) {
          const entrada = this.entradaMasCercana(presa.o);
          if (entrada) {
            const dx = entrada[0] - presa.o[0], dy = entrada[1] - presa.o[1], d = Math.hypot(dx, dy) || 1;
            const corte = Math.min(d, AJUSTES_BOTS.nemesisCorteEscape);
            hacia = [presa.o[0] + dx / d * corte, presa.o[1] + dy / d * corte, presa.o[2]];
            this.anotar(cerebro, "corteDeEscape");
          }
        }
        // El que llega por el mismo lado que un compañero más adelantado se abre y le corta la salida
        const cerco = !esNemesis && perfil.rodea && !presaEnBunker ? this.puntoDeCerco(cerebro, presa, horizontal) : null;
        if (cerco) { hacia = cerco; this.anotar(cerebro, "rodeos"); }
        const hasta = this.nodoHacia(cerebro, hacia, presa.jugador.crouch);
        cerebro.destinoActual = hasta;
        cerebro.persigueA = presa.jugador.id;
        // De lejos, si ya van 3 o más zombies tras este humano, comparten un solo cálculo (las búsquedas largas son
        // las caras). De cerca cada uno usa su propia ruta, que es lo que los hace abrirse y no pisarse en la entrada
        if (dispersion > 0 && !esNemesis && this.perseguidoresDe(presa.jugador.id) >= AJUSTES_BOTS.zombiesParaCampoCompartido) {
          this.irA(cerebro, this.nodoHacia(cerebro, presa.o, presa.jugador.crouch), null, presa.jugador.id, presa.o.slice());
        } else {
          this.irA(cerebro, hasta, this.construirEvitar(cerebro));
        }
        cerebro.repensarEn = ahora + azar(0.6, 1.2);
      }
      return;
    } // Cerramos condicional de presa visible
    cerebro.brincar = false;
    cerebro.persigueA = null;
    if (this.manejarFila(cerebro, ahora)) return;

    // Abrimos condicional: no ve a nadie → va a donde vio/oyó por última vez (respetando prohibidos), o sigue el "olfato"
    const recuerdo = this.recuerdoDeCaza(cerebro, ahora);
    let pista = recuerdo ? recuerdo.o : cerebro.pista;
    // Abrimos condicional: ni idea de dónde hay gente → sigue a la manada (el novato no: da vueltas)
    if (!pista && !esNemesis && perfil.rodea && ahora >= (cerebro.manadaEn || 0)) {
      cerebro.manadaEn = ahora + azar(0.8, 1.6);
      const ajena = this.pistaDeManada(cerebro);
      if (ajena) {
        const nodo = nav.nodoCercano(ajena.o[0], ajena.o[1], ajena.o[2] - (ajena.jugador.crouch ? 18 : 36));
        cerebro.pistaNodo = nodo;
        pista = cerebro.pista = nav.centroNodo(nodo);
        cerebro.repensarEn = 0;
        this.anotar(cerebro, "siguioALaManada");
      }
    } // Cerramos condicional de manada
    if (!recuerdo && ahora >= cerebro.olfatoEn) {
      cerebro.olfatoEn = ahora + entre(AJUSTES_BOTS.olfatoSeg);
      let humanos = [...this.sala.players.values()].filter((j) => j.alive && esRolHumano(j.role) && !((cerebro.prohibidos.get(j.id) || 0) > ahora));
      if (!humanos.length) humanos = [...this.sala.players.values()].filter((j) => j.alive && esRolHumano(j.role));
      // Después de rotar (B) o en el barrido del Nemesis (D): primero los que están fuera de los bunkers
      if (ahora < (cerebro.prefiereSueltosHasta || 0) || (esNemesis && this.humanosAfuera > 0)) {
        const sueltos = humanos.filter((j) => (this.ubicacionHumanos.get(j.id) ?? -1) < 0);
        if (sueltos.length) { humanos = sueltos; if (cerebro.rastroId && !sueltos.some((j) => j.id === cerebro.rastroId)) cerebro.rastroId = null; }
      }
      if (humanos.length) {
        // Sigue el rastro del mismo humano y cada vez lo "huele" con más precisión
        let elegido = humanos.find((j) => j.id === cerebro.rastroId);
        if (!elegido) {
          // Elige la presa del rastro: la zona con menos humanos en el mismo piso (3D); algo de azar
          const yoAhora = cerebro.est.origen;
          const posiciones = humanos.map((j) => ({ j, o: this.origenDe(j) }));
          const castigo = AJUSTES_BOTS.castigoGrupo * (perfil.clase === "novato" ? 0.4 : 1) * 1.5;
          const puntaje = (h) => Math.hypot(h.o[0] - yoAhora[0], h.o[1] - yoAhora[1])
            + castigo * posiciones.filter((x) => x !== h && Math.abs(x.o[2] - h.o[2]) < 110 && Math.hypot(x.o[0] - h.o[0], x.o[1] - h.o[1]) < 350).length
            + azar(0, 250);
          elegido = posiciones.sort((a, b) => puntaje(a) - puntaje(b))[0].j;
          cerebro.rastroId = elegido.id; cerebro.errorRastro = AJUSTES_BOTS.errorOlfato;
        }
        cerebro.errorRastro = Math.max(40, (cerebro.errorRastro || AJUSTES_BOTS.errorOlfato) * 0.6);
        cerebro.olfatoEn = ahora + entre(AJUSTES_BOTS.olfatoSeg) * 0.6 * (1 + 0.6 * Math.max(0, this.equilibrio));
        const h = this.origenDe(elegido);
        const e = cerebro.errorRastro;
        // Encajamos la pista en un nodo navegable real (respetando altura si está agachado): evita pausas mirando una pared
        const nodoOlf = nav.nodoCercano(h[0] + azar(-e, e), h[1] + azar(-e, e), h[2] - (elegido.crouch ? 18 : 36));
        cerebro.pistaNodo = nodoOlf;
        cerebro.pista = nav.centroNodo(nodoOlf);
        pista = cerebro.pista;
        cerebro.repensarEn = 0;
      }
    }
    const nodoPista = pista
      ? (recuerdo ? nav.nodoCercano(pista[0], pista[1], pista[2] - 24) : (cerebro.pistaNodo >= 0 ? cerebro.pistaNodo : nav.nodoCercano(pista[0], pista[1], pista[2] - 24)))
      : -1;
    const puntoPista = nodoPista >= 0 ? nav.punto(nodoPista) : null;
    // Abrimos condicional: llegó al nodo de la pista (o a <70u en 3D) y no hay nadie → la descarta enseguida sin quedar congelado
    if (pista && ((nodoPista >= 0 && this.nodoActual(cerebro) === nodoPista)
      || (puntoPista && Math.hypot(puntoPista[0] - yo[0], puntoPista[1] - yo[1]) < 70 && Math.abs(puntoPista[2] - this.pies(cerebro)) < 70)
      || (Math.hypot(pista[0] - yo[0], pista[1] - yo[1]) < 70 && Math.abs(pista[2] - yo[2]) < 70))) {
      if (recuerdo) cerebro.memoria.delete(recuerdo.id);
      cerebro.pista = null;
      cerebro.pistaNodo = -1;
      pista = null;
    }
    if (!cerebro.tramoFisico && (ahora >= cerebro.repensarEn || (cerebro.camino.length === 0 && !this.tieneRutaPendiente(cerebro)))) {
      if (pista && nodoPista >= 0) { if (this.valeRepensar(cerebro, pista, ahora)) this.irA(cerebro, nodoPista, this.construirEvitar(cerebro)); }
      else if (cerebro.camino.length === 0) this.irA(cerebro, Math.floor(Math.random() * nav.cantidad), this.construirEvitar(cerebro));
      cerebro.repensarEn = ahora + azar(0.8, 1.6);
    }
  } // Cerramos método pensarZombie

  // Abrimos método: en qué bunker está un jugador (-1 = afuera)
  bunkerDeJugador(j) {
    const nav = this.navegacion();
    const o = this.origenDe(j);
    return nav.bunkerDe(nav.nodoCercano(o[0], o[1], o[2] - (j.crouch ? 18 : 36)));
  } // Cerramos método bunkerDeJugador

  // Abrimos método: marca un bunker como caído cuando infectan a un humano (persona o bot) físicamente adentro
  registrarBunkerCaido(jugador) {
    if (!jugador) return;
    const b = this.bunkerDeJugador(jugador);
    if (b >= 0) this.bunkerCaido.set(b, Date.now() / 1000);
  } // Cerramos método registrarBunkerCaido

  // Abrimos método: impactos recibidos en los últimos "seg" segundos
  golpesEn(cerebro, seg, ahora) {
    let n = 0;
    for (const t of cerebro.golpesRecibidos || []) if (ahora - t <= seg) n++;
    return n;
  } // Cerramos método golpesEn

  // Abrimos método: busca un punto cercano que NINGUNO de los humanos conocidos pueda ver (cobertura).
  // "lejosDe": opcional, no acepta puntos más cerca que esto de ese lugar; devuelve -1 si no hay
  buscarCobertura(cerebro, radio = AJUSTES_BOTS.cubiertaRadio, filtro = null) {
    const nav = this.navegacion();
    const yo = cerebro.est.origen;
    const ahora = Date.now() / 1000;
    // Ojos de los humanos que conoce (vistos u oídos en los últimos 3 s)
    const ojos = [];
    for (const m of cerebro.memoria.values()) if (ahora - m.t < 3) ojos.push([m.o[0], m.o[1], m.o[2] + OJOS_PARADO]);
    if (cerebro.objetivo) ojos.push([cerebro.objetivo.o[0], cerebro.objetivo.o[1], cerebro.objetivo.o[2] + OJOS_PARADO]);
    const est = (this.estadisticas.cobertura ||= { pedidos: 0, encontradas: 0, sinHumanos: 0 });
    est.pedidos++;
    if (!ojos.length) { est.sinHumanos++; return -1; }
    // Los puntos vienen ordenados de cerca a lejos y la red tiene uno cada 16 u: revisamos ~40 repartidos por todo
    // el radio (si no, solo se revisarían los de alrededor, que siempre están a la vista)
    const cercanos = nav.nodosCerca(yo[0], yo[1], this.pies(cerebro), radio, 90).filter((n) => {
      const q = nav.punto(n);
      return Math.hypot(q[0] - yo[0], q[1] - yo[1]) >= 48;
    });
    const paso = Math.max(1, Math.floor(cercanos.length / 40));
    // Abrimos bucle: del más cercano al más lejano (salteando de a "paso"), el primero que nadie ve
    for (let i = 0; i < cercanos.length; i += paso) {
      const n = cercanos[i];
      if (nav.bunkerDe(n) >= 0) continue;          // un zombie no se esconde adentro de un bunker
      if (filtro && !filtro(n)) continue;
      const c = nav.centroNodo(n);
      const cuerpo = [c[0], c[1], c[2] + 8];
      if (ojos.every((e) => !nav.seVen(e, cuerpo))) { est.encontradas++; return n; }
    } // Cerramos bucle de búsqueda
    return -1;
  } // Cerramos método buscarCobertura

  // Abrimos método: manda al bot a un refugio por un rato (motivo: "herido", "oleada", "rotar", "nemesis")
  irARefugio(cerebro, nodo, segundos, motivo) {
    const nav = this.navegacion();
    const yo = cerebro.est.origen;
    const q = nav.punto(nodo);
    // Le damos además el tiempo de llegar
    const viaje = Math.hypot(q[0] - yo[0], q[1] - yo[1]) / 250;
    cerebro.refugio = { nodo, hasta: Date.now() / 1000 + segundos + viaje, motivo, pedido: false };
    this.anotar(cerebro, "refugio_" + motivo);
  } // Cerramos método irARefugio

  // Abrimos método: mientras tiene un refugio, va hacia ahí y espera (devuelve true si ocupó el turno)
  manejarRefugio(cerebro, presa, ahora) {
    const r = cerebro.refugio;
    if (!r) return false;
    const yo = cerebro.est.origen;
    // Abrimos condicional: se terminó el tiempo
    if (ahora >= r.hasta) { cerebro.refugio = null; cerebro.repensarEn = 0; return false; }
    // Si un humano se le pone encima (3D), pelea
    if (presa && Math.hypot(presa.o[0] - yo[0], presa.o[1] - yo[1], presa.o[2] - yo[2]) < AJUSTES_BOTS.alcanceGarra) { cerebro.refugio = null; return false; }
    // La espera de oleada termina apenas llega un compañero
    if (r.motivo === "oleada" && presa && this.zombiesCerca(cerebro, presa.o, 450) > 0) { cerebro.refugio = null; return false; }
    const nav = this.navegacion();
    const q = nav.punto(r.nodo);
    // Abrimos condicional: todavía no llegó (chequeo 3D) → camino hasta el refugio (sin spamear A* mientras ya está en cola)
    if (Math.hypot(q[0] - yo[0], q[1] - yo[1]) > 40 || Math.abs(q[2] - this.pies(cerebro)) > 48) {
      if (!r.pedido || (cerebro.camino.length === 0 && !this.tieneRutaPendiente(cerebro) && ahora >= cerebro.repensarEn)) {
        this.irA(cerebro, r.nodo);
        r.pedido = true;
        cerebro.repensarEn = ahora + 1.0;
      }
      cerebro.brincar = false;
    } else {
      cerebro.quieto = true;
      cerebro.brincar = false;
      cerebro.camino = [];
    } // Cerramos condicional de llegada
    if (presa) cerebro.mirar = [presa.o[0], presa.o[1], presa.o[2] + 10];
    return true;
  } // Cerramos método manejarRefugio

  // Abrimos método: cuántos otros zombies vivos hay a menos de "radio" de un punto (en 3D, mismo piso)
  zombiesCerca(cerebro, o, radio) {
    let n = 0;
    for (const otro of this.sala.players.values()) {
      if (otro === cerebro.player || !otro.alive || !esRolZombie(otro.role)) continue;
      const q = this.origenDe(otro);
      if (Math.abs(q[2] - o[2]) > 110) continue;
      if (Math.hypot(q[0] - o[0], q[1] - o[1]) < radio) n++;
    }
    return n;
  } // Cerramos método zombiesCerca

  // === E: asedio coordinado ===
  // Abrimos método: cada segundo mira dónde están los humanos y, si están todos en bunkers, arma escuadrones
  actualizarAsedio(ahora) {
    const nav = this.navegacion();
    const A = AJUSTES_BOTS;
    this.ubicacionHumanos.clear();
    const defensores = new Map(); // bunker → cantidad de humanos adentro
    let afuera = 0, vivos = 0;
    // Abrimos bucle: ubicación de cada humano vivo
    for (const j of this.sala.players.values()) {
      if (!j.alive || !esRolHumano(j.role)) continue;
      vivos++;
      const b = this.bunkerDeJugador(j);
      this.ubicacionHumanos.set(j.id, b);
      if (b < 0) afuera++;
      else defensores.set(b, (defensores.get(b) || 0) + 1);
    } // Cerramos bucle de ubicación
    this.humanosAfuera = afuera;
    // Tolerancia: un asedio ya armado no se cancela porque un solo humano asome un momento (kiting en la puerta);
    // recién si hay más de uno afuera, o uno solo durante más de 4 s
    if (afuera === 0) this.afueraDesde = 0;
    else if (!this.afueraDesde) this.afueraDesde = ahora;
    const tolerado = (this.escuadrones.size > 0 && afuera === 1 && ahora - this.afueraDesde < 4)
      || afuera <= vivos * A.asedioAfuera[this.escuadrones.size > 0 ? 1 : 0];
    // Sin asedio en ronda Nemesis, si queda mucha gente afuera (fuera de la tolerancia), si no hay humanos o no queda ningún bunker defendido
    if (this.rondaDeNemesis() || (afuera > 0 && !tolerado) || vivos === 0 || defensores.size === 0) {
      for (const c of this.bots.values()) c.escuadron = null;
      this.escuadrones.clear();
      return;
    }
    // Bunkers que cayeron (sin defensores): el escuadrón se disuelve y sus zombies se reasignan
    for (const [b] of this.escuadrones) if (!defensores.has(b)) this.escuadrones.delete(b);
    for (const c of this.bots.values()) {
      if (c.escuadron && !this.escuadrones.has(c.escuadron.bunker)) c.escuadron = null;
    }
    // Zombies disponibles: bots vivos, no Nemesis, no AFK
    let zombies = [...this.bots.values()].filter((c) => c.player.alive && esRolZombie(c.player.role)
      && c.player.role !== ROLES.NEMESIS && !(ahora < (c.afkHasta || 0)));
    // Abrimos condicional: quedan sueltos → los zombies más cerca de ellos los cazan de a dos; el resto va a los bunkers
    if (afuera > 0 && zombies.length > 2) {
      const sueltos = [];
      for (const j of this.sala.players.values()) if (j.alive && esRolHumano(j.role) && this.ubicacionHumanos.get(j.id) === -1) sueltos.push(this.origenDe(j));
      const lejosDe = (c) => Math.min(...sueltos.map((o) => Math.hypot(o[0] - c.est.origen[0], o[1] - c.est.origen[1])));
      const cazan = Math.min(afuera * 2, Math.floor(zombies.length * A.asedioCazadores));
      const orden = zombies.map((c) => ({ c, d: lejosDe(c) + (c.escuadron ? 400 : 0) })).sort((x, y) => x.d - y.d).slice(0, cazan);
      for (const { c } of orden) c.escuadron = null;
      const libres = new Set(orden.map((x) => x.c));
      zombies = zombies.filter((c) => !libres.has(c));
    } // Cerramos condicional de sueltos
    const Z = zombies.length;
    if (!Z) return;
    // Cuántos le tocan a cada bunker: siempre en ventaja (defensores + 2, y nunca menos del mínimo). Se empieza por los que ya tienen
    // escuadrón y por los menos defendidos; si no alcanzan para todos, se atacan menos bunkers pero de verdad
    const ocupados = [...defensores.entries()].sort((a, b) => (this.escuadrones.has(b[0]) - this.escuadrones.has(a[0])) || a[1] - b[1]);
    const cupo = new Map();
    let quedan = Z;
    // Abrimos bucle de reparto
    for (const [b, d] of ocupados) {
      const k = Math.max(A.asedioMinimoPorBunker, d + A.asedioVentaja);
      if (cupo.size && quedan < k) break;
      const van = Math.min(quedan, k);
      cupo.set(b, van); quedan -= van;
    } // Cerramos bucle de reparto
    // Los que sobran refuerzan de a uno a los que ya se están atacando
    for (const elegidos = [...cupo.keys()]; quedan > 0;) for (const b of elegidos) { if (quedan <= 0) break; cupo.set(b, cupo.get(b) + 1); quedan--; }
    // Un bunker que se quedó sin cupo deja de atacarse
    for (const [b, e] of this.escuadrones) if (!cupo.has(b)) { for (const c of e.miembros) if (c.escuadron === e) c.escuadron = null; this.escuadrones.delete(b); }
    // Abrimos bucle: creamos los escuadrones nuevos con sus puntos de reunión
    for (const [b, k] of cupo) {
      if (k <= 0 || this.escuadrones.has(b)) continue;
      this.escuadrones.set(b, this.crearEscuadron(b, ahora));
    } // Cerramos bucle de escuadrones nuevos
    // Tope por entrada: 20 zombies contra un bunker de una sola entrada se traban todos en la puerta
    for (const [b, e] of this.escuadrones) cupo.set(b, Math.min(cupo.get(b) || 0, A.asedioMaxPorEntrada * (e.flanco ? 2 : 1)));
    // Miembros actuales que siguen siendo válidos
    for (const e of this.escuadrones.values()) e.miembros = e.miembros.filter((c) => zombies.includes(c) && c.escuadron === e);
    // Abrimos bucle: los zombies sin escuadrón van al que más le falta (el más cercano entre los que faltan)
    for (const c of zombies) {
      if (c.escuadron && this.escuadrones.get(c.escuadron.bunker) === c.escuadron) continue;
      c.escuadron = null;
      let mejor = null, mejorD = Infinity;
      for (const [b, e] of this.escuadrones) {
        if (e.miembros.length >= (cupo.get(b) || 0)) continue;
        const q = nav.punto(nav.bunkers[b].ancla), o = c.est.origen;
        const d = Math.hypot(q[0] - o[0], q[1] - o[1], q[2] - this.pies(c));
        if (d < mejorD) { mejorD = d; mejor = e; }
      }
      // Abrimos condicional: entra al escuadrón (uno de cada tres flanquea si hay entrada secundaria)
      if (mejor) {
        mejor.miembros.push(c);
        c.escuadron = mejor;
        c.flanco = Boolean(mejor.flanco) && mejor.miembros.length % 3 === 0;
        c.refugio = null;
        c.camino = []; c.repensarEn = 0;
      } // Cerramos condicional de ingreso
    } // Cerramos bucle de asignación
    // Abrimos bucle: fase de cada escuadrón (reunión → empuje)
    for (const e of this.escuadrones.values()) {
      // Abrimos condicional: el empuje se deshizo (murieron varios y vuelven de a uno desde lejos) → se juntan de nuevo y entran en oleada
      if (e.fase === "empuje" && !e.principal.sinCobertura && ahora - (e.empujeDesde || e.desde) > A.asedioReagrupar[0] && e.miembros.length >= 3) {
        const q = nav.punto(e.principal.afuera);
        const cerca = e.miembros.filter((c) => Math.hypot(q[0] - c.est.origen[0], q[1] - c.est.origen[1]) < A.asedioReagrupar[1]).length;
        if (cerca < 2) { e.fase = "reunion"; e.desde = ahora; e.empujarEn = 0; for (const c of e.miembros) { c.camino = []; c.repensarEn = 0; } this.evento("asedio_reagrupa"); }
      } // Cerramos condicional de reagrupe
      if (e.fase !== "reunion") continue;
      const listos = e.miembros.filter((c) => {
        const q = nav.punto(c.flanco && e.flanco ? e.flanco.reunion : e.principal.reunion), o = c.est.origen;
        return Math.hypot(q[0] - o[0], q[1] - o[1]) < 140 && Math.abs(q[2] - this.pies(c)) < 70;
      }).length;
      const necesarios = Math.min(e.miembros.length, e.miembros.length >= 7 ? 4 : e.miembros.length >= 4 ? 3 : 2);
      // Abrimos condicional: se juntaron los necesarios → esperan un momento y empujan
      if (listos >= necesarios && e.miembros.length) {
        if (!e.empujarEn) e.empujarEn = ahora + entre(A.asedioEsperaSeg);
      } // Cerramos condicional de quórum
      if ((e.empujarEn && ahora >= e.empujarEn) || ahora - e.desde > A.asedioMaxReunionSeg) {
        e.fase = "empuje";
        e.empujeDesde = ahora;
        this.evento("asedio_empuje");
        for (const c of e.miembros) { c.camino = []; c.repensarEn = 0; }
      }
    } // Cerramos bucle de fases
  } // Cerramos método actualizarAsedio

  // Abrimos método: escuadrón para un bunker: entrada principal (la más cercana al centro de los zombies),
  // entrada de flanco si hay otra lejos, y un punto de reunión a cubierto frente a cada una
  crearEscuadron(b, ahora) {
    const nav = this.navegacion();
    const bunker = nav.bunkers[b];
    const entradas = bunker.listaEntradas || [];
    const ancla = nav.centroNodo(bunker.ancla);
    const ojosBunker = [ancla[0], ancla[1], ancla[2] + OJOS_PARADO];
    // Abrimos función: punto de reunión de una entrada (150-450 u, sin que lo vean desde el bunker)
    const reunionDe = (entrada) => {
      const q = nav.punto(entrada.afuera);
      const adentro = nav.centroNodo(entrada.adentro);
      const ojosEntrada = [adentro[0], adentro[1], adentro[2] + OJOS_PARADO];
      // Puntos entre 150 y 450 u de la entrada, ~60 repartidos de cerca a lejos
      const cerca = nav.nodosCerca(q[0], q[1], q[2], 450, 120).filter((n) => {
        const r = nav.punto(n);
        return Math.hypot(r[0] - q[0], r[1] - q[1]) >= 150 && nav.bunkerDe(n) < 0;
      });
      const paso = Math.max(1, Math.floor(cerca.length / 60));
      // Abrimos bucle de candidatos a punto de reunión
      for (let i = 0; i < cerca.length; i += paso) {
        const n = cerca[i];
        const c = nav.centroNodo(n);
        const cuerpo = [c[0], c[1], c[2] + 8];
        if (!nav.seVen(ojosBunker, cuerpo) && !nav.seVen(ojosEntrada, cuerpo)) return n;
      }
      return entrada.afuera; // sin cobertura: se reúnen en la puerta
    }; // Cerramos función reunionDe
    // Abrimos condicional: bunker sin entradas calculadas (no debería pasar)
    if (!entradas.length) {
      return { bunker: b, fase: "empuje", desde: ahora, miembros: [], principal: { adentro: bunker.ancla, afuera: bunker.ancla, reunion: bunker.ancla }, flanco: null };
    } // Cerramos condicional sin entradas
    // Principal: la entrada con el punto de afuera más cercano a los spawns de zombies no se sabe; usamos la que más
    // tramos de entrada tiene cerca (la "puerta" del bunker): la primera de la lista ordenada por cercanía al ancla
    const ordenadas = entradas.slice().sort((x, y) => {
      const a = x.centro, c = y.centro;
      return Math.hypot(a[0] - ancla[0], a[1] - ancla[1]) - Math.hypot(c[0] - ancla[0], c[1] - ancla[1]);
    });
    const principal = { ...ordenadas[0] };
    principal.reunion = reunionDe(principal);
    principal.sinCobertura = principal.reunion === principal.afuera;
    let flanco = null;
    const otra = ordenadas.find((x) => Math.hypot(x.centro[0] - principal.centro[0], x.centro[1] - principal.centro[1]) > AJUSTES_BOTS.asedioFlancoMinimo);
    if (otra) {
      flanco = { ...otra };
      flanco.reunion = reunionDe(flanco);
      flanco.sinCobertura = flanco.reunion === flanco.afuera;
    }
    this.evento("asedio_escuadron");
    // Si la puerta principal no tiene cobertura, arrancan empujando en vez de quedarse quietos en la puerta recibiendo balas
    const faseInicial = principal.sinCobertura ? "empuje" : "reunion";
    return { bunker: b, fase: faseInicial, desde: ahora, empujarEn: 0, miembros: [], principal, flanco };
  } // Cerramos método crearEscuadron

  // Abrimos método: qué hace un zombie de escuadrón (devuelve true si ocupó el turno)
  // "evitar": puntos de los caminos de otros zombies (para abrirse en vez de ir todos en fila al mismo lugar)
  manejarEscuadron(cerebro, presa, ahora) {
    const e = cerebro.escuadron;
    if (!e || this.escuadrones.get(e.bunker) !== e) { cerebro.escuadron = null; return false; }
    const nav = this.navegacion();
    const yo = cerebro.est.origen;
    const entrada = cerebro.flanco && e.flanco ? e.flanco : e.principal;
    // Si un humano está al alcance de la garra (3D), pelea siempre
    if (presa && Math.hypot(presa.o[0] - yo[0], presa.o[1] - yo[1], presa.o[2] - yo[2]) < AJUSTES_BOTS.alcanceGarra + 40) return false;
    // Abrimos condicional: fase de reunión → al punto a cubierto y espera (nunca se queda inmóvil recibiendo balazos)
    if (e.fase === "reunion") {
      if (entrada.sinCobertura || this.golpesEn(cerebro, 1.0, ahora) > 0) {
        return false;
      }
      const q = nav.punto(entrada.reunion);
      if (Math.hypot(q[0] - yo[0], q[1] - yo[1]) > 60 || Math.abs(q[2] - this.pies(cerebro)) > 60) {
        if ((cerebro.camino.length === 0 && !this.tieneRutaPendiente(cerebro)) || ahora >= cerebro.repensarEn) {
          this.irA(cerebro, entrada.reunion);
          cerebro.repensarEn = ahora + azar(1.5, 2.5);
        }
      } else { cerebro.quieto = true; cerebro.camino = []; }
      cerebro.brincar = false;
      const a = nav.centroNodo(entrada.adentro);
      cerebro.mirar = [a[0], a[1], a[2] + 10];
      return true;
    } // Cerramos condicional de reunión
    // Fase de empuje: si ve a un defensor, ataque normal (en bloque y sin desistir); si no, a la entrada que le toca
    cerebro.empujandoAsedio = true;
    const q = nav.punto(entrada.adentro);
    const yaEntro = Math.hypot(q[0] - yo[0], q[1] - yo[1]) < 80 && Math.abs(q[2] - this.pies(cerebro)) < 60;
    const destinoEmpuje = cerebro.flanco && !yaEntro ? entrada.adentro : nav.bunkers[e.bunker].ancla;
    cerebro.destinoActual = destinoEmpuje;
    if (presa) return false;
    // Atascado en la fila detrás de otro zombie: mismas reacciones que en la persecución (saltar, otra entrada...)
    if (this.manejarFila(cerebro, ahora)) return true;
    if (cerebro.filaAccion === "brincar") cerebro.brincar = true;
    if ((cerebro.camino.length === 0 && !this.tieneRutaPendiente(cerebro)) || ahora >= cerebro.repensarEn) {
      this.irA(cerebro, destinoEmpuje, this.construirEvitar(cerebro));
      cerebro.repensarEn = ahora + azar(1, 1.8);
    }
    return true;
  } // Cerramos método manejarEscuadron

  // Abrimos método: centro de la entrada de bunker más cercana a un punto (para cortar rutas de escape)
  entradaMasCercana(o) {
    const nav = this.navegacion();
    let mejor = null, mejorD = Infinity;
    // Abrimos bucle por bunkers y sus entradas
    for (const b of nav.bunkers) {
      for (const e of b.listaEntradas || []) {
        const d = Math.hypot(e.centro[0] - o[0], e.centro[1] - o[1]) + Math.abs(e.centro[2] - (o[2] - 36)) * 2;
        if (d < mejorD) { mejorD = d; mejor = e.centro; }
      }
    } // Cerramos bucle de entradas
    return mejor;
  } // Cerramos método entradaMasCercana

  // Abrimos método (D): golpe y retirada del Nemesis contra bunkers. Solo cuando ya no queda nadie suelto
  // (mientras haya humanos afuera, barre el patio y las alturas: eso lo resuelven el olfato y elegirObjetivo)
  pensarNemesis(cerebro, presa, ahora) {
    const p = cerebro.player;
    const A = AJUSTES_BOTS;
    const maxHp = (p.stats && p.stats.maxHp) || p.hp || 1;
    const n = (cerebro.nem ||= { desde: 0, golpes: 0, hpInicio: p.hp });
    // Abrimos condicional: barrido (hay sueltos) o sin presa → nada que hacer acá
    if (this.humanosAfuera > 0 || !presa || (this.ubicacionHumanos.get(presa.jugador.id) ?? -1) < 0) { n.desde = 0; return; }
    const yo = cerebro.est.origen;
    const h = Math.hypot(presa.o[0] - yo[0], presa.o[1] - yo[1]);
    if (h > 250) return;
    // Empieza a contar al llegar a la boca del bunker
    if (!n.desde) { n.desde = ahora; n.golpes = 0; n.hpInicio = p.hp; return; }
    const perdio = (n.hpInicio - p.hp) / maxHp;
    // Abrimos condicional: ya pegó lo suyo, pasó su tiempo o le están dando mucho → se retira a cubierto
    if (n.golpes >= A.nemesisGolpesPorEntrada || ahora - n.desde > A.nemesisAtaqueSeg || perdio > A.nemesisDanioRetirada) {
      n.desde = 0;
      const nodo = this.buscarCobertura(cerebro, 500);
      if (nodo >= 0) this.irARefugio(cerebro, nodo, entre(A.nemesisRetiradaSeg), "nemesis");
    } // Cerramos condicional de retirada
  } // Cerramos método pensarNemesis

  // Abrimos método: punto de la red al que conviene ir para llegar a alguien: el más cercano que lo VE
  // (así no se meten en el cubículo de al lado, separado por una pared finita)
  nodoHacia(cerebro, o, agachado) {
    const nav = this.navegacion();
    const pies = o[2] - (agachado ? 18 : 36);
    const pecho = [o[0], o[1], o[2] + 6];
    const ahora = Date.now() / 1000;
    const cercanos = nav.nodosCerca(o[0], o[1], pies, 140, 70);
    for (const n of cercanos.slice(0, 24)) {
      const traba = cerebro.trabas && cerebro.trabas.get(n);
      if (traba && traba > ahora) continue;
      const c = nav.centroNodo(n);
      if (nav.seVen([c[0], c[1], c[2] + (nav.esAgachado(n) ? 12 : 17)], pecho)) return n;
    }
    return cercanos.length ? cercanos[0] : nav.nodoCercano(o[0], o[1], pies);
  } // Cerramos método nodoHacia

  // Abrimos método: punto para rodear a una presa suelta: si otro zombie más cercano a ella ya viene por este lado, se abre hacia el
  // costado que tiene menos compañeros. Devuelve null si le toca ir derecho
  puntoDeCerco(cerebro, presa, horizontal) {
    const [min, max] = AJUSTES_BOTS.cercoDistancia;
    if (horizontal < min || horizontal > max) return null;
    const yo = cerebro.est.origen, q = presa.o;
    const mio = Math.atan2(yo[1] - q[1], yo[0] - q[0]);
    let tapado = false, izq = 0, der = 0;
    for (const c of this.bots.values()) {
      if (c === cerebro || c.cazaId !== presa.jugador.id || !c.player.alive || !esRolZombie(c.player.role)) continue;
      const o = c.est.origen, d = Math.hypot(o[0] - q[0], o[1] - q[1]);
      if (d > max) continue;
      const dif = angulo(Math.atan2(o[1] - q[1], o[0] - q[0]) - mio);
      if (Math.abs(dif) < 0.7 && d < horizontal) tapado = true;
      else if (dif > 0) izq++; else der++;
    }
    if (!tapado) return null;
    // El costado que eligió lo sostiene un rato
    if (!cerebro.cerco || cerebro.cerco.id !== presa.jugador.id || Date.now() / 1000 > cerebro.cerco.hasta) {
      cerebro.cerco = { id: presa.jugador.id, hasta: Date.now() / 1000 + 4, lado: izq === der ? (cerebro.perfil.carril > 0 ? 1 : -1) : izq < der ? 1 : -1 };
    }
    const lado = cerebro.cerco.lado;
    const a = mio + lado * 1.9, r = Math.min(AJUSTES_BOTS.cercoRadio, horizontal * 0.5);
    return [q[0] + Math.cos(a) * r, q[1] + Math.sin(a) * r, q[2]];
  } // Cerramos método puntoDeCerco

  // Abrimos método: qué hace un zombie atascado en una fila detrás de otro zombie (nunca aplica al primero)
  manejarFila(cerebro, ahora) {
    // Abrimos condicional: ya está haciendo algo distinto
    if (ahora < (cerebro.filaHasta || 0)) {
      if (cerebro.filaAccion === "brincar") cerebro.brincar = true;
      if (cerebro.filaAccion === "volver") return true; // no recalcula hacia la presa mientras vuelve
      return false;
    } // Cerramos condicional de acción en curso
    cerebro.filaAccion = null;
    if (!(cerebro.filaSeg > cerebro.perfil.paciencia)) return false;
    cerebro.filaSeg = 0;
    const r = Math.random();
    // Abrimos condicional: elige qué hacer (cada uno a su manera y en su momento). El Nemesis no salta en el lugar
    if (r < 0.35 && cerebro.player.role !== ROLES.NEMESIS) {
      cerebro.filaAccion = "brincar";
      cerebro.filaHasta = ahora + azar(1, 2.8);
      cerebro.proximoBrinco = ahora + azar(0, 0.6);
    } else if (r < 0.6) {
      // B4: si el bunker al que va tiene OTRA entrada de verdad (lejos de la tapada), va directo a esa.
      // Si tiene una sola, marcar su camino como "tapado" solo lo aleja de la única puerta: ahí retrocede unos pasos
      // para dejar pasar, como antes
      const nav = this.navegacion();
      const o = cerebro.est.origen;
      const bunkerDestino = cerebro.objetivo
        ? (this.ubicacionHumanos.get(cerebro.objetivo.jugador.id) ?? -1)
        : (cerebro.destinoActual >= 0 ? nav.bunkerDe(cerebro.destinoActual) : -1);
      const entradas = bunkerDestino >= 0 ? (nav.bunkers[bunkerDestino].listaEntradas || []) : [];
      // Abrimos condicional: hay más de una entrada → la más lejos de la que tiene adelante (si está a más de 250 u)
      if (entradas.length > 1) {
        const dist = (e) => Math.hypot(e.centro[0] - o[0], e.centro[1] - o[1]);
        const tapada = entradas.slice().sort((x, y) => dist(x) - dist(y))[0];
        const otra = entradas.filter((e) => Math.hypot(e.centro[0] - tapada.centro[0], e.centro[1] - tapada.centro[1]) > AJUSTES_BOTS.asedioFlancoMinimo)
          .sort((x, y) => dist(x) - dist(y))[0];
        if (otra) {
          this.irA(cerebro, otra.adentro);
          cerebro.filaAccion = "volver";
          cerebro.filaHasta = ahora + azar(3, 5);
          cerebro.repensarEn = cerebro.filaHasta;
          this.estadisticas.fila.otraEntrada = (this.estadisticas.fila.otraEntrada || 0) + 1;
          return true;
        }
      } // Cerramos condicional de otra entrada
      const lejos = nav.nodosCerca(o[0], o[1], this.pies(cerebro), 320, 90).filter((n) => {
        const q = nav.punto(n);
        return Math.hypot(q[0] - o[0], q[1] - o[1]) > 120;
      });
      if (lejos.length) {
        this.irA(cerebro, lejos[Math.floor(Math.random() * lejos.length)]);
        cerebro.filaAccion = "volver";
        cerebro.filaHasta = ahora + azar(1.5, 3.5);
        cerebro.repensarEn = cerebro.filaHasta;
        this.estadisticas.fila.volver = (this.estadisticas.fila.volver || 0) + 1;
        return true;
      }
    } else if (r < 0.82 && !cerebro.objetivo) {
      // B4: "mirar a otro lado" solo si no está viendo a ningún humano, y por poco tiempo
      cerebro.giroErrorHasta = ahora + azar(0.4, 0.8);
      cerebro.giroErrorYaw = cerebro.player.yaw + azar(1.2, 2.6) * (Math.random() < 0.5 ? 1 : -1);
      cerebro.filaHasta = cerebro.giroErrorHasta;
      cerebro.filaAccion = "mirar";
    } else {
      cerebro.filaHasta = ahora + azar(0.5, 1.5);
      cerebro.filaAccion = "esperar";
    } // Cerramos condicional de elección
    this.estadisticas.fila[cerebro.filaAccion || "nada"] = (this.estadisticas.fila[cerebro.filaAccion || "nada"] || 0) + 1;
    return cerebro.filaAccion === "volver";
  } // Cerramos método manejarFila

  // Abrimos método (B5): lugar libre a la izquierda y a la derecha de un punto de la red, según la dirección de avance.
  // Usa Uint8Array fijo (203 KB) en vez de Map sin techo de 12 MB
  anchoLibre(nodo, fx, fy) {
    const nav = this.navegacion();
    if (!this.anchosBuf) {
      this.anchosBuf = new Uint8Array(nav.cantidad * 16);
      this.anchosBuf.fill(255);
    }
    const rumbo = ((Math.round(Math.atan2(fy, fx) / (Math.PI / 4)) % 8) + 8) % 8;
    const idx = (nodo * 8 + rumbo) * 2;
    const gIzq = this.anchosBuf[idx];
    if (gIzq !== 255) {
      _anchoResBot.izq = gIzq;
      _anchoResBot.der = this.anchosBuf[idx + 1];
      return _anchoResBot;
    }
    const c = nav.centroNodo(nodo);
    const ang = rumbo * Math.PI / 4;
    const lx = -Math.sin(ang), ly = Math.cos(ang); // a la izquierda del rumbo
    const medir = (signo) => {
      _rectaFinBot[0] = c[0] + lx * 64 * signo;
      _rectaFinBot[1] = c[1] + ly * 64 * signo;
      _rectaFinBot[2] = c[2];
      const tr = nav.col.trazar(1, c, _rectaFinBot, _trScratchBot);
      return tr.todoSolido ? 0 : Math.min(64, Math.round(64 * tr.fraccion));
    };
    const izq = medir(1), der = medir(-1);
    this.anchosBuf[idx] = izq;
    this.anchosBuf[idx + 1] = der;
    _anchoResBot.izq = izq;
    _anchoResBot.der = der;
    return _anchoResBot;
  } // Cerramos método anchoLibre

  // Abrimos método: ¿puede ir en línea recta? (paso 28u + caché de 0.18s + scratch sin alocaciones: -80% CPU/GC)
  rectaSegura(cerebro, destino, ahora = 0, objetivoId = 0) {
    const cache = cerebro._rectaCache;
    if (ahora > 0 && cache && cache.id === objetivoId && ahora < cache.hasta) {
      return cache.ok;
    }
    const nav = this.navegacion();
    const yo = cerebro.est.origen;
    const casco = cerebro.est.agachadoReal ? 3 : 1;
    _rectaFinBot[0] = destino[0]; _rectaFinBot[1] = destino[1]; _rectaFinBot[2] = yo[2];
    const tr = nav.col.trazar(casco, yo, _rectaFinBot, _trScratchBot);
    let ok = true;
    // Margen estricto de 22u (medio casco = 16u): evita que los zombies se estampen en paredes finas o barandas
    if (tr.fraccion < 0.98 && Math.hypot(tr.fin[0] - destino[0], tr.fin[1] - destino[1]) > 22) {
      ok = false;
    } else {
      const largo = Math.hypot(destino[0] - yo[0], destino[1] - yo[1]);
      const pasos = Math.max(1, Math.ceil(largo / 28));
      for (let i = 1; i <= pasos; i++) {
        const t = i / pasos;
        _rectaPBot[0] = yo[0] + (destino[0] - yo[0]) * t;
        _rectaPBot[1] = yo[1] + (destino[1] - yo[1]) * t;
        _rectaPBot[2] = yo[2];
        _rectaFinBot[0] = _rectaPBot[0];
        _rectaFinBot[1] = _rectaPBot[1];
        _rectaFinBot[2] = _rectaPBot[2] - 28;
        const abajo = nav.col.trazar(casco, _rectaPBot, _rectaFinBot, _trScratchBot);
        if (abajo.fraccion >= 1 || abajo.todoSolido) { ok = false; break; }
      }
    }
    if (ahora > 0) {
      if (cache) { cache.id = objetivoId; cache.hasta = ahora + 0.18; cache.ok = ok; }
      else cerebro._rectaCache = { id: objetivoId, hasta: ahora + 0.18, ok };
    }
    return ok;
  } // Cerramos método rectaSegura

  // === Colisión entre jugadores (como en CS: nadie se atraviesa) ===
  // Abrimos método: devuelve el jugador con el que chocaría el bot si su casco estuviera en "pos"
  chocaConJugador(cerebro, pos, agachado) {
    // El que la cúpula está sacando de un campo de fuerza no se traba con los humanos que quedaron adentro
    if (cerebro.salidaCampo) return null;
    const mitad = agachado ? 18 : 36;
    const px = pos[0], py = pos[1], pz = pos[2];
    const miP = cerebro.player;
    const vivos = this._vivos;
    if (vivos) {
      for (let i = 0; i < vivos.length; i++) {
        const otro = vivos[i];
        if (otro === miP) continue;
        const c = otro.__cerebroBot;
        const o = c ? c.est.origen : this.origenDe(otro);
        const mitadOtro = c ? (c.est.agachadoReal ? 18 : 36) : (otro.crouch ? 18 : 36);
        if (Math.abs(o[0] - px) < 31 && Math.abs(o[1] - py) < 31 && Math.abs(o[2] - pz) < mitad + mitadOtro - 2) return otro;
      }
      return null;
    }
    for (const otro of this.sala.players.values()) {
      if (otro === miP || !otro.alive || otro.role === ROLES.SPECTATOR) continue;
      const c = otro.__cerebroBot;
      const o = c ? c.est.origen : this.origenDe(otro);
      const mitadOtro = c ? (c.est.agachadoReal ? 18 : 36) : (otro.crouch ? 18 : 36);
      if (Math.abs(o[0] - px) < 31 && Math.abs(o[1] - py) < 31 && Math.abs(o[2] - pz) < mitad + mitadOtro - 2) return otro;
    }
    return null;
  } // Cerramos método chocaConJugador

  // Abrimos método: ¿moverse de "desde" a "hacia" lo mete encima de alguien? (chequeo de solapamiento O(1) sin doble escaneo)
  bloqueaJugador(cerebro, desde, hacia, agachado) {
    const otro = this.chocaConJugador(cerebro, hacia, agachado);
    if (!otro) return null;
    const c = otro.__cerebroBot;
    const o = c ? c.est.origen : this.origenDe(otro);
    const mitad = agachado ? 18 : 36;
    const mitadOtro = c ? (c.est.agachadoReal ? 18 : 36) : (otro.crouch ? 18 : 36);
    const yaEncimado = Math.abs(o[0] - desde[0]) < 31 && Math.abs(o[1] - desde[1]) < 31 && Math.abs(o[2] - desde[2]) < mitad + mitadOtro - 2;
    if (yaEncimado) {
      const dhx = hacia[0] - o[0], dhy = hacia[1] - o[1];
      const ddx = desde[0] - o[0], ddy = desde[1] - o[1];
      if (dhx * dhx + dhy * dhy > ddx * ddx + ddy * ddy) return null;
    }
    return otro;
  } // Cerramos método bloqueaJugador

  // Abrimos método: red de seguridad. Si no se movió desde su última posición libre validada, sale en O(1) sin trazar
  asegurarFueraDeParedes(cerebro) {
    const est = cerebro.est;
    const o = est.origen;
    const libre = cerebro.posLibre;
    if (libre && libre.agachado === est.agachadoReal && libre.o[0] === o[0] && libre.o[1] === o[1] && libre.o[2] === o[2]) {
      return;
    }
    const nav = this.navegacion();
    if (nav.col.hayLugar(est.agachadoReal ? 3 : 1, o)) {
      if (libre) {
        libre.o[0] = o[0]; libre.o[1] = o[1]; libre.o[2] = o[2];
        libre.agachado = est.agachadoReal;
      } else {
        cerebro.posLibre = { o: [o[0], o[1], o[2]], agachado: est.agachadoReal };
      }
      return;
    }
    // Un roce de décimas (huecos justos) se corrige con un empujoncito
    for (let i = 0; i < OFFSETS_DESTRABE.length; i++) {
      const d = OFFSETS_DESTRABE[i];
      _qDestrabeBot[0] = o[0] + d[0]; _qDestrabeBot[1] = o[1] + d[1]; _qDestrabeBot[2] = o[2] + d[2];
      if (nav.col.hayLugar(est.agachadoReal ? 3 : 1, _qDestrabeBot)) { o[0] = _qDestrabeBot[0]; o[1] = _qDestrabeBot[1]; o[2] = _qDestrabeBot[2]; return; }
    }
    if (libre) {
      o[0] = libre.o[0]; o[1] = libre.o[1]; o[2] = libre.o[2];
      est.agachadoReal = est.agachado = libre.agachado;
    } else {
      const n = this.nodoActual(cerebro);
      const c = nav.centroNodo(n);
      o[0] = c[0]; o[1] = c[1]; o[2] = c[2];
      est.agachadoReal = est.agachado = nav.esAgachado(n);
    }
    est.vel[0] = est.vel[1] = est.vel[2] = 0;
    if (cerebro.tramoFisico && this.reservas.get(cerebro.tramoFisico.nodo) === cerebro) this.reservas.delete(cerebro.tramoFisico.nodo);
    cerebro.tramoFisico = null;
    cerebro.camino = [];
    cerebro.repensarEn = 0;
    this.escribirPosicion(cerebro);
  } // Cerramos método asegurarFueraDeParedes

  // Abrimos método: lleva un rato trabado detrás de alguien → marca ese punto y busca otra forma
  alTrabarse(cerebro, nodo) {
    cerebro.bloqueadoSeg = 0;
    (cerebro.trabas ||= new Map()).set(nodo, Date.now() / 1000 + 6);
    cerebro.repensarEn = 0;
    cerebro.camino = [];
    // Un humano que ya está dentro de su bunker se queda donde está; si se traba varias veces intentando entrar, cambia de bunker
    if (cerebro.bunker >= 0 && esRolHumano(cerebro.player.role) && cerebro.errorHasta === 0) {
      const nav = this.navegacion();
      const aca = this.nodoActual(cerebro);
      if (nav.bunkers[cerebro.bunker].nodos.includes(aca)) {
        cerebro.puesto = aca;
        cerebro.trabasBunker = 0;
      } else {
        cerebro.trabasBunker = (cerebro.trabasBunker || 0) + 1;
        if (cerebro.trabasBunker >= 2) {
          const viejo = cerebro.bunker;
          cerebro.bunker = this.elegirBunker(cerebro, viejo);
          cerebro.trabasBunker = 0;
        }
        cerebro.puesto = this.elegirPuesto(cerebro);
      }
    }
  } // Cerramos método alTrabarse

  // Abrimos método: ¿hay algún otro jugador ocupando realmente esa plataforma/punto? (compara altura de pies para no bloquear bloques elevados desde el piso)
  hayAlguienCerca(cerebro, pos, radio, piesObjetivo = null, zMax = 72) {
    const radioSq = radio * radio;
    const px = pos[0], py = pos[1], pz = pos[2];
    const miP = cerebro.player;
    const vivos = this._vivos;
    if (vivos) {
      for (let i = 0; i < vivos.length; i++) {
        const otro = vivos[i];
        if (otro === miP) continue;
        const c = otro.__cerebroBot;
        const o = c ? c.est.origen : this.origenDe(otro);
        const piesOtro = c ? this.pies(c) : (o[2] - (otro.crouch ? 18 : 36));
        const difZ = piesObjetivo !== null ? Math.abs(piesOtro - piesObjetivo) : Math.abs(o[2] - pz);
        if (difZ >= zMax) continue;
        const dx = o[0] - px, dy = o[1] - py;
        if (dx * dx + dy * dy < radioSq) return true;
      }
      return false;
    }
    for (const otro of this.sala.players.values()) {
      if (otro === miP || !otro.alive || otro.role === ROLES.SPECTATOR) continue;
      const c = otro.__cerebroBot;
      const o = c ? c.est.origen : this.origenDe(otro);
      const piesOtro = c ? this.pies(c) : (o[2] - (otro.crouch ? 18 : 36));
      const difZ = piesObjetivo !== null ? Math.abs(piesOtro - piesObjetivo) : Math.abs(o[2] - pz);
      if (difZ >= zMax) continue;
      const dx = o[0] - px, dy = o[1] - py;
      if (dx * dx + dy * dy < radioSq) return true;
    }
    return false;
  } // Cerramos método hayAlguienCerca

  // Abrimos método: asienta los pies del bot exactamente sobre el piso BSP sólido (crucial en cúpulas redondeadas y rampas)
  asentarEnPiso(cerebro) {
    const est = cerebro.est;
    if (!est.enSuelo) return;
    const nav = this.navegacion();
    const o = est.origen;
    if (tocaEscaleraBsp(nav.col, o, est.agachadoReal)) return;
    const casco = est.agachadoReal ? 3 : 1;

    // 1) Subimos hasta 18 u respetando techos bajos; si ya estaba metido en una cúpula/pendiente, lo sacamos hacia arriba
    _pisoUpBot[0] = o[0]; _pisoUpBot[1] = o[1]; _pisoUpBot[2] = o[2] + 18;
    const trUp = nav.col.trazar(casco, o, _pisoUpBot, _trScratchBot);
    let topZ = trUp.fin[2];
    if (trUp.empiezaSolido || trUp.todoSolido) {
      let salio = false;
      for (let i = 0; i < _OFFSETS_POP_PISO.length; i++) {
        _pisoPopBot[0] = o[0]; _pisoPopBot[1] = o[1]; _pisoPopBot[2] = o[2] + _OFFSETS_POP_PISO[i];
        if (nav.col.hayLugar(casco, _pisoPopBot)) {
          topZ = _pisoPopBot[2];
          salio = true;
          break;
        }
      }
      if (!salio) return;
    }

    // 2) Trazamos hacia abajo desde topZ hasta encontrar la superficie real caminable (normal.z >= 0.7)
    _pisoUpBot[0] = o[0]; _pisoUpBot[1] = o[1]; _pisoUpBot[2] = topZ;
    _pisoDnBot[0] = o[0]; _pisoDnBot[1] = o[1]; _pisoDnBot[2] = o[2] - 18;
    const trDn = nav.col.trazar(casco, _pisoUpBot, _pisoDnBot, _trScratchBot);
    if (!trDn.todoSolido && !trDn.empiezaSolido && trDn.fraccion < 1 && trDn.normal[2] >= 0.7) {
      o[2] = trDn.fin[2];
    }
  } // Cerramos método asentarEnPiso

  // Abrimos método: si quedó encimado con alguien (por ejemplo al pararse), se corre un poquito
  separarDeOtros(cerebro) {
    const est = cerebro.est;
    const o = est.origen;
    const otro = this.chocaConJugador(cerebro, o, est.agachadoReal);
    if (!otro) { cerebro.encimadoDesde = 0; return; }
    const ahora = Date.now() / 1000;
    if (!cerebro.encimadoDesde) cerebro.encimadoDesde = ahora;
    // Si hace rato que están pegados, se corre más y aunque sea hacia un desnivel
    const urgente = ahora - cerebro.encimadoDesde > 0.8;
    const c = otro.__cerebroBot;
    const q = c ? c.est.origen : this.origenDe(otro);
    let dx = o[0] - q[0], dy = o[1] - q[1];
    let d = Math.hypot(dx, dy);
    if (d < 0.5) { const a = Math.random() * Math.PI * 2; dx = Math.cos(a); dy = Math.sin(a); d = 1; }
    const casco = est.agachadoReal ? 3 : 1;
    const nav = this.navegacion();
    const distPaso = urgente ? 8 : 4;
    // En plataformas elevadas/bunkers altos nunca anulamos el chequeo de piso (evita empujar compañeros al vacío)
    const enAlturaSep = this.pies(cerebro) > nav.pisoPrincipal + 24;
    // Se corre 4 unidades solo si ahí sigue habiendo piso (en pendientes/cúpulas permite subir hasta 10 u y re-asienta)
    for (let i = 0; i < GIROS_SEPARAR_CS.length; i++) {
      const cx = GIROS_SEPARAR_CS[i][0], sx = GIROS_SEPARAR_CS[i][1];
      const ux = (dx * cx - dy * sx) / d, uy = (dx * sx + dy * cx) / d;
      _pasoSepBot[0] = o[0] + ux * distPaso; _pasoSepBot[1] = o[1] + uy * distPaso; _pasoSepBot[2] = o[2];
      let origenPrueba = o;
      if (!this.pasoLibre(casco, o, _pasoSepBot)) {
        _pasoSepArriba[0] = o[0]; _pasoSepArriba[1] = o[1]; _pasoSepArriba[2] = o[2] + 10;
        _pasoSepBot[2] = o[2] + 10;
        if (!this.pasoLibre(casco, o, _pasoSepArriba) || !this.pasoLibre(casco, _pasoSepArriba, _pasoSepBot)) continue;
        origenPrueba = _pasoSepArriba;
      }
      _pisoSepBot[0] = _pasoSepBot[0]; _pisoSepBot[1] = _pasoSepBot[1]; _pisoSepBot[2] = _pasoSepBot[2] - 18;
      const piso = nav.col.trazar(casco, _pasoSepBot, _pisoSepBot, _trScratchBot);
      if ((!urgente || enAlturaSep) && est.enSuelo && (piso.fraccion >= 1 || piso.normal[2] < 0.7)) continue;
      o[0] = _pasoSepBot[0]; o[1] = _pasoSepBot[1];
      if (!piso.todoSolido && !piso.empiezaSolido && piso.fraccion < 1 && piso.normal[2] >= 0.7) {
        o[2] = piso.fin[2];
      } else if (origenPrueba === _pasoSepArriba) {
        o[2] = _pasoSepBot[2];
      }
      cerebro.ultimoMov = 'separar';
      return;
    }
  } // Cerramos método separarDeOtros

  // Abrimos método: ¿se puede mover el casco de "a" a "b" sin atravesar paredes?
  pasoLibre(casco, a, b) {
    const nav = this.navegacion();
    const tr = nav.col.trazar(casco, a, b);
    if (tr.empiezaSolido || tr.todoSolido) return nav.col.hayLugar(casco, b);
    return tr.fraccion >= 0.999;
  } // Cerramos método pasoLibre

  // === Movimiento ===
  // Abrimos método: avanza por la red a la velocidad del rol. Los tramos llanos se recorren directo
  // (comprobando paredes y jugadores); los saltos y las caídas se hacen con la física real de CS.
  seguirCamino(cerebro, dt, ahora) {
    const nav = this.navegacion();
    const est = cerebro.est;
    const o = est.origen;
    const p = cerebro.player;
    const perfil = cerebro.perfil;
    // (el fuego de una granada frena a los zombies: lentitudDe devuelve 1 si no se está quemando)
    const velocidad = 250 * ((p.stats && p.stats.speedMult) || 1) * perfil.velocidad * (cerebro.caminando ? 0.52 : 1) * this.sala.granadas.lentitudDe(p)
      * (esRolZombie(p.role) ? 1 - 0.12 * Math.max(0, this.equilibrio) + 0.08 * Math.max(0, -this.equilibrio) : 1);
    let restante = velocidad * dt;
    let mirarA = null;
    let movido = false;
    // Zigzag al acercarse a un humano que lo ve (para esquivar balas); cada clase con su amplitud
    const zig = esRolZombie(p.role) && cerebro.objetivo && perfil.zigzag ? Math.sin(ahora * 6 + perfil.faseZigzag) * perfil.zigzag : 0;
    while (restante > 0.01 && cerebro.camino.length) {
      const sig = cerebro.camino[0];
      const tipo = nav.tipoTramo(cerebro.nodoPrevio, sig);
      const agachado = tipo === 2 || nav.esAgachado(sig) || (cerebro.nodoPrevio >= 0 && nav.esAgachado(cerebro.nodoPrevio));
      const destino = nav.punto(sig);
      const piesDestino = destino[2];
      destino[2] += (agachado ? 18 : 36) + 1;
      const caida = this.pies(cerebro) - piesDestino;
      // Abrimos condicional: salto o caída → tramo con la física de CS (respeta la gravedad y la velocidad del rol)
      const salto = nav.esSalto(tipo);
      if (salto || (caida > 14 && Math.hypot(destino[0] - o[0], destino[1] - o[1]) > 8)) {
        if (movido) break;
        if (salto) {
          // Si llegó agachado a un bloque y hay espacio, se para antes de esperar turno o despegar (evita quedar trabado agachado)
          if (est.agachadoReal && nav.col.hayLugar(1, [o[0], o[1], o[2] + 18])) {
            o[2] += 18;
            est.agachadoReal = est.agachado = false;
          }
          // Primero se para en el punto desde donde toma carrera (ahí empieza el salto que se verificó)
          const partida = nav.centroNodo(cerebro.nodoPrevio);
          const carrera = nav.carreraDe(tipo);
          if (carrera) {
            const ax = destino[0] - partida[0], ay = destino[1] - partida[1], al = Math.hypot(ax, ay) || 1;
            partida[0] -= ax / al * carrera; partida[1] -= ay / al * carrera;
          }
          if (est.agachadoReal) partida[2] -= 18;
          const faltaX = partida[0] - o[0], faltaY = partida[1] - o[1], falta = Math.hypot(faltaX, faltaY);
          if (falta > 4) {
            const k = Math.min(1, restante / falta);
            const paso = [o[0] + faltaX * k, o[1] + faltaY * k, o[2] + (partida[2] - o[2]) * k];
            const bloqueadoPared = !this.pasoLibre(est.agachadoReal ? 3 : 1, o, paso);
            // Entre zombies no bloqueamos el breve acomodo al punto de despegue (evita tapón eterno al pie de bloques/escalones)
            const taponPartida = !bloqueadoPared ? this.bloqueaJugador(cerebro, o, paso, est.agachadoReal) : null;
            const bloqueadoJug = Boolean(taponPartida && !(esRolZombie(p.role) && esRolZombie(taponPartida.role)));
            if (bloqueadoPared || bloqueadoJug) {
              // Si ya está cerca del despegue y una esquina le traba la carrera, salta desde donde está; si no, replanifica en vez de chocar sin saltar
              if (bloqueadoPared && falta <= 24) {
                // Continúa directo al chequeo de ocupación y salto
              } else {
                cerebro.bloqueadoSeg = (cerebro.bloqueadoSeg || 0) + dt;
                if (cerebro.bloqueadoSeg > 1.2) this.alTrabarse(cerebro, sig);
                mirarA = destino;
                break;
              }
            } else {
              o[0] = paso[0]; o[1] = paso[1]; o[2] = paso[2];
              cerebro.ultimoMov = 'partida';
              movido = true; mirarA = destino;
              break;
            }
          }
          // Si hay alguien vivo parado EN LA MISMA ALTURA del destino (no abajo en el piso), espera su turno
          const reservado = this.reservas.get(sig);
          if (reservado && (!reservado.player.alive || !reservado.tramoFisico)) this.reservas.delete(sig);
          const ocupado = (reservado && reservado !== cerebro && reservado.player.alive && reservado.tramoFisico)
            || this.hayAlguienCerca(cerebro, nav.centroNodo(sig), 32, piesDestino, 28);
          if (ocupado) {
            cerebro.bloqueadoSeg = (cerebro.bloqueadoSeg || 0) + dt;
            const esSubida = piesDestino > this.pies(cerebro) + 18;
            // En subidas ocupadas espera hasta 3.5s y luego busca ruta/bunker alternativo (antes quedaba congelado para siempre)
            const limiteEspera = esSubida ? 3.5 : azar(1.5, 3);
            if (cerebro.bloqueadoSeg > limiteEspera) this.alTrabarse(cerebro, sig);
            mirarA = destino;
            break;
          }
          if (!cerebro.saltoListoEn) cerebro.saltoListoEn = ahora + azar(0.02, 0.35) * perfil.duda;
          if (ahora < cerebro.saltoListoEn) { mirarA = destino; break; }
        }
        cerebro.saltoListoEn = 0;
        this.empezarTramoFisico(cerebro, sig, salto, tipo);
        this.moverTramoFisico(cerebro, dt, ahora);
        return true;
      } // Cerramos condicional de salto
      if (!agachado && est.agachadoReal && !nav.col.hayLugar(1, [o[0], o[1], o[2] + 18])) return false;
      if (agachado && !est.agachadoReal) { o[2] -= 18; cerebro.ultimoMov = 'agacharse'; }
      if (!agachado && est.agachadoReal) { o[2] += 18; cerebro.ultimoMov = 'pararse'; }
      est.agachadoReal = est.agachado = agachado;
      const casco = agachado ? 3 : 1;
      // Carril propio: en el piso cada uno se corre un poco del centro (salvo justo antes de un salto, para llegar derecho al despegue)
      const proximoEsSalto = cerebro.camino.length > 1 && nav.esSalto(nav.tipoTramo(sig, cerebro.camino[1]));
      if (!agachado && !proximoEsSalto && piesDestino <= nav.pisoPrincipal + 8 && cerebro.camino.length > 1) {
        const dx0 = destino[0] - o[0], dy0 = destino[1] - o[1], l0 = Math.hypot(dx0, dy0) || 1;
        // B5: el zigzag no puede ser más ancho que el lugar libre a los costados (en pasillos de menos de 48 u, nada)
        const libre = zig ? this.anchoLibre(sig, dx0 / l0, dy0 / l0) : null;
        const zigUsado = !libre ? 0 : (libre.izq + libre.der < 48 ? 0 : Math.max(-libre.der, Math.min(libre.izq, zig)));
        const corrido = [destino[0] + (-dy0 / l0) * (perfil.carril + zigUsado), destino[1] + (dx0 / l0) * (perfil.carril + zigUsado), destino[2]];
        if (nav.col.hayLugar(1, corrido)) { destino[0] = corrido[0]; destino[1] = corrido[1]; }
      }
      const factor = agachado ? 0.45 : 1;
      const dx = destino[0] - o[0], dy = destino[1] - o[1], dz = destino[2] - o[2];
      const d = Math.hypot(dx, dy, dz);
      mirarA = destino;
      const llega = d <= restante * factor;
      const k = llega ? 1 : restante * factor / d;
      let nuevo = [o[0] + dx * k, o[1] + dy * k, o[2] + dz * k];
      // Abrimos condicional: pared en el medio → que lo resuelva la física (se desliza, no atraviesa)
      if (!this.pasoLibre(casco, o, nuevo)) {
        if (movido) break;
        return false;
      } // Cerramos condicional de pared
      // Abrimos condicional: otro jugador en el medio → intenta esquivarlo de costado; si no puede, espera atrás
      if (this.bloqueaJugador(cerebro, o, nuevo, agachado)) {
        const lado = Math.hypot(dx, dy) || 1;
        let esquivo = null;
        for (const desvio of DESVIOS_ESQUIVO) {
          const prueba = [nuevo[0] + (-dy / lado) * desvio, nuevo[1] + (dx / lado) * desvio, nuevo[2]];
          if (this.pasoLibre(casco, o, prueba) && !this.bloqueaJugador(cerebro, o, prueba, agachado)) { esquivo = prueba; break; }
        }
        if (!esquivo) {
          cerebro.bloqueadoSeg = (cerebro.bloqueadoSeg || 0) + dt;
          const tapon = this.chocaConJugador(cerebro, nuevo, agachado);
          // Detrás de otro zombie: está "en la fila" (no se replanifica enseguida: primero reacciona como persona)
          if (tapon && esRolZombie(p.role) && esRolZombie(tapon.role)) {
            cerebro.filaSeg = (cerebro.filaSeg || 0) + dt;
            if (cerebro.bloqueadoSeg < 4) break;
          }
          // Mucho rato trabado detrás de alguien: busca otro camino (si hay)
          if (cerebro.bloqueadoSeg > azar(1.2, 2.5)) this.alTrabarse(cerebro, sig);
          break;
        }
        nuevo = esquivo;
      } // Cerramos condicional de jugador
      cerebro.bloqueadoSeg = 0;
      cerebro.filaSeg = 0;
      o[0] = nuevo[0]; o[1] = nuevo[1]; o[2] = nuevo[2];
      cerebro.ultimoMov = 'kin';
      movido = true;
      if (llega || Math.hypot(destino[0] - o[0], destino[1] - o[1]) < 4) {
        restante -= d / factor;
        cerebro.nodoPrevio = cerebro.camino.shift();
      } else {
        restante = 0;
      }
    }
    est.vel[0] = est.vel[1] = est.vel[2] = 0;
    est.enSuelo = true;
    cerebro.atascadoSeg = 0;
    this.separarDeOtros(cerebro);
    this.asentarEnPiso(cerebro);
    cerebro.ultimaPos = o.slice();
    if (cerebro.mirar) cerebro.desvioMirada = this.mirarHacia(cerebro, cerebro.mirar, dt, cerebro.giro, cerebro.mirarObjetivoId !== null);
    else if (mirarA) { this.mirarHacia(cerebro, [mirarA[0], mirarA[1], o[2]], dt, 5.5, false); }
    this.escribirPosicion(cerebro);
    return true;
  } // Cerramos método seguirCamino

  // Abrimos método: prepara un salto o una caída con la física (igual que se verificó al armar la red)
  empezarTramoFisico(cerebro, nodo, salto, tipo = 0) {
    const nav = this.navegacion();
    const p = cerebro.player;
    const o = cerebro.est.origen;
    const b = nav.punto(nodo);
    // La carrera va en la dirección A → B y el salto se dispara al pasar por A (igual que al verificar la red)
    const a = cerebro.nodoPrevio >= 0 ? nav.punto(cerebro.nodoPrevio) : o;
    const largoAB = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const dirA = [(b[0] - a[0]) / largoAB, (b[1] - a[1]) / largoAB];
    const largo = Math.hypot(b[0] - o[0], b[1] - o[1]) || 1;
    const velocidad = 250 * ((p.stats && p.stats.speedMult) || 1) * cerebro.perfil.velocidad;
    const torpeza = esRolZombie(p.role) ? cerebro.perfil.torpezaZ : cerebro.perfil.torpezaH;
    // Un salto "errado" sale con poco envión: la física decide si llega o se cae
    const falla = salto && !nav.esAgachado(nodo) && Math.random() < torpeza;
    // El salto sale con el envión de una carrera (250 u/s × velocidad del rol), como se verificó al armar la red
    const impulso = salto ? (falla ? azar(0.3, 0.6) : 1) * 250 : velocidad * 0.6;
    cerebro.est.vel[0] = (salto ? dirA[0] : (b[0] - o[0]) / largo) * impulso;
    cerebro.est.vel[1] = (salto ? dirA[1] : (b[1] - o[1]) / largo) * impulso;
    cerebro.tramoFisico = { nodo, desde: cerebro.nodoPrevio, salto, t: 0, despego: false, falla, choco: false, a: a.slice(), dirA, tipo };
    if (salto) this.reservas.set(nodo, cerebro);
  } // Cerramos método empezarTramoFisico

  // Abrimos método: un tick del salto/caída con la física de CS (gravedad y velocidad del rol)
  moverTramoFisico(cerebro, dt, ahora) {
    const nav = this.navegacion();
    const est = cerebro.est;
    const o = est.origen;
    const p = cerebro.player;
    const tf = cerebro.tramoFisico;
    const b = nav.punto(tf.nodo);
    const stats = p.stats || {};
    // Abrimos condicional: congelado por una granada de hielo → frena en el lugar (en el aire sigue cayendo sin avanzar)
    const congelado = this.sala.granadas.estaCongelado(p);
    if (est.enSuelo && congelado) {
      est.vel[0] = est.vel[1] = 0;
      return;
    } // Cerramos condicional de congelado
    const lentitud = this.sala.granadas.lentitudDe(p);
    if (congelado) { est.vel[0] = 0; est.vel[1] = 0; }
    tf.t += dt;
    for (let i = 0; i < 2; i++) {
      let dx = b[0] - o[0], dy = b[1] - o[1];
      const h = Math.hypot(dx, dy);
      if (h > 0.01) { dx /= h; dy /= h; }
      // El salto se dispara al pasar por el punto A (después de la carrera, si la hay)
      const pasoA = !tf.a || (o[0] - tf.a[0]) * tf.dirA[0] + (o[1] - tf.a[1]) * tf.dirA[1] >= -2;
      const saltar = !congelado && tf.salto && !tf.despego && est.enSuelo && pasoA;
      _antesMovBot[0] = o[0]; _antesMovBot[1] = o[1]; _antesMovBot[2] = o[2];
      _candStandBot[0] = o[0]; _candStandBot[1] = o[1]; _candStandBot[2] = o[2] + 18;
      _entCSBot.adelante = (!congelado && h > 3) ? 1 : 0;
      _entCSBot.lado = 0;
      _entCSBot.dirX = dx;
      _entCSBot.dirY = dy;
      _entCSBot.saltar = saltar;
      _entCSBot.agachar = tf.salto ? (tf.despego && !est.enSuelo) || (est.agachadoReal && !nav.col.hayLugar(1, _candStandBot)) : (nav.esAgachado(tf.nodo) && h < 40);
      _entCSBot.caminar = false;
      // En saltos verificados de la red todos (incluido el Nemesis) usan arco estándar para no pasarse ni chocar techos
      _entCSBot.multVelocidad = (tf.salto ? 1 : (stats.speedMult || 1) * cerebro.perfil.velocidad) * lentitud;
      _entCSBot.multGravedad = tf.salto ? 1 : (stats.gravityMult || 1);
      _entCSBot.ignorarEscalera = Boolean(tf.salto && (saltar || tf.despego));
      const piesTf = this.pies(cerebro);
      _entCSBot.mirandoArriba = piesTf < b[2] + 2;
      _entCSBot.escaleraModo = piesTf < b[2] + 2 ? 1 : (piesTf > b[2] + 10 ? -1 : 0);
      simularMovimientoCS(nav.col, est, _entCSBot, dt / 2);
      if (saltar && !est.enSuelo) tf.despego = true;
      // Caminando (caídas) nadie atraviesa a nadie; en el aire de un salto lo dejamos pasar y al caer se acomoda
      // (entre zombies no se traban en los escalones y bajadas: si no, en una entrada angosta se forma un tapón eterno)
      if (!tf.salto) {
        const tapon = this.bloqueaJugador(cerebro, _antesMovBot, o, est.agachadoReal);
        if (tapon && !(esRolZombie(p.role) && esRolZombie(tapon.role))) { o[0] = _antesMovBot[0]; o[1] = _antesMovBot[1]; est.vel[0] = est.vel[1] = 0; }
      }
      if (tf.salto && this.chocaConJugador(cerebro, o, est.agachadoReal)) tf.choco = true;
    }
    const h = Math.hypot(b[0] - o[0], b[1] - o[1]);
    const pies = this.pies(cerebro);
    // Abrimos condicional: llegó (tolerancia de 24 u para no marcar como falla aterrizajes válidos en bordes de bloques)
    if (est.enSuelo && (tf.despego || !tf.salto) && h < 24 && Math.abs(pies - b[2]) < 14) {
      if (!nav.esAgachado(tf.nodo) && est.agachadoReal && nav.col.hayLugar(1, [o[0], o[1], o[2] + 18])) {
        o[2] += 18;
        est.agachadoReal = est.agachado = false;
      }
      cerebro.nodoPrevio = tf.nodo;
      if (cerebro.camino[0] === tf.nodo) cerebro.camino.shift();
      cerebro.tramoFisico = null;
      if (this.reservas.get(tf.nodo) === cerebro) this.reservas.delete(tf.nodo);
      est.vel[0] = est.vel[1] = 0;
    } else if (tf.t > 2.2 || (est.enSuelo && tf.t > 0.25 && pies < b[2] - 24 && (tf.despego || !tf.salto))) {
      // No llegó (se cayó o quedó corto): vuelve a pensar el camino desde donde quedó
      if (tf.salto) console.log(`[BOT] ${p.name} erró un salto${tf.falla ? '' : tf.choco ? ' (se chocó)' : tf.empujado ? ' (baleado)' : ' (salto difícil)'}`);
      // Solo anotamos el tramo si falló en condiciones limpias (sin disparos, sin lentitud de fuego/hielo, sin choques ni Nemesis)
      if (tf.salto && !tf.falla && !tf.choco && !tf.empujado && !congelado && lentitud >= 0.99 && tf.desde >= 0 && p.role !== ROLES.NEMESIS) {
        const ahoraFalla = Date.now() / 1000;
        const clave = tf.desde * 65536 + tf.nodo;
        let registro = this.fallasTramo.get(clave);
        // Abrimos condicional: la cuenta se reinicia si la última empezó hace más de 2 minutos
        if (!registro || ahoraFalla - registro.desde > 120) {
          registro = { bots: new Set(), desde: ahoraFalla };
          this.fallasTramo.set(clave, registro);
        } // Cerramos condicional de reinicio
        registro.bots.add(p.id);
        // Abrimos condicional: suficientes bots distintos fallaron → prohibición temporal
        if (registro.bots.size >= AJUSTES_BOTS.fallasParaProhibirTramo) {
          this.tramosRotos.set(clave, ahoraFalla + AJUSTES_BOTS.prohibicionTramoSeg);
          this.fallasTramo.delete(clave);
          this.evento("salto_prohibido_temporalmente");
        } // Cerramos condicional de prohibición
      }
      // Si el Nemesis falla un salto limpio, marca el nodo en sus trabas propias para no reintentarlo en bucle infinito
      if (tf.salto && p.role === ROLES.NEMESIS && !tf.falla && !tf.choco && !tf.empujado && !congelado) {
        (cerebro.trabas ||= new Map()).set(tf.nodo, Date.now() / 1000 + 8);
      }
      cerebro.tramoFisico = null;
      if (this.reservas.get(tf.nodo) === cerebro) this.reservas.delete(tf.nodo);
      cerebro.camino = [];
      cerebro.repensarEn = 0;
    } // Cerramos condicional de llegada
    // Mantenemos la mira de combate y actualizamos desvioMirada incluso durante un salto/caída
    if (cerebro.mirar) cerebro.desvioMirada = this.mirarHacia(cerebro, cerebro.mirar, dt, cerebro.giro || 6.5, cerebro.mirarObjetivoId !== null);
    else this.mirarHacia(cerebro, [b[0], b[1], o[2]], dt);
    this.escribirPosicion(cerebro);
  } // Cerramos método moverTramoFisico

  mover(cerebro, dt, ahora) {
    const nav = this.navegacion();
    const est = cerebro.est;
    const o = est.origen;
    const p = cerebro.player;

    // --- Salto o caída en curso
    if (cerebro.tramoFisico) {
      this.moverTramoFisico(cerebro, dt, ahora);
      return;
    }

    // --- Siguiendo el camino sobre los tramos verificados de la red
    const pausado = ahora < (cerebro.pausaHasta || 0) || ahora < (cerebro.afkHasta || 0);
    // D3: sigue con física mientras el empujón no se haya frenado (o esté en el aire)
    // Se termina cuando el empujón se disipó: casi quieto, o ya no va más rápido que su propia carrera (si no, un
    // zombie que corre nunca bajaba de 40 u/s y quedaba para siempre fuera de la marcha por la red), o a los 0,8 s
    if (cerebro.empujado && ahora >= (cerebro.empujadoHasta || 0)) {
      const rapidez = Math.hypot(est.vel[0], est.vel[1]);
      const carrera = 250 * ((p.stats && p.stats.speedMult) || 1) * cerebro.perfil.velocidad;
      if (rapidez < AJUSTES_BOTS.finEmpujeVelocidad || rapidez <= carrera * 1.05 || ahora - (cerebro.empujeDesde || 0) > 0.8) cerebro.empujado = false;
    }
    const destrabando = ahora < (cerebro.destrabeHasta || 0);
    const empujado = cerebro.empujado || ahora < (cerebro.empujadoHasta || 0) || !est.enSuelo || destrabando;
    // Saltando ("bunny hop"): solo en tramos llanos y parados; los saltos de la red y los agachados van por el camino normal
    let brinca = cerebro.brincar && !pausado && !cerebro.quieto;
    if (brinca && cerebro.camino.length) {
      const sig = cerebro.camino[0];
      const tipo = nav.tipoTramo(cerebro.nodoPrevio, sig);
      const q = nav.punto(sig);
      if (nav.esSalto(tipo) || tipo === 2 || nav.esAgachado(sig) || est.agachadoReal || this.pies(cerebro) - q[2] > 14 || q[2] - this.pies(cerebro) > 20) brinca = false;
    }
    const enEscaleraBot = tocaEscaleraBsp(nav.col, o, est.agachadoReal);
    if (!enEscaleraBot && !brinca && !cerebro.directo && !cerebro.quieto && !pausado && !empujado && cerebro.camino.length) {
      if (this.seguirCamino(cerebro, dt, ahora)) return;
    }

    let dirX = 0, dirY = 0, adelante = 0, subir = false, escaleraModo = 0, agachar = false;
    const piesActual = this.pies(cerebro);
    if (pausado) {
      // quieto (AFK o una "pausa" humana)
    } else if (destrabando) {
      // D3: destrabe físico: camina hacia un costado/atrás y salta una vez (en vez de teletransportarse)
      dirX = cerebro.destrabeDir[0]; dirY = cerebro.destrabeDir[1];
      adelante = 1;
      escaleraModo = 0;
    } else if (cerebro.directo) {
      dirX = cerebro.directo[0] - o[0]; dirY = cerebro.directo[1] - o[1];
      adelante = 1;
      const zObjDirecto = cerebro.directo[2] - 36;
      subir = piesActual < zObjDirecto + 2;
      escaleraModo = subir ? 1 : (piesActual > zObjDirecto + 10 ? -1 : 0);
      cerebro.camino = [];
    } else if (cerebro.camino.length && !cerebro.quieto) {
      const siguiente = cerebro.camino[0];
      const q = nav.punto(siguiente);
      dirX = q[0] - o[0]; dirY = q[1] - o[1];
      adelante = 1;
      subir = piesActual < q[2] + 2;
      // Umbral +10 en descenso (se solapa con llegoZ < 18): elimina la zona muerta (18..20] donde quedaban flotando en la escalera
      escaleraModo = subir ? 1 : (piesActual > q[2] + 10 ? -1 : 0);
      agachar = nav.esAgachado(siguiente) || (cerebro.nodoPrevio >= 0 && nav.esAgachado(cerebro.nodoPrevio));
      const difZ = q[2] - piesActual;
      // En escalera no descartamos el nodo superior mientras los pies sigan por debajo de la plataforma
      const llegoZ = enEscaleraBot ? (difZ <= 0 && Math.abs(difZ) < 18) : (Math.abs(difZ) < (brinca ? 70 : 30));
      if (Math.hypot(dirX, dirY) < 18 && llegoZ) cerebro.nodoPrevio = cerebro.camino.shift();
    }
    // Salto del "bunny hop": cada uno a su ritmo (no todos a la vez)
    let saltar = false;
    // Abrimos condicional: el salto del destrabe (una sola vez)
    if (destrabando && cerebro.destrabeSalto && est.enSuelo && nav.col.hayLugar(1, [o[0], o[1], o[2] + 40])) {
      saltar = true;
      cerebro.destrabeSalto = false;
    } // Cerramos condicional de salto del destrabe
    if (brinca && est.enSuelo && adelante !== 0 && ahora >= (cerebro.proximoBrinco || 0) && !agachar && nav.col.hayLugar(1, [o[0], o[1], o[2] + 40])) {
      saltar = true;
      this.estadisticas.brincos++;
      cerebro.proximoBrinco = ahora + azar(0.02, 0.5) / Math.max(0.3, cerebro.perfil.saltarin || 0.5);
    }
    if (brinca && cerebro.filaAccion === "brincar" && est.enSuelo && ahora >= (cerebro.proximoBrinco || 0) && !agachar) {
      // En la fila salta en el lugar
      saltar = true;
      cerebro.proximoBrinco = ahora + azar(0.3, 1.1);
    }
    // Abrimos condicional: congelado por una granada de hielo: no camina ni salta (y no cuenta como atascado)
    if (this.sala.granadas.estaCongelado(p)) {
      adelante = 0;
      saltar = false;
    } // Cerramos condicional de congelado
    if ((cerebro.quieto || pausado) && est.agachadoReal) agachar = !nav.col.hayLugar(1, [o[0], o[1], o[2] + 18]) || (cerebro.puesto >= 0 && nav.esAgachado(cerebro.puesto));
    if (cerebro.quieto && cerebro.puesto >= 0 && nav.esAgachado(cerebro.puesto)) agachar = true;

    const largo = Math.hypot(dirX, dirY);
    if (largo > 0.001) { dirX /= largo; dirY /= largo; } else if (!(enEscaleraBot && escaleraModo !== 0)) { adelante = 0; }

    // Detector de atascos (solo en el modo con física): recalcula y, si sigue muy trabado, lo destraba
    if (ahora >= cerebro.revisarAtascoEn) {
      const movido = Math.hypot(o[0] - cerebro.ultimaPos[0], o[1] - cerebro.ultimaPos[1], o[2] - cerebro.ultimaPos[2]);
      cerebro.atascadoSeg = (adelante && movido < 10) ? cerebro.atascadoSeg + 0.6 : 0;
      cerebro.ultimaPos = o.slice();
      cerebro.revisarAtascoEn = ahora + 0.6;
      if (cerebro.atascadoSeg >= 1.8) {
        if (cerebro.directo) cerebro.sinDirectoHasta = ahora + 2.5;
        cerebro.camino = []; cerebro.repensarEn = 0; cerebro.directo = null;
      }
      // D3: a los 3 s trabado, destrabe físico: paso al costado/atrás con un salto y ruta nueva sin el punto trabado
      if (cerebro.atascadoSeg >= 3 && !destrabando) {
        const ang = Math.atan2(dirY, dirX) + Math.PI * (Math.random() < 0.5 ? 0.6 : -0.6) + azar(-0.3, 0.3);
        cerebro.destrabeDir = [Math.cos(ang), Math.sin(ang)];
        cerebro.destrabeHasta = ahora + AJUSTES_BOTS.destrabeSeg;
        cerebro.destrabeSalto = true;
        if (cerebro.camino.length) (cerebro.trabas ||= new Map()).set(cerebro.camino[0], ahora + 6);
        cerebro.camino = []; cerebro.repensarEn = 0;
        cerebro.trabadoTotal = (cerebro.trabadoTotal || 0) + cerebro.atascadoSeg;
        cerebro.atascadoSeg = 0;
        this.evento("destrabe_fisico");
      }
      // Si se movió bien, se olvida del tiempo trabado acumulado
      if (movido >= 10) cerebro.trabadoTotal = 0;
      // Emergencia: si en 20 s nada lo sacó, recién ahí se lo acomoda en el punto de la red más cercano
      if ((cerebro.trabadoTotal || 0) + cerebro.atascadoSeg >= AJUSTES_BOTS.teletransporteEmergenciaSeg) {
        const n = this.nodoActual(cerebro);
        const c = nav.centroNodo(n);
        if (!this.chocaConJugador(cerebro, c, nav.esAgachado(n))) {
          o[0] = c[0]; o[1] = c[1]; o[2] = c[2]; est.vel[0] = est.vel[1] = est.vel[2] = 0;
          est.agachadoReal = est.agachado = nav.esAgachado(n);
          this.evento("teletransporte_emergencia");
        }
        cerebro.trabadoTotal = 0;
        cerebro.atascadoSeg = 0;
      }
    }

    if (cerebro.mirar) cerebro.desvioMirada = this.mirarHacia(cerebro, cerebro.mirar, dt, cerebro.giro || 6.5, cerebro.mirarObjetivoId !== null);
    else if (adelante) { this.mirarHacia(cerebro, [o[0] + dirX * 100, o[1] + dirY * 100, o[2]], dt, 5.5, false); }

    // Atajo para bots acampando quietos en el piso sin velocidad ni cambio de postura: evita 2x física BSP completa cada tick
    const agacharFinal = agachar || (brinca && !est.enSuelo);
    if (est.enSuelo && !adelante && !saltar && !empujado && agacharFinal === est.agachadoReal
      && est.vel[0] === 0 && est.vel[1] === 0 && est.vel[2] === 0) {
      this.separarDeOtros(cerebro);
      this.asentarEnPiso(cerebro);
      this.escribirPosicion(cerebro);
      return;
    }

    const stats = p.stats || {};
    const multVel = (stats.speedMult || 1) * cerebro.perfil.velocidad * this.sala.granadas.lentitudDe(p, ahora);
    const multGrav = stats.gravityMult || 1;
    _entCSBot.adelante = adelante;
    _entCSBot.lado = 0;
    _entCSBot.dirX = dirX;
    _entCSBot.dirY = dirY;
    _entCSBot.agachar = agacharFinal;
    _entCSBot.caminar = false;
    _entCSBot.multVelocidad = multVel;
    _entCSBot.multGravedad = multGrav;
    _entCSBot.ignorarEscalera = false;
    _entCSBot.mirandoArriba = subir;
    _entCSBot.escaleraModo = escaleraModo;
    for (let i = 0; i < 2; i++) {
      _antesMovBot[0] = o[0]; _antesMovBot[1] = o[1]; _antesMovBot[2] = o[2];
      _entCSBot.saltar = saltar && i === 0;
      simularMovimientoCS(nav.col, est, _entCSBot, dt / 2);
      const tapon = this.bloqueaJugador(cerebro, _antesMovBot, o, est.agachadoReal);
      if (tapon) {
        o[0] = _antesMovBot[0]; o[1] = _antesMovBot[1]; est.vel[0] = est.vel[1] = 0;
        if (adelante && esRolZombie(p.role) && esRolZombie(tapon.role)) cerebro.filaSeg = (cerebro.filaSeg || 0) + dt / 2;
      } else if (adelante && i === 1 && Math.hypot(o[0] - _antesMovBot[0], o[1] - _antesMovBot[1]) > 1) cerebro.filaSeg = 0;
    }
    this.separarDeOtros(cerebro);
    if (est.enSuelo && !enEscaleraBot) this.asentarEnPiso(cerebro);
    if (o[2] < -4000) this.reubicar(cerebro);
    this.escribirPosicion(cerebro);
  } // Cerramos método mover
} // Cerramos la clase GestorBotsZP
