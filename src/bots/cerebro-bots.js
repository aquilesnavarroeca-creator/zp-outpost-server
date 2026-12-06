// server/src/bots/cerebro-bots.js — Bots del servidor: juegan como Humanos, Zombies o Nemesis igual que un jugador
// Cada bot es un jugador más de la sala (mismo objeto player) con un "socket" falso que no envía nada.
// Se mueven con la misma física de CS 1.6 que el cliente y siguen la red de caminos del mapa.
// Para que parezcan personas: cada bot tiene su "perfil" (reflejos, puntería, torpeza...), solo sabe lo que ve
// u oye (nada de ver a través de las paredes), cambia de arma y a veces se equivoca en los saltos.
import { ROLES, esRolZombie, esRolHumano, obtenerArmaServidor } from "../config.js";
import { simularMovimientoCS } from "./colision-bsp.js";
import { crearNavegacionBots } from "./navegacion.js";
import { DATOS_MAPA_ZM_FOX } from "./mapa-zm_fox.js";

// === INICIO: Ajustes de los bots ===
// Abrimos el contenedor objeto AJUSTES_BOTS (podés tocar estos valores para hacerlos más fáciles o difíciles)
export const AJUSTES_BOTS = {
  nombres: ["[BOT] Carroña", "[BOT] Fénix", "[BOT] Rastrojo", "[BOT] Vigía", "[BOT] Ceniza", "[BOT] Tifón", "[BOT] Cuervo", "[BOT] Óxido",
    "[BOT] Brasa", "[BOT] Niebla"],
  // --- Percepción (todos)
  campoVisionGrados: 110,     // lo que ven sin girar la cabeza
  oidoCerca: 160,             // a esta distancia te notan aunque estés de espaldas (pasos)
  oidoDisparos: 1600,         // los zombies oyen los disparos hasta acá
  memoriaSeg: 5,              // cuánto se acuerdan de dónde vieron/oyeron a alguien
  // --- Humanos
  reaccionSeg: [0.35, 1.0],   // reflejos: cada bot tiene los suyos dentro de este rango
  punteria: [0.75, 1.15],     // multiplicador de puntería de cada bot
  punteriaCerca: 0.55,        // probabilidad base de acertar a quemarropa
  punteriaLejos: 0.14,        // probabilidad base de acertar a 2000 unidades
  probCabeza: 0.12,
  probPrefiereDeagle: 0.2,    // algunos juegan con la Desert de principal
  probRematador: 0.6,         // los "rematadores" sacan la Desert cuando al zombie le queda poca vida
  bunkersEnJuego: 6,
  grupoMin: 2, grupoMax: 3,
  probErrorHumano: 0.35,
  errorDuracionSeg: [5, 11],
  // --- Zombies
  alcanceGarra: 64,
  pausaGarraSeg: 0.85, pausaGarraNemesisSeg: 0.7,
  aciertoGarra: 0.8,
  olfatoSeg: [7, 14],         // cada tanto "huelen" más o menos dónde hay humanos (con error)
  errorOlfato: 260,
  empujeBala: 190,
  // --- Torpeza en los saltos (probabilidad de errar un salto)
  torpezaZombie: [0.03, 0.08],
  torpezaHumano: [0.02, 0.06]
}; // Cerramos el contenedor objeto AJUSTES_BOTS
// === FIN: Ajustes de los bots ===

const OJOS_PARADO = 17;   // los ojos están 17 unidades arriba del centro del casco parado (53 desde los pies)
const OJOS_AGACHADO = 12; // agachado: 30 desde los pies, centro a 18
const azar = (a, b) => a + Math.random() * (b - a);
const entre = (rango) => azar(rango[0], rango[1]);
const entero = (a, b) => Math.floor(azar(a, b + 1));
const angulo = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };

// Abrimos función que arma la "personalidad" de un bot
function crearPerfil() {
  return {
    reaccion: entre(AJUSTES_BOTS.reaccionSeg),
    punteria: entre(AJUSTES_BOTS.punteria),
    principal: Math.random() < AJUSTES_BOTS.probPrefiereDeagle ? "deagle" : "ak47",
    rematador: Math.random() < AJUSTES_BOTS.probRematador,
    rafaga: [entero(3, 6), entero(7, 13)],
    gatillo: azar(1.0, 1.35),          // qué tan rápido aprieta (1 = cadencia máxima del arma)
    velocidad: azar(0.9, 1.0),         // algunos corren un poco menos
    duda: azar(0.3, 1.0),              // cuánto dudan antes de saltar
    ritmoSalto: azar(0.9, 1.15),
    torpezaZ: entre(AJUSTES_BOTS.torpezaZombie),
    torpezaH: entre(AJUSTES_BOTS.torpezaHumano),
    carril: azar(-12, 12),             // se corren un poco del centro del camino (no van en fila india)
    semilla: Math.floor(Math.random() * 1e9),
    ruidoCamino: azar(0.15, 0.6),      // cuánto prefieren rutas distintas a la más corta
    giroVigilancia: azar(1.6, 3.2)     // velocidad con la que barren con la mirada
  };
} // Cerramos función crearPerfil

// Abrimos la clase que maneja a todos los bots de una sala
export class GestorBotsZP {
  // Abrimos el constructor
  constructor(sala) {
    this.sala = sala;
    this.nav = null;
    this.bots = new Map(); // socketFalso -> cerebro
    this.cupoRonda = new Map(); // bunker -> cuántos humanos van a juntarse ahí esta ronda
    this.alertas = new Map();   // bunker -> { o, t } a dónde está disparando el grupo
  } // Cerramos el constructor

