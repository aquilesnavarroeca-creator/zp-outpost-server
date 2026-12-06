// server/src/bots/cerebro-bots.js — Bots del servidor: juegan como Humanos, Zombies o Nemesis igual que un jugador
// Cada bot es un jugador más de la sala (mismo objeto player) con un "socket" falso que no envía nada.
// Se mueven con la misma física de CS 1.6 que el cliente y siguen la red de caminos del mapa
// (caminando, agachados o saltando). Los humanos van a los bunkers y se agrupan; los zombies los rodean buscando camino.
import { ROLES, esRolZombie, esRolHumano, obtenerArmaServidor } from "../config.js";
import { simularMovimientoCS } from "./colision-bsp.js";
import { crearNavegacionBots } from "./navegacion.js";
import { DATOS_MAPA_ZM_FOX } from "./mapa-zm_fox.js";

// === INICIO: Ajustes de los bots ===
// Abrimos el contenedor objeto AJUSTES_BOTS (podés tocar estos valores para hacerlos más fáciles o difíciles)
export const AJUSTES_BOTS = {
  nombres: ["[BOT] Carroña", "[BOT] Fénix", "[BOT] Rastrojo", "[BOT] Vigía", "[BOT] Ceniza", "[BOT] Tifón", "[BOT] Cuervo", "[BOT] Óxido",
    "[BOT] Brasa", "[BOT] Niebla"],
  // --- Humanos
  reaccionSeg: 0.45,          // tiempo que tardan en empezar a disparar después de ver a un zombie
  punteriaCerca: 0.62,        // probabilidad de acertar una bala a quemarropa
  punteriaLejos: 0.16,        // probabilidad de acertar a 2000 unidades
  probCabeza: 0.12,           // de las balas que pegan, cuántas son a la cabeza
  rafagaMin: 5, rafagaMax: 11, pausaRafagaSeg: [0.25, 0.6],
  distanciaVision: 2200,      // hasta dónde miran (unidades)
  bunkersEnJuego: 6,          // entre cuántos de los mejores bunkers se reparten
  grupoMin: 2, grupoMax: 3,   // cuántos humanos se juntan en cada bunker
  probErrorHumano: 0.35,      // probabilidad por ronda de que un humano salga del bunker "por error"
  errorDuracionSeg: [5, 11],  // cuánto anda afuera antes de volver
  // --- Zombies
  alcanceGarra: 64,           // distancia a la que tiran el zarpazo (unidades)
  pausaGarraSeg: 0.85, pausaGarraNemesisSeg: 0.7,
  aciertoGarra: 0.8,
  empujeBala: 190             // empuje de cada bala recibida (u/s, multiplicado por el knockback del rol)
}; // Cerramos el contenedor objeto AJUSTES_BOTS
// === FIN: Ajustes de los bots ===

const OJOS_PARADO = 17;   // los ojos están 17 unidades arriba del centro del casco parado (53 desde los pies)
const OJOS_AGACHADO = 12; // agachado: 30 desde los pies, centro a 18
const azar = (a, b) => a + Math.random() * (b - a);
const entero = (a, b) => Math.floor(azar(a, b + 1));

// Abrimos la clase que maneja a todos los bots de una sala
export class GestorBotsZP {
  // Abrimos el constructor
  constructor(sala) {
    this.sala = sala;
    this.nav = null;
    this.bots = new Map(); // socketFalso -> cerebro
    this.cupoRonda = new Map(); // bunker -> cuántos humanos van a juntarse ahí esta ronda
  } // Cerramos el constructor

  // Abrimos método: la navegación se arma la primera vez que se necesita
  navegacion() {
    if (!this.nav) this.nav = crearNavegacionBots(DATOS_MAPA_ZM_FOX);
    return this.nav;
  } // Cerramos método navegacion

  cantidad() {
    return this.bots.size;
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
        player,
        est: { origen: [0, 0, 0], vel: [0, 0, 0], enSuelo: false, agachado: false, agachadoReal: false },
        camino: [], nodoPrevio: -1, repensarEn: 0, arco: null,
        objetivoId: null, vistoDesde: 0, revisarVistaEn: 0, veObjetivo: false, desvioMirada: 0,
        proximoDisparo: 0, balasRafaga: 0, municion: 0, recargandoHasta: 0,
        proximaGarra: 0,
        bunker: -1, puesto: -1, moverEnBunkerEn: 0, errorEn: Infinity, errorHasta: 0,
        ultimaPos: [0, 0, 0], revisarAtascoEn: 0, atascadoSeg: 0, saltarAhora: false, enSalto: false,
        miradaLibre: azar(-Math.PI, Math.PI)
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
    cerebro.municion = 0; cerebro.recargandoHasta = 0; cerebro.objetivoId = null;
    cerebro.bunker = -1; cerebro.puesto = -1; cerebro.errorHasta = 0; cerebro.moverEnBunkerEn = 0;
    // Algunos humanos van a cometer un "error humano" esta ronda: salir del bunker un rato
    cerebro.errorEn = Math.random() < AJUSTES_BOTS.probErrorHumano ? Date.now() / 1000 + azar(25, 95) : Infinity;
    cerebro.player.yaw = azar(-Math.PI, Math.PI);
    this.escribirPosicion(cerebro);
  } // Cerramos método reubicar

  // Abrimos método que se llama al empezar cada ronda: todos a un spawn y se sortean de nuevo los grupos de bunker
  reubicarTodos() {
    this.cupoRonda.clear();
    for (const cerebro of this.bots.values()) this.reubicar(cerebro);
  } // Cerramos método reubicarTodos

  // Abrimos método: si el jugador es un bot, lo manda a un spawn (se usa al revivir)
  reubicarSiEsBot(player) {
    for (const cerebro of this.bots.values()) {
      if (cerebro.player === player) { this.reubicar(cerebro); return; }
    }
  } // Cerramos método reubicarSiEsBot

  // Abrimos método: una bala empuja al bot zombie hacia atrás (como le pasa a un jugador zombie)
  empujar(player, dx, dz) {
    for (const cerebro of this.bots.values()) {
      if (cerebro.player !== player || cerebro.arco) continue;
      const largo = Math.hypot(dx, dz);
      if (largo < 1e-4) return;
      const fuerza = AJUSTES_BOTS.empujeBala * ((player.stats && player.stats.knockbackMult) || 1);
      // El mundo del juego usa z = -y del mapa
      cerebro.empujadoHasta = Date.now() / 1000 + 0.35;
      cerebro.est.vel[0] += (dx / largo) * fuerza;
      cerebro.est.vel[1] += (-dz / largo) * fuerza;
      return;
    }
  } // Cerramos método empujar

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