  // Abrimos método: la navegación se arma la primera vez que se necesita
  navegacion() {
    if (!this.nav) this.nav = crearNavegacionBots(DATOS_MAPA_ZM_FOX);
    return this.nav;
  } // Cerramos método navegacion

  cantidad() {
    return this.bots.size;
  }

  cerebroDe(player) {
    for (const c of this.bots.values()) if (c.player === player) return c;
    return null;
  }

  // Abrimos método que agrega bots hasta llegar a "cantidad"
  asegurarBots(cantidad, crearJugador) {
    // Abrimos bucle de creación
    while (this.bots.size < cantidad) {
      const nombre = AJUSTES_BOTS.nombres[this.bots.size % AJUSTES_BOTS.nombres.length];
      const socketFalso = { esBot: true, send() {}, close() {} };
      const player = crearJugador(socketFalso);
      player.bot = true;
      player.name = nombre;
      const cerebro = {
        player, perfil: crearPerfil(),
        est: { origen: [0, 0, 0], vel: [0, 0, 0], enSuelo: false, agachado: false, agachadoReal: false },
        camino: [], nodoPrevio: -1, repensarEn: 0, arco: null, saltoListoEn: 0,
        memoria: new Map(), percibirEn: 0, objetivo: null, vistoDesde: new Map(), desvioMirada: 0,
        arma: "ak47", municion: {}, recargandoHasta: 0, cambioHasta: 0, volverPrincipalEn: 0,
        proximoDisparo: 0, balasRafaga: 0, largoRafaga: 6,
        proximaGarra: 0, olfatoEn: 0, pista: null,
        bunker: -1, puesto: -1, moverEnBunkerEn: 0, errorEn: Infinity, errorHasta: 0,
        ultimaPos: [0, 0, 0], revisarAtascoEn: 0, atascadoSeg: 0, saltarAhora: false, enSalto: false,
        miradaLibre: azar(-Math.PI, Math.PI), miradaObjetivo: azar(-Math.PI, Math.PI), cambiarMiradaEn: 0
      };
      this.bots.set(socketFalso, cerebro);
      this.reubicar(cerebro);
      this.sala.players.set(socketFalso, player);
      this.sala.broadcast({ type: "join", player: this.sala.serializarJugador(player) }, socketFalso);
      console.log(`[BOT] ${nombre} entró (ID ${player.id})`);
    } // Cerramos bucle de creación
  } // Cerramos método asegurarBots

  // Abrimos método que saca a todos los bots (cuando no queda ningún jugador real)
  quitarTodos() {
    for (const [socketFalso, cerebro] of this.bots) {
      this.sala.players.delete(socketFalso);
      this.sala.broadcast({ type: "leave", id: cerebro.player.id });
    }
    this.bots.clear();
  } // Cerramos método quitarTodos

  // Abrimos método: pone al bot en un spawn al azar del mapa (inicio de ronda o respawn de zombie)
  reubicar(cerebro) {
    const nav = this.navegacion();
    const nodo = nav.spawns[Math.floor(Math.random() * nav.spawns.length)];
    const c = nav.centroNodo(nodo);
    const e = cerebro.est;
    e.origen[0] = c[0]; e.origen[1] = c[1]; e.origen[2] = c[2];
    e.vel[0] = e.vel[1] = e.vel[2] = 0;
    e.enSuelo = false; e.agachado = nav.esAgachado(nodo); e.agachadoReal = nav.esAgachado(nodo);
    cerebro.camino = []; cerebro.nodoPrevio = nodo; cerebro.repensarEn = 0; cerebro.arco = null;
    cerebro.memoria.clear(); cerebro.vistoDesde.clear(); cerebro.objetivo = null; cerebro.pista = null; cerebro.rastroId = null;
    cerebro.olfatoEn = Date.now() / 1000 + entre(AJUSTES_BOTS.olfatoSeg) * 0.5;
    cerebro.bunker = -1; cerebro.puesto = -1; cerebro.errorHasta = 0; cerebro.moverEnBunkerEn = 0;
    cerebro.errorEn = Math.random() < AJUSTES_BOTS.probErrorHumano ? Date.now() / 1000 + azar(25, 95) : Infinity;
    // Armas: cargadores llenos y en la mano el arma que prefiere este bot
    const p = cerebro.player;
    cerebro.municion = { ak47: obtenerArmaServidor("ak47").magSize || 30, deagle: obtenerArmaServidor("deagle").magSize || 7 };
    cerebro.recargandoHasta = 0; cerebro.cambioHasta = 0;
    cerebro.arma = cerebro.perfil.principal;
    if (esRolHumano(p.role)) p.weapon = cerebro.arma;
    p.yaw = azar(-Math.PI, Math.PI);
    this.escribirPosicion(cerebro);
  } // Cerramos método reubicar

  // Abrimos método que se llama al empezar cada ronda: todos a un spawn y se sortean de nuevo los grupos de bunker
  reubicarTodos() {
    this.cupoRonda.clear();
    this.alertas.clear();
    for (const cerebro of this.bots.values()) this.reubicar(cerebro);
  } // Cerramos método reubicarTodos

  // Abrimos método: si el jugador es un bot, lo manda a un spawn (se usa al revivir)
  reubicarSiEsBot(player) {
    const c = this.cerebroDe(player);
    if (c) this.reubicar(c);
  } // Cerramos método reubicarSiEsBot

  // Abrimos método: una bala empuja al bot zombie hacia atrás (como le pasa a un jugador zombie)
  empujar(player, dx, dz) {
    const cerebro = this.cerebroDe(player);
    if (!cerebro || cerebro.arco) return;
    const largo = Math.hypot(dx, dz);
    if (largo < 1e-4) return;
    const fuerza = AJUSTES_BOTS.empujeBala * ((player.stats && player.stats.knockbackMult) || 1);
    cerebro.empujadoHasta = Date.now() / 1000 + 0.35;
    // El mundo del juego usa z = -y del mapa
    cerebro.est.vel[0] += (dx / largo) * fuerza;
    cerebro.est.vel[1] += (-dz / largo) * fuerza;
  } // Cerramos método empujar

  // Abrimos método: a un bot le pegaron → sabe de dónde vino (se da vuelta a buscar al que le disparó)
  alSerHerido(victima, atacante) {
    const c = this.cerebroDe(victima);
    if (!c || !atacante) return;
    c.memoria.set(atacante.id, { o: this.origenDe(atacante), t: Date.now() / 1000, visto: false });
  } // Cerramos método alSerHerido

  // Abrimos método: alguien disparó → los zombies que estén cerca lo oyen (con un poco de error)
  oirDisparo(tirador) {
    if (!tirador || !tirador.alive) return;
    const o = this.origenDe(tirador);
    const ahora = Date.now() / 1000;
    for (const c of this.bots.values()) {
      if (c.player === tirador || !c.player.alive || !esRolZombie(c.player.role)) continue;
      const yo = c.est.origen;
      if (Math.hypot(o[0] - yo[0], o[1] - yo[1], o[2] - yo[2]) > AJUSTES_BOTS.oidoDisparos) continue;
      const previo = c.memoria.get(tirador.id);
      if (previo && previo.visto && ahora - previo.t < 1) continue; // lo está viendo: no hace falta
      c.memoria.set(tirador.id, { o: [o[0] + azar(-90, 90), o[1] + azar(-90, 90), o[2]], t: ahora, visto: false });
    }
  } // Cerramos método oirDisparo

  // Abrimos método que copia la posición de la física al jugador (en coordenadas del juego, a la altura de los ojos)
  escribirPosicion(cerebro) {
    const nav = this.navegacion();
    const o = cerebro.est.origen;
    const ojos = cerebro.est.agachadoReal ? OJOS_AGACHADO : OJOS_PARADO;
    const p = cerebro.player;
    p.x = Number((o[0] * nav.escala).toFixed(2));
    p.y = Number(((o[2] + ojos) * nav.escala).toFixed(2));
    p.z = Number((-o[1] * nav.escala).toFixed(2));
    p.crouch = cerebro.est.agachadoReal;
    p.dirtyMove = true;
  } // Cerramos método escribirPosicion

  // Abrimos método: origen del casco (unidades) de cualquier jugador de la sala a partir de su posición del juego
  origenDe(jugador) {
    const nav = this.navegacion();
    const o = nav.desdeMundo(jugador.x, jugador.y, jugador.z);
    o[2] -= jugador.crouch ? OJOS_AGACHADO : OJOS_PARADO;
    return o;
  } // Cerramos método origenDe

  pies(cerebro) {
    return cerebro.est.origen[2] - (cerebro.est.agachadoReal ? 18 : 36);
  }

  nodoActual(cerebro) {
    const o = cerebro.est.origen;
    return this.navegacion().nodoCercano(o[0], o[1], this.pies(cerebro));
  }