  // Altura de los pies del bot (para buscar su punto de la red)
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
        if (esRolZombie(p.role) && jugando) this.pensarZombie(socketFalso, cerebro, ahora);
        else this.pensarHumano(socketFalso, cerebro, ahora, jugando);
        this.mover(cerebro, dt, ahora);
      } catch (e) {
        console.error("[BOT ERROR]", (e && e.stack) || e);
      }
    } // Cerramos bucle de bots
  } // Cerramos método actualizar

  // Abrimos método: lista de enemigos vivos del bot con su distancia y origen
  enemigos(cerebro) {
    const p = cerebro.player;
    const zombie = esRolZombie(p.role);
    const yo = cerebro.est.origen;
    const lista = [];
    // Abrimos bucle sobre la sala
    for (const otro of this.sala.players.values()) {
      if (otro === p || !otro.alive || otro.role === ROLES.SPECTATOR) continue;
      const esEnemigo = zombie ? esRolHumano(otro.role) : esRolZombie(otro.role);
      if (!esEnemigo) continue;
      const o = this.origenDe(otro);
      lista.push({ jugador: otro, o, d: Math.hypot(o[0] - yo[0], o[1] - yo[1], (o[2] - yo[2]) * 1.5) });
    } // Cerramos bucle sobre la sala
    lista.sort((a, b) => a.d - b.d);
    return lista;
  } // Cerramos método enemigos

  // Abrimos método: ¿el bot ve a este enemigo? (se revisa 4 veces por segundo para no gastar CPU)
  revisarVista(cerebro, enemigo, ahora) {
    if (ahora < cerebro.revisarVistaEn && cerebro.objetivoId === enemigo.jugador.id) return cerebro.veObjetivo;
    const nav = this.navegacion();
    const yo = cerebro.est.origen;
    const ojos = [yo[0], yo[1], yo[2] + (cerebro.est.agachadoReal ? OJOS_AGACHADO : OJOS_PARADO)];
    const pecho = [enemigo.o[0], enemigo.o[1], enemigo.o[2] + 8];
    const ve = enemigo.d < AJUSTES_BOTS.distanciaVision && nav.seVen(ojos, pecho);
    // Abrimos condicional: si cambió el objetivo o lo acaba de ver, arranca el tiempo de reacción
    if (cerebro.objetivoId !== enemigo.jugador.id || (ve && !cerebro.veObjetivo)) cerebro.vistoDesde = ahora;
    cerebro.objetivoId = enemigo.jugador.id;
    cerebro.veObjetivo = ve;
    cerebro.revisarVistaEn = ahora + 0.25;
    return ve;
  } // Cerramos método revisarVista

  // Abrimos método: el bot gira la cabeza hacia un punto (con velocidad de giro limitada)
  mirarHacia(cerebro, o, dt) {
    const yo = cerebro.est.origen;
    const fx = o[0] - yo[0], fy = o[1] - yo[1];
    const objetivoYaw = Math.atan2(-fx, fy);
    const p = cerebro.player;
    let dif = objetivoYaw - p.yaw;
    while (dif > Math.PI) dif -= Math.PI * 2;
    while (dif < -Math.PI) dif += Math.PI * 2;
    const maximo = 9 * dt;
    p.yaw += Math.max(-maximo, Math.min(maximo, dif));
    const horizontal = Math.hypot(fx, fy);
    p.pitch = Math.atan2(o[2] - yo[2], Math.max(1, horizontal)) * 0.9;
    return Math.abs(dif);
  } // Cerramos método mirarHacia

  // Abrimos método: arma el camino hasta un punto de la red
  irA(cerebro, destino) {
    const nav = this.navegacion();
    const desde = this.nodoActual(cerebro);
    cerebro.camino = nav.buscarCamino(desde, destino) || [];
    cerebro.nodoPrevio = desde;
  } // Cerramos método irA

  // === Bunkers ===
  // Abrimos método: elige el bunker del humano (primero completa grupos ya empezados, después abre uno nuevo)
  elegirBunker(cerebro) {
    const nav = this.navegacion();
    const disponibles = nav.bunkers.slice(0, AJUSTES_BOTS.bunkersEnJuego).map((b, i) => i);
    if (!disponibles.length) return -1;
    // Cuántos humanos van a cada bunker ahora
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
    // 1) un grupo empezado que todavía tenga lugar
    const empezados = disponibles.filter((i) => (ocupacion.get(i) || 0) > 0 && (ocupacion.get(i) || 0) < cupo(i));
    if (empezados.length) return empezados[Math.floor(Math.random() * empezados.length)];
    // 2) un bunker vacío (preferimos el más cercano entre tres al azar, así no cruzan todo el mapa)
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

  // Abrimos método: elige un lugar libre dentro del bunker (que no esté ocupado por otro bot del grupo)
  elegirPuesto(cerebro) {
    const nav = this.navegacion();
    const b = nav.bunkers[cerebro.bunker];
    const usados = new Set();
    for (const otro of this.bots.values()) if (otro !== cerebro && otro.bunker === cerebro.bunker) usados.add(otro.puesto);
    const libres = b.nodos.filter((n) => !usados.has(n));
    const lista = libres.length ? libres : b.nodos;
    return lista[Math.floor(Math.random() * lista.length)];
  } // Cerramos método elegirPuesto

  // === Humanos (también antes de la infección) ===
  pensarHumano(socketFalso, cerebro, ahora, jugando) {
    const nav = this.navegacion();
    const enemigos = jugando ? this.enemigos(cerebro) : [];
    const masCerca = enemigos[0] || null;
    cerebro.mirar = null;
    cerebro.quieto = false;

    // Abrimos condicional: si ve a un zombie, apunta y dispara (esté donde esté)
    if (masCerca && this.revisarVista(cerebro, masCerca, ahora)) {
      cerebro.mirar = [masCerca.o[0], masCerca.o[1], masCerca.o[2] + 10];
      this.disparar(socketFalso, cerebro, masCerca, ahora);
    } // Cerramos condicional de vista

    // Abrimos condicional: elegir bunker al empezar
    if (cerebro.bunker < 0) {
      cerebro.bunker = this.elegirBunker(cerebro);
      if (cerebro.bunker < 0) return;
      cerebro.puesto = this.elegirPuesto(cerebro);
      this.irA(cerebro, cerebro.puesto);
      cerebro.repensarEn = ahora + 3;
    } // Cerramos condicional de elección de bunker

    // --- "Error humano": sale del bunker un rato (y a veces lo infectan por eso)
    if (jugando && ahora >= cerebro.errorEn) {
      cerebro.errorEn = Infinity;
      cerebro.errorHasta = ahora + azar(AJUSTES_BOTS.errorDuracionSeg[0], AJUSTES_BOTS.errorDuracionSeg[1]);
      const yo = cerebro.est.origen;
      // Un lugar del piso no muy lejos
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
    // Abrimos condicional: mientras dura el error, anda afuera; al terminar vuelve a su puesto
    if (cerebro.errorHasta > 0) {
      if (ahora < cerebro.errorHasta) return;
      cerebro.errorHasta = 0;
      this.irA(cerebro, cerebro.puesto);
      cerebro.repensarEn = ahora + 3;
      return;
    } // Cerramos condicional de error

    // --- En camino o en el bunker
    const puesto = nav.punto(cerebro.puesto);
    const o = cerebro.est.origen;
    const llego = Math.hypot(puesto[0] - o[0], puesto[1] - o[1]) < 24 && Math.abs(puesto[2] - this.pies(cerebro)) < 30;
    // Abrimos condicional: ya llegó → se queda quieto cuidando la entrada
    if (llego) {
      cerebro.camino = [];
      cerebro.quieto = true;
      // De vez en cuando se acomoda en otro lugar del mismo bunker
      if (cerebro.moverEnBunkerEn === 0) {
        cerebro.moverEnBunkerEn = ahora + azar(7, 15);
      } else if (ahora >= cerebro.moverEnBunkerEn) {
        cerebro.moverEnBunkerEn = ahora + azar(7, 15);
        if (Math.random() < 0.5) {
          cerebro.puesto = this.elegirPuesto(cerebro);
          this.irA(cerebro, cerebro.puesto);
          cerebro.quieto = false;
        }
      }
      // Si no hay a quién disparar, mira hacia el zombie más cercano (aunque no lo vea) o vigila alrededor
      if (!cerebro.mirar) {
        if (masCerca) cerebro.mirar = [masCerca.o[0], masCerca.o[1], masCerca.o[2] + 10];
        else {
          cerebro.miradaLibre += azar(-0.02, 0.05);
          cerebro.mirar = [o[0] - Math.sin(cerebro.miradaLibre) * 200, o[1] + Math.cos(cerebro.miradaLibre) * 200, o[2]];
        }
      }
      return;
    } // Cerramos condicional de llegada
    // Abrimos condicional: si se perdió el camino, lo recalcula
    if (cerebro.camino.length === 0 || ahora >= cerebro.repensarEn) {
      this.irA(cerebro, cerebro.puesto);
      cerebro.repensarEn = ahora + 3;
    } // Cerramos condicional de recalcular
  } // Cerramos método pensarHumano

  // Abrimos método de disparo de un bot humano
  disparar(socketFalso, cerebro, enemigo, ahora) {
    const p = cerebro.player;
    if (!p.stats || !p.stats.hasWeapon) return;
    const arma = obtenerArmaServidor(p.weapon);
    // Abrimos condicional: recargando
    if (ahora < cerebro.recargandoHasta) return;
    if (cerebro.municion <= 0) {
      // Abrimos condicional: el primer cargador viene lleno; después recarga con animación
      if (cerebro.recargandoHasta === 0) {
        cerebro.municion = arma.magSize || 30;
      } else {
        cerebro.recargandoHasta = ahora + (arma.reloadTime || 2.4);
        cerebro.municion = arma.magSize || 30;
        this.sala.broadcast({ type: "weapon_reload", id: p.id, weapon: arma.id }, socketFalso);
        return;
      }
    } // Cerramos condicional de cargador vacío
    if (ahora - cerebro.vistoDesde < AJUSTES_BOTS.reaccionSeg) return;
    if (ahora < cerebro.proximoDisparo) return;
    // Abrimos condicional: no disparamos mientras todavía está girando hacia el objetivo
    if (cerebro.desvioMirada > 0.35) return;

    cerebro.municion--;
    if (cerebro.municion <= 0) cerebro.recargandoHasta = 1; // marca: la próxima vez recarga
    cerebro.balasRafaga++;
    cerebro.proximoDisparo = ahora + (arma.fireRate || 0.1);
    // Abrimos condicional: fin de ráfaga
    if (cerebro.balasRafaga >= azar(AJUSTES_BOTS.rafagaMin, AJUSTES_BOTS.rafagaMax)) {
      cerebro.balasRafaga = 0;
      cerebro.proximoDisparo = ahora + azar(AJUSTES_BOTS.pausaRafagaSeg[0], AJUSTES_BOTS.pausaRafagaSeg[1]);
    } // Cerramos condicional de fin de ráfaga

    this.sala.broadcast({ type: "weapon_fire", id: p.id, weapon: arma.id }, socketFalso);

    const t = Math.min(1, enemigo.d / 2000);
    let prob = AJUSTES_BOTS.punteriaCerca + (AJUSTES_BOTS.punteriaLejos - AJUSTES_BOTS.punteriaCerca) * t;
    if (Math.hypot(cerebro.est.vel[0], cerebro.est.vel[1]) > 120) prob *= 0.75;
    // Abrimos condicional: la bala pega
    if (Math.random() < prob) {
      const yo = cerebro.est.origen;
      const largo = Math.max(1, enemigo.d);
      this.sala.procesarImpactoBala(socketFalso, p, {
        targetId: enemigo.jugador.id,
        isHeadshot: Math.random() < AJUSTES_BOTS.probCabeza,
        // Dirección de la bala en coordenadas del juego (para el empuje)
        dx: (enemigo.o[0] - yo[0]) / largo,
        dy: 0,
        dz: -(enemigo.o[1] - yo[1]) / largo
      });
    } // Cerramos condicional de bala que pega
  } // Cerramos método disparar

  // === Zombies y Nemesis ===
  pensarZombie(socketFalso, cerebro, ahora) {
    const nav = this.navegacion();
    const enemigos = this.enemigos(cerebro);
    cerebro.mirar = null;
    cerebro.directo = null;
    cerebro.quieto = false;
    cerebro.bunker = -1;
    const presa = enemigos[0];
    // Abrimos condicional: no queda nadie para cazar → pasea
    if (!presa) {
      if (cerebro.camino.length === 0) this.irA(cerebro, Math.floor(Math.random() * nav.cantidad));
      return;
    } // Cerramos condicional sin presa

    const yo = cerebro.est.origen;
    const ve = this.revisarVista(cerebro, presa, ahora);
    const difAltura = presa.o[2] - yo[2];
    const horizontal = Math.hypot(presa.o[0] - yo[0], presa.o[1] - yo[1]);
    // Abrimos condicional: va derecho SOLO si está cerca, a la misma altura y no hay nada en el medio
    if (ve && horizontal < 260 && Math.abs(difAltura) < 20 && !cerebro.arco) {
      if (this.rectaSegura(cerebro, presa.o)) cerebro.directo = presa.o;
    } // Cerramos condicional de ataque directo
    if (ve) cerebro.mirar = [presa.o[0], presa.o[1], presa.o[2] + 10];

    // Abrimos condicional: zarpazo
    if (ve && horizontal < AJUSTES_BOTS.alcanceGarra && Math.abs(difAltura) < 56 && ahora >= cerebro.proximaGarra) {
      const p = cerebro.player;
      cerebro.proximaGarra = ahora + (p.role === ROLES.NEMESIS ? AJUSTES_BOTS.pausaGarraNemesisSeg : AJUSTES_BOTS.pausaGarraSeg) * azar(0.9, 1.2);
      const pega = Math.random() < AJUSTES_BOTS.aciertoGarra;
      this.sala.broadcast({ type: "zombie_swing", id: p.id, enAire: !pega }, socketFalso);
      if (pega) this.sala.procesarGarra(socketFalso, p, { targetId: presa.jugador.id });
    } // Cerramos condicional de zarpazo

    // Abrimos condicional: recalculamos el camino hacia la presa (rodeando obstáculos por la red)
    if (!cerebro.directo && !cerebro.arco && (ahora >= cerebro.repensarEn || cerebro.camino.length === 0)) {
      const hasta = nav.nodoCercano(presa.o[0], presa.o[1], presa.o[2] - (presa.jugador.crouch ? 18 : 36));
      this.irA(cerebro, hasta);
      cerebro.repensarEn = ahora + azar(0.5, 0.8);
    } // Cerramos condicional de recalcular camino
  } // Cerramos método pensarZombie

  // Abrimos método: ¿puede ir en línea recta? (sin paredes en el medio y con piso todo el trayecto: no se tira de cornisas)
  rectaSegura(cerebro, destino) {
    const nav = this.navegacion();
    const yo = cerebro.est.origen;
    const casco = cerebro.est.agachadoReal ? 3 : 1;
    const tr = nav.col.trazar(casco, yo, [destino[0], destino[1], yo[2]]);
    if (tr.fraccion < 0.98 && Math.hypot(tr.fin[0] - destino[0], tr.fin[1] - destino[1]) > 40) return false;
    const largo = Math.hypot(destino[0] - yo[0], destino[1] - yo[1]);
    const pasos = Math.max(1, Math.ceil(largo / 16));
    // Abrimos bucle: cada 16 unidades tiene que haber piso a menos de un escalón y medio
    for (let i = 1; i <= pasos; i++) {
      const t = i / pasos;
      const p = [yo[0] + (destino[0] - yo[0]) * t, yo[1] + (destino[1] - yo[1]) * t, yo[2]];
      const abajo = nav.col.trazar(casco, p, [p[0], p[1], p[2] - 28]);
      if (abajo.fraccion >= 1 || abajo.todoSolido) return false;
    } // Cerramos bucle de piso
    return true;
  } // Cerramos método rectaSegura

  // === Movimiento ===
  // Abrimos método: avanza por la red a la velocidad del rol (caminando, agachado, subiendo escaleras o saltando)
  seguirCamino(cerebro, dt) {
    const nav = this.navegacion();
    const est = cerebro.est;
    const o = est.origen;
    const p = cerebro.player;
    const velocidad = 250 * ((p.stats && p.stats.speedMult) || 1);
    let restante = velocidad * dt;
    let mirarA = null;
    let movido = false;
    // Abrimos bucle: consumimos la distancia de este tick tramo por tramo
    while (restante > 0.01 && cerebro.camino.length) {
      const sig = cerebro.camino[0];
      const tipo = nav.tipoTramo(cerebro.nodoPrevio, sig);
      const agachado = tipo === 2 || nav.esAgachado(sig) || (cerebro.nodoPrevio >= 0 && nav.esAgachado(cerebro.nodoPrevio));
      const destino = nav.punto(sig);
      destino[2] += (agachado ? 18 : 36) + 1;
      const piesAhora = this.pies(cerebro);
      const caida = piesAhora - nav.punto(sig)[2];
      // Abrimos condicional: tramo de salto (o una caída grande) → parábola
      if (tipo === 1 || (caida > 40 && Math.hypot(destino[0] - o[0], destino[1] - o[1]) > 8)) {
        const largo = Math.hypot(destino[0] - o[0], destino[1] - o[1]);
        const subida = Math.max(0, destino[2] - o[2]);
        cerebro.arco = {
          desde: o.slice(), hasta: nav.centroNodo(sig), nodo: sig, t: 0,
          duracion: tipo === 1 ? Math.min(0.85, Math.max(0.38, largo / 260 + 0.18)) : Math.min(0.9, Math.max(0.3, Math.sqrt(2 * caida / 800) + largo / 500)),
          alto: tipo === 1 ? subida + 24 : 6, agachado: nav.esAgachado(sig)
        };
        break;
      } // Cerramos condicional de salto
      // Para pararse tiene que haber lugar arriba (si no, sigue agachado)
      if (!agachado && est.agachadoReal && !nav.col.hayLugar(1, [o[0], o[1], o[2] + 18])) return false;
      if (agachado && !est.agachadoReal) o[2] -= 18;
      if (!agachado && est.agachadoReal) o[2] += 18;
      est.agachadoReal = est.agachado = agachado;
      const factor = agachado ? 0.45 : 1;
      const dx = destino[0] - o[0], dy = destino[1] - o[1], dz = destino[2] - o[2];
      const d = Math.hypot(dx, dy, dz);
      mirarA = destino;
      // Abrimos condicional: llegamos al punto o avanzamos lo que da el tick
      const llega = d <= restante * factor;
      const k = llega ? 1 : restante * factor / d;
      const nuevo = [o[0] + dx * k, o[1] + dy * k, o[2] + dz * k];
      // Abrimos condicional: si la línea recta corta una esquina, dejamos que la física lo resuelva
      if (!nav.col.hayLugar(agachado ? 3 : 1, nuevo)) {
        if (movido) break;
        return false;
      } // Cerramos condicional de esquina
      o[0] = nuevo[0]; o[1] = nuevo[1]; o[2] = nuevo[2];
      movido = true;
      if (llega) {
        restante -= d / factor;
        cerebro.nodoPrevio = cerebro.camino.shift();
      } else {
        restante = 0;
      } // Cerramos condicional de avance
    } // Cerramos bucle de tramos
    est.vel[0] = est.vel[1] = est.vel[2] = 0;
    est.enSuelo = true;
    cerebro.atascadoSeg = 0;
    cerebro.ultimaPos = o.slice();
    // Mirada: al objetivo si pelea, si no hacia donde camina
    if (cerebro.mirar) cerebro.desvioMirada = this.mirarHacia(cerebro, cerebro.mirar, dt);
    else if (mirarA) { this.mirarHacia(cerebro, [mirarA[0], mirarA[1], o[2]], dt); p.pitch *= 0.5; }
    this.escribirPosicion(cerebro);
    return true;
  } // Cerramos método seguirCamino

  mover(cerebro, dt, ahora) {
    const nav = this.navegacion();
    const est = cerebro.est;
    const o = est.origen;
    const p = cerebro.player;

    // --- Salto en curso (tramo de salto de la red): lo hacemos como una parábola del punto A al punto B
    if (cerebro.arco) {
      const a = cerebro.arco;
      a.t += dt;
      const f = Math.min(1, a.t / a.duracion);
      o[0] = a.desde[0] + (a.hasta[0] - a.desde[0]) * f;
      o[1] = a.desde[1] + (a.hasta[1] - a.desde[1]) * f;
      o[2] = a.desde[2] + (a.hasta[2] - a.desde[2]) * f + a.alto * 4 * f * (1 - f);
      est.agachadoReal = a.agachado && f > 0.4;
      // Abrimos condicional: aterrizó
      if (f >= 1) {
        o[0] = a.hasta[0]; o[1] = a.hasta[1]; o[2] = a.hasta[2];
        est.vel[0] = est.vel[1] = est.vel[2] = 0;
        est.enSuelo = true; est.agachado = a.agachado; est.agachadoReal = a.agachado;
        cerebro.nodoPrevio = a.nodo;
        if (cerebro.camino[0] === a.nodo) cerebro.camino.shift();
        cerebro.arco = null;
        cerebro.atascadoSeg = 0;
      } // Cerramos condicional de aterrizaje
      this.mirarHacia(cerebro, [a.hasta[0], a.hasta[1], a.hasta[2]], dt);
      this.escribirPosicion(cerebro);
      return;
    } // Cerramos condicional de salto en curso

    // --- Siguiendo el camino: avanzamos sobre los tramos ya verificados de la red (no se cae de cornisas ni se traba)
    const empujado = ahora < (cerebro.empujadoHasta || 0) || !est.enSuelo;
    if (!cerebro.directo && !cerebro.quieto && !empujado && cerebro.camino.length) {
      if (this.seguirCamino(cerebro, dt)) return;
      // Si el atajo en línea recta toca una esquina, ese tick lo resuelve la física (se desliza por la pared)
    } // Cerramos condicional de camino

    let dirX = 0, dirY = 0, adelante = 0, saltar = false, subir = false, agachar = false;

    // Abrimos condicional: ir directo a la presa (con la física de CS: el empuje de las balas lo frena)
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
      // Abrimos condicional: si ya llegó con la física, pasa al siguiente punto
      if (Math.hypot(dirX, dirY) < 18 && Math.abs(q[2] - this.pies(cerebro)) < 30) cerebro.nodoPrevio = cerebro.camino.shift();
    } // Cerramos condicional de dirección
    // Quieto en un puesto agachado: se queda agachado
    if (cerebro.quieto && cerebro.puesto >= 0 && nav.esAgachado(cerebro.puesto)) agachar = true;

    const largo = Math.hypot(dirX, dirY);
    if (largo > 0.001) { dirX /= largo; dirY /= largo; } else { adelante = 0; }

    // Detector de atascos: si casi no avanzó en 0,6 s, salta; si sigue trabado, recalcula; muy trabado, lo destrabamos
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
        o[0] = c[0]; o[1] = c[1]; o[2] = c[2] + 1; est.vel[0] = est.vel[1] = est.vel[2] = 0;
        est.agachadoReal = est.agachado = nav.esAgachado(n);
        cerebro.atascadoSeg = 0;
      }
    }
    if (cerebro.saltarAhora && est.enSuelo && !agachar) { saltar = true; cerebro.saltarAhora = false; }
    if (saltar && est.enSuelo) cerebro.enSalto = true;

    // Mirada: al objetivo si pelea o vigila, si no hacia donde camina
    if (cerebro.mirar) cerebro.desvioMirada = this.mirarHacia(cerebro, cerebro.mirar, dt);
    else if (adelante) { this.mirarHacia(cerebro, [o[0] + dirX * 100, o[1] + dirY * 100, o[2]], dt); p.pitch *= 0.5; }

    const stats = p.stats || {};
    // Dos pasos de física por tick (25 ms cada uno), igual que se verificó la red de caminos
    const pasos = 2;
    for (let i = 0; i < pasos; i++) {
      simularMovimientoCS(nav.col, est, {
        adelante, lado: 0, dirX, dirY,
        saltar: saltar && i === 0,
        agachar: agachar || (!est.enSuelo && cerebro.enSalto),
        caminar: false,
        multVelocidad: stats.speedMult || 1,
        multGravedad: stats.gravityMult || 1,
        mirandoArriba: subir
      }, dt / pasos);
    }
    // Al tocar el piso termina el salto (el salto agachado es solo en el aire)
    if (est.enSuelo) cerebro.enSalto = false;
    // Abrimos condicional: si se cayó del mapa, vuelve a un spawn
    if (o[2] < -4000) this.reubicar(cerebro);
    this.escribirPosicion(cerebro);
  } // Cerramos método mover
} // Cerramos la clase GestorBotsZP