  // Abrimos el método principal: se llama 20 veces por segundo desde el bucle de snapshots
  actualizar(dt) {
    if (this.bots.size === 0) return;
    const ahora = Date.now() / 1000;
    const jugando = this.sala.roundState === "PLAYING";
    // Abrimos bucle de bots
    for (const [socketFalso, cerebro] of this.bots) {
      const p = cerebro.player;
      if (!p.alive || p.role === ROLES.SPECTATOR) continue;
      try {
        if (jugando) this.percibir(cerebro, ahora);
        if (esRolZombie(p.role) && jugando) this.pensarZombie(socketFalso, cerebro, ahora);
        else this.pensarHumano(socketFalso, cerebro, ahora, jugando);
        this.mover(cerebro, dt, ahora);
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
    const mitadCampo = (AJUSTES_BOTS.campoVisionGrados / 2) * Math.PI / 180;
    let mejor = null;
    const candidatos = [];
    for (const otro of this.sala.players.values()) {
      if (otro === p || !otro.alive || otro.role === ROLES.SPECTATOR) continue;
      if (zombie ? !esRolHumano(otro.role) : !esRolZombie(otro.role)) continue;
      const o = this.origenDe(otro);
      const d = Math.hypot(o[0] - yo[0], o[1] - yo[1], o[2] - yo[2]);
      candidatos.push({ jugador: otro, o, d });
    }
    candidatos.sort((a, b) => a.d - b.d);
    // Abrimos bucle: revisamos a los 4 más cercanos
    for (const c of candidatos.slice(0, 4)) {
      if (c.d > 2400) break;
      const hx = c.o[0] - yo[0], hy = c.o[1] - yo[1];
      const h = Math.hypot(hx, hy) || 1;
      const dentroDelCampo = (hx * adelanteX + hy * adelanteY) / h >= Math.cos(mitadCampo);
      if (!dentroDelCampo && c.d > AJUSTES_BOTS.oidoCerca) continue;
      if (!nav.seVen(ojos, [c.o[0], c.o[1], c.o[2] + 8])) continue;
      cerebro.memoria.set(c.jugador.id, { o: c.o, t: ahora, visto: true });
      if (!cerebro.vistoDesde.has(c.jugador.id)) cerebro.vistoDesde.set(c.jugador.id, ahora);
      if (!mejor) mejor = c;
    } // Cerramos bucle de candidatos
    // Los que dejamos de ver empiezan de cero el tiempo de reacción
    for (const [id] of cerebro.vistoDesde) {
      const m = cerebro.memoria.get(id);
      if (!m || !m.visto || ahora - m.t > 0.6) cerebro.vistoDesde.delete(id);
    }
    // Olvidamos lo viejo
    for (const [id, m] of cerebro.memoria) if (ahora - m.t > AJUSTES_BOTS.memoriaSeg) cerebro.memoria.delete(id);
    cerebro.objetivo = mejor;
  } // Cerramos método percibir

  // Abrimos método: el recuerdo más reciente (visto u oído) de un enemigo
  recuerdoMasReciente(cerebro) {
    let mejor = null;
    for (const [id, m] of cerebro.memoria) if (!mejor || m.t > mejor.t) mejor = { id, ...m };
    return mejor;
  } // Cerramos método recuerdoMasReciente

  // Abrimos método: el bot gira la cabeza hacia un punto (con velocidad de giro limitada)
  mirarHacia(cerebro, o, dt, velocidadGiro = 9) {
    const yo = cerebro.est.origen;
    const fx = o[0] - yo[0], fy = o[1] - yo[1];
    const p = cerebro.player;
    const dif = angulo(Math.atan2(-fx, fy) - p.yaw);
    const maximo = velocidadGiro * dt;
    p.yaw = angulo(p.yaw + Math.max(-maximo, Math.min(maximo, dif)));
    p.pitch = Math.atan2(o[2] - yo[2], Math.max(1, Math.hypot(fx, fy))) * 0.9;
    return Math.abs(dif);
  } // Cerramos método mirarHacia

  // Abrimos método: arma el camino hasta un punto de la red (cada bot con su preferencia de ruta)
  irA(cerebro, destino, evitar = null) {
    const nav = this.navegacion();
    const desde = this.nodoActual(cerebro);
    cerebro.camino = nav.buscarCamino(desde, destino, { semilla: cerebro.perfil.semilla, ruido: cerebro.perfil.ruidoCamino, evitar }) || [];
    cerebro.nodoPrevio = desde;
    cerebro.saltoListoEn = 0;
  } // Cerramos método irA

  // === Bunkers ===
  elegirBunker(cerebro) {
    const nav = this.navegacion();
    const disponibles = nav.bunkers.slice(0, AJUSTES_BOTS.bunkersEnJuego).map((b, i) => i);
    if (!disponibles.length) return -1;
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
    const b = nav.bunkers[cerebro.bunker];
    const usados = new Set();
    for (const otro of this.bots.values()) if (otro !== cerebro && otro.bunker === cerebro.bunker) usados.add(otro.puesto);
    const libres = b.nodos.filter((n) => !usados.has(n));
    const lista = libres.length ? libres : b.nodos;
    return lista[Math.floor(Math.random() * lista.length)];
  } // Cerramos método elegirPuesto

  // === Humanos ===
  pensarHumano(socketFalso, cerebro, ahora, jugando) {
    const nav = this.navegacion();
    const objetivo = jugando ? cerebro.objetivo : null;
    cerebro.mirar = null;
    cerebro.giro = 9;
    cerebro.quieto = false;

    // --- A quién mira: al zombie que ve; si no, a donde vio/oyó uno; si no, a donde dispara su grupo; si no, vigila
    if (objetivo) {
      cerebro.mirar = [objetivo.o[0], objetivo.o[1], objetivo.o[2] + 10];
      this.manejarArmas(socketFalso, cerebro, objetivo, ahora);
      this.disparar(socketFalso, cerebro, objetivo, ahora);
    } else {
      this.manejarArmas(socketFalso, cerebro, null, ahora);
      const recuerdo = jugando ? this.recuerdoMasReciente(cerebro) : null;
      const alerta = cerebro.bunker >= 0 ? this.alertas.get(cerebro.bunker) : null;
      if (recuerdo && ahora - recuerdo.t < 2.5) {
        cerebro.mirar = [recuerdo.o[0], recuerdo.o[1], recuerdo.o[2] + 10];
        cerebro.giro = 5;
      } else if (alerta && ahora - alerta.t < 2 && ahora - alerta.t > cerebro.perfil.reaccion * 0.6) {
        // Un compañero está tirando: se da vuelta a ver qué pasa (con su propio retraso)
        cerebro.mirar = alerta.o;
        cerebro.giro = 6;
      }
    }

    // Abrimos condicional: elegir bunker al empezar
    if (cerebro.bunker < 0) {
      cerebro.bunker = this.elegirBunker(cerebro);
      if (cerebro.bunker < 0) return;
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
      if (ahora < cerebro.errorHasta) return;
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
      // Vigilancia: cada uno barre su propio sector a su ritmo (no miran todos al mismo lado)
      if (!cerebro.mirar) {
        if (ahora >= cerebro.cambiarMiradaEn) {
          cerebro.cambiarMiradaEn = ahora + azar(1.2, 4);
          cerebro.miradaObjetivo = cerebro.miradaLibre + azar(-1.3, 1.3);
        }
        cerebro.miradaLibre += Math.max(-0.05, Math.min(0.05, angulo(cerebro.miradaObjetivo - cerebro.miradaLibre) * 0.1));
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
    cerebro.balasRafaga = 0;
    this.sala.broadcast({ type: "weapon_switch", id: p.id, weapon: id, slot: arma.slot }, socketFalso);
  } // Cerramos método cambiarArma

  // Abrimos método: decide cuándo sacar la Desert, cuándo volver al AK y cuándo recargar
  manejarArmas(socketFalso, cerebro, objetivo, ahora) {
    const p = cerebro.player;
    if (!p.stats || !p.stats.hasWeapon || ahora < cerebro.cambioHasta || ahora < cerebro.recargandoHasta) return;
    const principal = cerebro.perfil.principal;
    const otra = principal === "ak47" ? "deagle" : "ak47";
    // Abrimos condicional: peleando
    if (objetivo) {
      const vida = objetivo.jugador.hp / Math.max(1, (objetivo.jugador.stats && objetivo.jugador.stats.maxHp) || objetivo.jugador.hp);
      // Rematar con la Desert a un zombie que ya casi cae
      if (cerebro.perfil.rematador && cerebro.arma === "ak47" && vida < 0.22 && objetivo.d < 1000 && cerebro.municion.deagle > 0) {
        this.cambiarArma(socketFalso, cerebro, "deagle", ahora);
        cerebro.volverPrincipalEn = ahora + azar(3, 6);
        return;
      }
      // Se quedó sin balas con el zombie encima: cambia en vez de recargar
      if (cerebro.municion[cerebro.arma] <= 0 && objetivo.d < 600 && cerebro.municion[cerebro.arma === "ak47" ? "deagle" : "ak47"] > 0) {
        this.cambiarArma(socketFalso, cerebro, cerebro.arma === "ak47" ? "deagle" : "ak47", ahora);
        cerebro.volverPrincipalEn = ahora + azar(4, 8);
        return;
      }
      if (cerebro.municion[cerebro.arma] <= 0) this.recargar(socketFalso, cerebro, ahora);
      return;
    } // Cerramos condicional de pelea
    // Tranquilo: vuelve a su arma preferida y recarga lo que gastó
    if (cerebro.arma !== principal && ahora >= cerebro.volverPrincipalEn) {
      this.cambiarArma(socketFalso, cerebro, principal, ahora);
      return;
    }
    const lleno = obtenerArmaServidor(cerebro.arma).magSize || 30;
    if (cerebro.municion[cerebro.arma] < lleno * azar(0.4, 0.7)) this.recargar(socketFalso, cerebro, ahora);
    // La otra arma también se recarga "sola" con el tiempo (como si la hubiera recargado antes)
    if (cerebro.municion[otra] <= 0 && Math.random() < 0.01) cerebro.municion[otra] = obtenerArmaServidor(otra).magSize || 7;
  } // Cerramos método manejarArmas

  recargar(socketFalso, cerebro, ahora) {
    const arma = obtenerArmaServidor(cerebro.arma);
    if ((cerebro.municion[cerebro.arma] || 0) >= (arma.magSize || 30)) return;
    cerebro.recargandoHasta = ahora + (arma.reloadTime || 2.4) * azar(1, 1.1);
    cerebro.municion[cerebro.arma] = arma.magSize || 30;
    this.sala.broadcast({ type: "weapon_reload", id: cerebro.player.id, weapon: arma.id }, socketFalso);
  }

  // Abrimos método de disparo de un bot humano
  disparar(socketFalso, cerebro, enemigo, ahora) {
    const p = cerebro.player;
    if (!p.stats || !p.stats.hasWeapon) return;
    if (ahora < cerebro.recargandoHasta || ahora < cerebro.cambioHasta) return;
    if ((cerebro.municion[cerebro.arma] || 0) <= 0) return;
    // Reflejos propios: cada bot tarda distinto en reaccionar desde que lo vio
    const desde = cerebro.vistoDesde.get(enemigo.jugador.id);
    if (desde === undefined || ahora - desde < cerebro.perfil.reaccion) return;
    if (ahora < cerebro.proximoDisparo) return;
    if (cerebro.desvioMirada > 0.3) return;

    const arma = obtenerArmaServidor(cerebro.arma);
    cerebro.municion[cerebro.arma]--;
    cerebro.balasRafaga++;
    const esPistola = arma.id === "deagle";
    // Cadencia "humana": nadie aprieta al ritmo perfecto del arma; con la Desert aún menos
    cerebro.proximoDisparo = ahora + (arma.fireRate || 0.1) * cerebro.perfil.gatillo * (esPistola ? azar(1.3, 2.3) : azar(1, 1.3));
    if (!esPistola && cerebro.balasRafaga >= cerebro.largoRafaga) {
      cerebro.balasRafaga = 0;
      cerebro.largoRafaga = entero(cerebro.perfil.rafaga[0], cerebro.perfil.rafaga[1]);
      cerebro.proximoDisparo = ahora + azar(0.2, 0.75);
    }

    this.sala.broadcast({ type: "weapon_fire", id: p.id, weapon: arma.id }, socketFalso);
    this.oirDisparo(p);
    if (cerebro.bunker >= 0) this.alertas.set(cerebro.bunker, { o: [enemigo.o[0], enemigo.o[1], enemigo.o[2] + 10], t: ahora });

    const t = Math.min(1, enemigo.d / 2000);
    let prob = (AJUSTES_BOTS.punteriaCerca + (AJUSTES_BOTS.punteriaLejos - AJUSTES_BOTS.punteriaCerca) * t) * cerebro.perfil.punteria;
    if (esPistola) prob *= 1.15;
    if (cerebro.balasRafaga > 4) prob *= 0.8; // el retroceso abre la ráfaga
    if (!cerebro.quieto) prob *= 0.7;
    // Abrimos condicional: la bala pega
    if (Math.random() < prob) {
      const yo = cerebro.est.origen;
      const largo = Math.max(1, enemigo.d);
      this.sala.procesarImpactoBala(socketFalso, p, {
        targetId: enemigo.jugador.id,
        isHeadshot: Math.random() < AJUSTES_BOTS.probCabeza * (esPistola ? 1.4 : 1),
        dx: (enemigo.o[0] - yo[0]) / largo,
        dy: 0,
        dz: -(enemigo.o[1] - yo[1]) / largo
      });
    } // Cerramos condicional de bala que pega
  } // Cerramos método disparar

  // === Zombies y Nemesis ===
  pensarZombie(socketFalso, cerebro, ahora) {
    const nav = this.navegacion();
    cerebro.mirar = null;
    cerebro.giro = 9;
    cerebro.directo = null;
    cerebro.quieto = false;
    cerebro.bunker = -1;
    const yo = cerebro.est.origen;
    const presa = cerebro.objetivo;

    // Otros zombies: evitamos sus caminos para rodear en vez de ir en fila
    const evitar = new Set();
    for (const otro of this.bots.values()) {
      if (otro === cerebro || !esRolZombie(otro.player.role) || !otro.player.alive) continue;
      for (const n of otro.camino.slice(0, 25)) evitar.add(n);
    }

    // Abrimos condicional: ve a un humano
    if (presa) {
      const difAltura = presa.o[2] - yo[2];
      const horizontal = Math.hypot(presa.o[0] - yo[0], presa.o[1] - yo[1]);
      cerebro.mirar = [presa.o[0], presa.o[1], presa.o[2] + 10];
      if (horizontal < 260 && Math.abs(difAltura) < 20 && !cerebro.arco && this.rectaSegura(cerebro, presa.o)) cerebro.directo = presa.o;
      // Zarpazo
      if (horizontal < AJUSTES_BOTS.alcanceGarra && Math.abs(difAltura) < 56 && ahora >= cerebro.proximaGarra) {
        const p = cerebro.player;
        cerebro.proximaGarra = ahora + (p.role === ROLES.NEMESIS ? AJUSTES_BOTS.pausaGarraNemesisSeg : AJUSTES_BOTS.pausaGarraSeg) * azar(0.85, 1.35);
        const pega = Math.random() < AJUSTES_BOTS.aciertoGarra;
        this.sala.broadcast({ type: "zombie_swing", id: p.id, enAire: !pega }, socketFalso);
        if (pega) this.sala.procesarGarra(socketFalso, p, { targetId: presa.jugador.id });
      }
      if (!cerebro.directo && !cerebro.arco && (ahora >= cerebro.repensarEn || cerebro.camino.length === 0)) {
        // De lejos no van todos al mismo punto: cada uno apunta a un lugar cercano distinto
        const dispersion = horizontal > 450 ? 140 : 0;
        const hasta = nav.nodoCercano(presa.o[0] + azar(-dispersion, dispersion), presa.o[1] + azar(-dispersion, dispersion), presa.o[2] - (presa.jugador.crouch ? 18 : 36));
        this.irA(cerebro, hasta, evitar);
        cerebro.repensarEn = ahora + azar(0.6, 1.2);
      }
      return;
    } // Cerramos condicional de presa visible

    // Abrimos condicional: no ve a nadie → va a donde vio/oyó por última vez, o sigue el "olfato"
    const recuerdo = this.recuerdoMasReciente(cerebro);
    let pista = recuerdo ? recuerdo.o : cerebro.pista;
    if (!recuerdo && ahora >= cerebro.olfatoEn) {
      cerebro.olfatoEn = ahora + entre(AJUSTES_BOTS.olfatoSeg);
      const humanos = [...this.sala.players.values()].filter((j) => j.alive && esRolHumano(j.role));
      if (humanos.length) {
        // Sigue el rastro del mismo humano y cada vez lo "huele" con más precisión
        let elegido = humanos.find((j) => j.id === cerebro.rastroId);
        if (!elegido) { elegido = humanos[Math.floor(Math.random() * humanos.length)]; cerebro.rastroId = elegido.id; cerebro.errorRastro = AJUSTES_BOTS.errorOlfato; }
        cerebro.errorRastro = Math.max(40, (cerebro.errorRastro || AJUSTES_BOTS.errorOlfato) * 0.6);
        cerebro.olfatoEn = ahora + entre(AJUSTES_BOTS.olfatoSeg) * 0.6;
        const h = this.origenDe(elegido);
        const e = cerebro.errorRastro;
        cerebro.pista = [h[0] + azar(-e, e), h[1] + azar(-e, e), h[2]];
        pista = cerebro.pista;
        cerebro.repensarEn = 0;
      }
    }
    // Abrimos condicional: llegó a la pista y no hay nadie → la descarta
    if (pista && Math.hypot(pista[0] - yo[0], pista[1] - yo[1]) < 70) {
      if (recuerdo) cerebro.memoria.delete(recuerdo.id);
      cerebro.pista = null;
      pista = null;
    }
    if (!cerebro.arco && (ahora >= cerebro.repensarEn || cerebro.camino.length === 0)) {
      if (pista) this.irA(cerebro, nav.nodoCercano(pista[0], pista[1], pista[2] - 36), evitar);
      else if (cerebro.camino.length === 0) this.irA(cerebro, Math.floor(Math.random() * nav.cantidad), evitar);
      cerebro.repensarEn = ahora + azar(0.8, 1.6);
    }
  } // Cerramos método pensarZombie

  // Abrimos método: ¿puede ir en línea recta? (sin paredes en el medio y con piso todo el trayecto)
  rectaSegura(cerebro, destino) {
    const nav = this.navegacion();
    const yo = cerebro.est.origen;
    const casco = cerebro.est.agachadoReal ? 3 : 1;
    const tr = nav.col.trazar(casco, yo, [destino[0], destino[1], yo[2]]);
    if (tr.fraccion < 0.98 && Math.hypot(tr.fin[0] - destino[0], tr.fin[1] - destino[1]) > 40) return false;
    const largo = Math.hypot(destino[0] - yo[0], destino[1] - yo[1]);
    const pasos = Math.max(1, Math.ceil(largo / 16));
    for (let i = 1; i <= pasos; i++) {
      const t = i / pasos;
      const p = [yo[0] + (destino[0] - yo[0]) * t, yo[1] + (destino[1] - yo[1]) * t, yo[2]];
      const abajo = nav.col.trazar(casco, p, [p[0], p[1], p[2] - 28]);
      if (abajo.fraccion >= 1 || abajo.todoSolido) return false;
    }
    return true;
  } // Cerramos método rectaSegura

  // === Movimiento ===
  // Abrimos método: avanza por la red a la velocidad del rol (caminando, agachado, subiendo escaleras o saltando)
  seguirCamino(cerebro, dt, ahora) {
    const nav = this.navegacion();
    const est = cerebro.est;
    const o = est.origen;
    const p = cerebro.player;
    const perfil = cerebro.perfil;
    const velocidad = 250 * ((p.stats && p.stats.speedMult) || 1) * perfil.velocidad;
    let restante = velocidad * dt;
    let mirarA = null;
    let movido = false;
    while (restante > 0.01 && cerebro.camino.length) {
      const sig = cerebro.camino[0];
      const tipo = nav.tipoTramo(cerebro.nodoPrevio, sig);
      const agachado = tipo === 2 || nav.esAgachado(sig) || (cerebro.nodoPrevio >= 0 && nav.esAgachado(cerebro.nodoPrevio));
      const destino = nav.punto(sig);
      const piesDestino = destino[2];
      destino[2] += (agachado ? 18 : 36) + 1;
      const caida = this.pies(cerebro) - piesDestino;
      // Abrimos condicional: tramo de salto (o una caída grande) → parábola, con su duda y su posible error
      if (tipo === 1 || (caida > 40 && Math.hypot(destino[0] - o[0], destino[1] - o[1]) > 8)) {
        if (tipo === 1) {
          if (!cerebro.saltoListoEn) cerebro.saltoListoEn = ahora + azar(0.02, 0.4) * perfil.duda;
          if (ahora < cerebro.saltoListoEn) { mirarA = destino; break; }
        }
        cerebro.saltoListoEn = 0;
        const largo = Math.hypot(destino[0] - o[0], destino[1] - o[1]);
        const subida = Math.max(0, destino[2] - o[2]);
        const torpeza = esRolZombie(p.role) ? perfil.torpezaZ : perfil.torpezaH;
        cerebro.arco = {
          desde: o.slice(), hasta: nav.centroNodo(sig), nodo: sig, t: 0,
          duracion: (tipo === 1 ? Math.min(0.85, Math.max(0.38, largo / 260 + 0.18)) : Math.min(0.9, Math.max(0.3, Math.sqrt(2 * caida / 800) + largo / 500))) * perfil.ritmoSalto * azar(0.95, 1.08),
          alto: tipo === 1 ? subida + azar(16, 36) : 6, agachado: nav.esAgachado(sig),
          // Si erra el salto, a mitad de camino lo suelta la física y se cae
          falla: tipo === 1 && !nav.esAgachado(sig) && Math.random() < torpeza ? azar(0.45, 0.7) : 0
        };
        break;
      } // Cerramos condicional de salto
      if (!agachado && est.agachadoReal && !nav.col.hayLugar(1, [o[0], o[1], o[2] + 18])) return false;
      if (agachado && !est.agachadoReal) o[2] -= 18;
      if (!agachado && est.agachadoReal) o[2] += 18;
      est.agachadoReal = est.agachado = agachado;
      // Carril propio: en el piso cada uno se corre un poco del centro del camino
      if (!agachado && piesDestino <= nav.pisoPrincipal + 8 && cerebro.camino.length > 1) {
        const dx0 = destino[0] - o[0], dy0 = destino[1] - o[1], l0 = Math.hypot(dx0, dy0) || 1;
        const corrido = [destino[0] + (-dy0 / l0) * perfil.carril, destino[1] + (dx0 / l0) * perfil.carril, destino[2]];
        if (nav.col.hayLugar(1, corrido)) { destino[0] = corrido[0]; destino[1] = corrido[1]; }
      }
      const factor = agachado ? 0.45 : 1;
      const dx = destino[0] - o[0], dy = destino[1] - o[1], dz = destino[2] - o[2];
      const d = Math.hypot(dx, dy, dz);
      mirarA = destino;
      const llega = d <= restante * factor;
      const k = llega ? 1 : restante * factor / d;
      const nuevo = [o[0] + dx * k, o[1] + dy * k, o[2] + dz * k];
      if (!nav.col.hayLugar(agachado ? 3 : 1, nuevo)) {
        if (movido) break;
        return false;
      }
      o[0] = nuevo[0]; o[1] = nuevo[1]; o[2] = nuevo[2];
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
    cerebro.ultimaPos = o.slice();
    if (cerebro.mirar) cerebro.desvioMirada = this.mirarHacia(cerebro, cerebro.mirar, dt, cerebro.giro);
    else if (mirarA) { this.mirarHacia(cerebro, [mirarA[0], mirarA[1], o[2]], dt); p.pitch *= 0.5; }
    this.escribirPosicion(cerebro);
    return true;
  } // Cerramos método seguirCamino

  mover(cerebro, dt, ahora) {
    const nav = this.navegacion();
    const est = cerebro.est;
    const o = est.origen;
    const p = cerebro.player;

    // --- Salto en curso: parábola del punto A al punto B (o se cae si lo erró)
    if (cerebro.arco) {
      const a = cerebro.arco;
      a.t += dt;
      const f = Math.min(1, a.t / a.duracion);
      const nx = a.desde[0] + (a.hasta[0] - a.desde[0]) * f;
      const ny = a.desde[1] + (a.hasta[1] - a.desde[1]) * f;
      const nz = a.desde[2] + (a.hasta[2] - a.desde[2]) * f + a.alto * 4 * f * (1 - f);
      // Abrimos condicional: salto errado (o algo en el medio) → lo sigue la física y cae donde caiga
      if (a.falla && f >= a.falla) {
        const largo = Math.hypot(a.hasta[0] - a.desde[0], a.hasta[1] - a.desde[1]) || 1;
        const rapidez = largo / a.duracion * azar(0.35, 0.6);
        est.vel[0] = (a.hasta[0] - a.desde[0]) / largo * rapidez;
        est.vel[1] = (a.hasta[1] - a.desde[1]) / largo * rapidez;
        est.vel[2] = azar(-60, 40);
        est.enSuelo = false;
        // Si parado no entra (techo bajo), cae agachado
        const entraParado = nav.col.hayLugar(1, o);
        est.agachadoReal = est.agachado = !entraParado;
        cerebro.arco = null;
        cerebro.camino = [];
        cerebro.repensarEn = 0;
        if (a.falla) console.log(`[BOT] ${p.name} erró un salto`);
      } else {
        o[0] = nx; o[1] = ny; o[2] = nz;
        est.agachadoReal = a.agachado && f > 0.4;
        if (f >= 1) {
          o[0] = a.hasta[0]; o[1] = a.hasta[1]; o[2] = a.hasta[2];
          est.vel[0] = est.vel[1] = est.vel[2] = 0;
          est.enSuelo = true; est.agachado = a.agachado; est.agachadoReal = a.agachado;
          cerebro.nodoPrevio = a.nodo;
          if (cerebro.camino[0] === a.nodo) cerebro.camino.shift();
          cerebro.arco = null;
          cerebro.atascadoSeg = 0;
        }
        this.mirarHacia(cerebro, [a.hasta[0], a.hasta[1], a.hasta[2]], dt);
        this.escribirPosicion(cerebro);
        return;
      }
    }

    // --- Siguiendo el camino sobre los tramos verificados de la red
    const empujado = ahora < (cerebro.empujadoHasta || 0) || !est.enSuelo;
    if (!cerebro.directo && !cerebro.quieto && !empujado && cerebro.camino.length) {
      if (this.seguirCamino(cerebro, dt, ahora)) return;
    }

    let dirX = 0, dirY = 0, adelante = 0, saltar = false, subir = false, agachar = false;
    if (cerebro.directo) {
      dirX = cerebro.directo[0] - o[0]; dirY = cerebro.directo[1] - o[1];
      adelante = 1;
      cerebro.camino = [];
    } else if (cerebro.camino.length && !cerebro.quieto) {
      const siguiente = cerebro.camino[0];
      const q = nav.punto(siguiente);
      dirX = q[0] - o[0]; dirY = q[1] - o[1];
      adelante = 1;
      subir = q[2] > this.pies(cerebro) + 4;
      agachar = nav.esAgachado(siguiente) || (cerebro.nodoPrevio >= 0 && nav.esAgachado(cerebro.nodoPrevio));
      if (Math.hypot(dirX, dirY) < 18 && Math.abs(q[2] - this.pies(cerebro)) < 30) cerebro.nodoPrevio = cerebro.camino.shift();
    }
    if (cerebro.quieto && cerebro.puesto >= 0 && nav.esAgachado(cerebro.puesto)) agachar = true;

    const largo = Math.hypot(dirX, dirY);
    if (largo > 0.001) { dirX /= largo; dirY /= largo; } else { adelante = 0; }

    // Detector de atascos (solo en el modo con física)
    if (ahora >= cerebro.revisarAtascoEn) {
      const movido = Math.hypot(o[0] - cerebro.ultimaPos[0], o[1] - cerebro.ultimaPos[1], o[2] - cerebro.ultimaPos[2]);
      cerebro.atascadoSeg = (adelante && movido < 10) ? cerebro.atascadoSeg + 0.6 : 0;
      cerebro.ultimaPos = o.slice();
      cerebro.revisarAtascoEn = ahora + 0.6;
      if (cerebro.atascadoSeg >= 1.2) cerebro.saltarAhora = true;
      if (cerebro.atascadoSeg >= 2.4) { cerebro.camino = []; cerebro.repensarEn = 0; cerebro.directo = null; }
      if (cerebro.atascadoSeg >= 6) {
        const n = this.nodoActual(cerebro);
        const c = nav.centroNodo(n);
        o[0] = c[0]; o[1] = c[1]; o[2] = c[2]; est.vel[0] = est.vel[1] = est.vel[2] = 0;
        est.agachadoReal = est.agachado = nav.esAgachado(n);
        cerebro.atascadoSeg = 0;
      }
    }
    if (cerebro.saltarAhora && est.enSuelo && !agachar) { saltar = true; cerebro.saltarAhora = false; }
    if (saltar && est.enSuelo) cerebro.enSalto = true;

    if (cerebro.mirar) cerebro.desvioMirada = this.mirarHacia(cerebro, cerebro.mirar, dt, cerebro.giro || 9);
    else if (adelante) { this.mirarHacia(cerebro, [o[0] + dirX * 100, o[1] + dirY * 100, o[2]], dt); p.pitch *= 0.5; }

    const stats = p.stats || {};
    for (let i = 0; i < 2; i++) {
      simularMovimientoCS(nav.col, est, {
        adelante, lado: 0, dirX, dirY,
        saltar: saltar && i === 0,
        agachar: agachar || (!est.enSuelo && cerebro.enSalto),
        caminar: false,
        multVelocidad: (stats.speedMult || 1) * cerebro.perfil.velocidad,
        multGravedad: stats.gravityMult || 1,
        mirandoArriba: subir
      }, dt / 2);
    }
    if (est.enSuelo) cerebro.enSalto = false;
    if (o[2] < -4000) this.reubicar(cerebro);
    this.escribirPosicion(cerebro);
  } // Cerramos método mover
} // Cerramos la clase GestorBotsZP
