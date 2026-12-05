// server/src/bots/cerebro-bots.js — Bots del servidor: juegan como Humanos, Zombies o Nemesis igual que un jugador
// Cada bot es un jugador más de la sala (mismo objeto player) con un "socket" falso que no envía nada.
// Se mueven con la misma física de CS 1.6 que el cliente y siguen la red de caminos del mapa.
import { ROLES, esRolZombie, esRolHumano, obtenerArmaServidor } from "../config.js";
import { CVARS_MOVIMIENTO_CS, simularMovimientoCS } from "./colision-bsp.js";
import { crearNavegacionBots } from "./navegacion.js";
import { DATOS_MAPA_ZM_FOX } from "./mapa-zm_fox.js";

// === INICIO: Ajustes de los bots ===
// Abrimos el contenedor objeto AJUSTES_BOTS (podés tocar estos valores para hacerlos más fáciles o difíciles)
export const AJUSTES_BOTS = {
  nombres: ["[BOT] Carroña", "[BOT] Fénix", "[BOT] Rastrojo", "[BOT] Vigía", "[BOT] Ceniza", "[BOT] Tifón"],
  reaccionSeg: 0.45,          // tiempo que tardan en empezar a disparar después de ver a un zombie
  punteriaCerca: 0.62,        // probabilidad de acertar una bala a quemarropa
  punteriaLejos: 0.16,        // probabilidad de acertar a 2000 unidades
  probCabeza: 0.12,           // de las balas que pegan, cuántas son a la cabeza
  rafagaMin: 5, rafagaMax: 11, pausaRafagaSeg: [0.25, 0.6],
  distanciaHuida: 900,        // los humanos escapan si hay un zombie más cerca que esto (unidades)
  distanciaVision: 2200,      // hasta dónde miran (unidades)
  alcanceGarra: 64,           // distancia a la que los zombies tiran el zarpazo (unidades)
  pausaGarraSeg: 0.85, pausaGarraNemesisSeg: 0.7,
  aciertoGarra: 0.8,
  empujeBala: 190             // empuje de cada bala recibida (u/s, multiplicado por el knockback del rol)
}; // Cerramos el contenedor objeto AJUSTES_BOTS
// === FIN: Ajustes de los bots ===

const OJOS_PARADO = 17;   // los ojos están 17 unidades arriba del centro del casco parado (53 desde los pies)
const OJOS_AGACHADO = 12; // agachado: 30 desde los pies, centro a 18
const azar = (a, b) => a + Math.random() * (b - a);

// Abrimos la clase que maneja a todos los bots de una sala
export class GestorBotsZP {
  // Abrimos el constructor
  constructor(sala) {
    this.sala = sala;
    this.nav = null;
    this.bots = new Map(); // socketFalso -> cerebro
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
        camino: [], nodoPrevio: -1, repensarEn: 0, destinoFijo: -1,
        objetivoId: null, vistoDesde: 0, revisarVistaEn: 0, veObjetivo: false,
        proximoDisparo: 0, balasRafaga: 0, municion: 0, recargandoHasta: 0,
        proximaGarra: 0,
        ultimaPos: [0, 0, 0], revisarAtascoEn: 0, atascadoSeg: 0, saltarAhora: false,
        lado: Math.random() < 0.5 ? 1 : -1, cambiarLadoEn: 0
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

  esBot(socket) {
    return Boolean(socket && socket.esBot);
  }

  // Abrimos método: pone al bot en un spawn al azar del mapa (inicio de ronda o respawn de zombie)
  reubicar(cerebro) {
    const nav = this.navegacion();
    const nodo = nav.spawns[Math.floor(Math.random() * nav.spawns.length)];
    const p = nav.punto(nodo);
    const e = cerebro.est;
    e.origen[0] = p[0] + azar(-6, 6); e.origen[1] = p[1] + azar(-6, 6); e.origen[2] = p[2] + 1;
    e.vel[0] = e.vel[1] = e.vel[2] = 0;
    e.enSuelo = false; e.agachado = false; e.agachadoReal = false;
    cerebro.camino = []; cerebro.nodoPrevio = nodo; cerebro.repensarEn = 0; cerebro.destinoFijo = -1;
    cerebro.municion = 0; cerebro.recargandoHasta = 0; cerebro.objetivoId = null;
    cerebro.player.yaw = azar(-Math.PI, Math.PI);
    this.escribirPosicion(cerebro);
  } // Cerramos método reubicar

  reubicarTodos() {
    for (const cerebro of this.bots.values()) this.reubicar(cerebro);
  }

  // Abrimos método: si el jugador es un bot, lo manda a un spawn (se usa al revivir)
  reubicarSiEsBot(player) {
    for (const cerebro of this.bots.values()) {
      if (cerebro.player === player) { this.reubicar(cerebro); return; }
    }
  } // Cerramos método reubicarSiEsBot

  // Abrimos método: una bala empuja al bot zombie hacia atrás (como le pasa a un jugador zombie)
  empujar(player, dx, dz) {
    for (const cerebro of this.bots.values()) {
      if (cerebro.player !== player) continue;
      const largo = Math.hypot(dx, dz);
      if (largo < 1e-4) return;
      const fuerza = AJUSTES_BOTS.empujeBala * ((player.stats && player.stats.knockbackMult) || 1);
      // El mundo del juego usa z = -y del mapa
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

  // === Humanos (también antes de la infección) ===
  pensarHumano(socketFalso, cerebro, ahora, jugando) {
    const p = cerebro.player;
    const nav = this.navegacion();
    const enemigos = jugando ? this.enemigos(cerebro) : [];
    const masCerca = enemigos[0] || null;
    cerebro.modo = "pasear";
    cerebro.mirar = null;

    // Abrimos condicional: hay un zombie cerca → escapar y disparar
    if (masCerca) {
      const ve = this.revisarVista(cerebro, masCerca, ahora);
      if (masCerca.d < AJUSTES_BOTS.distanciaHuida) cerebro.modo = "huir";
      // Abrimos condicional: lo ve → apunta y dispara
      if (ve) {
        cerebro.mirar = [masCerca.o[0], masCerca.o[1], masCerca.o[2] + 10];
        this.disparar(socketFalso, cerebro, masCerca, ahora);
      } // Cerramos condicional de vista
    } // Cerramos condicional de zombie cerca

    // Abrimos condicional: elegir a dónde ir
    if (ahora >= cerebro.repensarEn || cerebro.camino.length === 0) {
      const desde = nav.nodoCercano(cerebro.est.origen[0], cerebro.est.origen[1], cerebro.est.origen[2]);
      let destino = -1;
      // Abrimos condicional: huyendo buscamos el lugar más lejos de los zombies entre varios al azar
      if (cerebro.modo === "huir") {
        let mejor = -Infinity;
        for (let i = 0; i < 28; i++) {
          const n = Math.floor(Math.random() * nav.cantidad);
          const q = nav.punto(n);
          let minimo = Infinity;
          for (const e of enemigos) minimo = Math.min(minimo, Math.hypot(q[0] - e.o[0], q[1] - e.o[1]));
          // Preferimos no cruzar por al lado del zombie: castigamos destinos "detrás" de él
          const yo = cerebro.est.origen;
          const puntaje = minimo - Math.hypot(q[0] - yo[0], q[1] - yo[1]) * 0.25;
          if (puntaje > mejor) { mejor = puntaje; destino = n; }
        }
        cerebro.repensarEn = ahora + azar(1.2, 2.0);
      } else {
        destino = Math.floor(Math.random() * nav.cantidad);
        cerebro.repensarEn = ahora + azar(4, 9);
      } // Cerramos condicional de destino
      const camino = nav.buscarCamino(desde, destino);
      cerebro.camino = camino || [];
      cerebro.nodoPrevio = desde;
    } // Cerramos condicional de elegir destino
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
    const cadencia = arma.fireRate || 0.1;
    cerebro.proximoDisparo = ahora + cadencia;
    // Abrimos condicional: fin de ráfaga
    if (cerebro.balasRafaga >= azar(AJUSTES_BOTS.rafagaMin, AJUSTES_BOTS.rafagaMax)) {
      cerebro.balasRafaga = 0;
      cerebro.proximoDisparo = ahora + azar(AJUSTES_BOTS.pausaRafagaSeg[0], AJUSTES_BOTS.pausaRafagaSeg[1]);
    } // Cerramos condicional de fin de ráfaga

    this.sala.broadcast({ type: "weapon_fire", id: p.id, weapon: arma.id }, socketFalso);

    const t = Math.min(1, enemigo.d / 2000);
    let prob = AJUSTES_BOTS.punteriaCerca + (AJUSTES_BOTS.punteriaLejos - AJUSTES_BOTS.punteriaCerca) * t;
    if (Math.hypot(cerebro.est.vel[0], cerebro.est.vel[1]) > 120) prob *= 0.8;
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
    cerebro.modo = "cazar";
    cerebro.mirar = null;
    cerebro.directo = null;
    const presa = enemigos[0];
    // Abrimos condicional: no queda nadie para cazar → pasea
    if (!presa) {
      if (cerebro.camino.length === 0) {
        const desde = nav.nodoCercano(cerebro.est.origen[0], cerebro.est.origen[1], cerebro.est.origen[2]);
        cerebro.camino = nav.buscarCamino(desde, Math.floor(Math.random() * nav.cantidad)) || [];
        cerebro.nodoPrevio = desde;
      }
      return;
    } // Cerramos condicional sin presa

    const yo = cerebro.est.origen;
    const ve = this.revisarVista(cerebro, presa, ahora);
    const difAltura = Math.abs(presa.o[2] - yo[2]);
    // Abrimos condicional: si lo ve y está cerca y a la misma altura, va derecho hacia él
    if (ve && presa.d < 420 && difAltura < 40) {
      cerebro.directo = presa.o;
      cerebro.mirar = [presa.o[0], presa.o[1], presa.o[2] + 10];
    } // Cerramos condicional de ataque directo

    // Abrimos condicional: zarpazo
    const horizontal = Math.hypot(presa.o[0] - yo[0], presa.o[1] - yo[1]);
    if (ve && horizontal < AJUSTES_BOTS.alcanceGarra && difAltura < 56 && ahora >= cerebro.proximaGarra) {
      const p = cerebro.player;
      cerebro.proximaGarra = ahora + (p.role === ROLES.NEMESIS ? AJUSTES_BOTS.pausaGarraNemesisSeg : AJUSTES_BOTS.pausaGarraSeg) * azar(0.9, 1.2);
      const pega = Math.random() < AJUSTES_BOTS.aciertoGarra;
      this.sala.broadcast({ type: "zombie_swing", id: p.id, enAire: !pega }, socketFalso);
      if (pega) this.sala.procesarGarra(socketFalso, p, { targetId: presa.jugador.id });
    } // Cerramos condicional de zarpazo

    // Abrimos condicional: recalculamos el camino hacia la presa
    if (!cerebro.directo && (ahora >= cerebro.repensarEn || cerebro.camino.length === 0)) {
      const desde = nav.nodoCercano(yo[0], yo[1], yo[2]);
      const hasta = nav.nodoCercano(presa.o[0], presa.o[1], presa.o[2]);
      cerebro.camino = nav.buscarCamino(desde, hasta) || [];
      cerebro.nodoPrevio = desde;
      cerebro.repensarEn = ahora + azar(0.5, 0.8);
    } // Cerramos condicional de recalcular camino
  } // Cerramos método pensarZombie

  // === Movimiento con la física de CS ===
  mover(cerebro, dt, ahora) {
    const nav = this.navegacion();
    const est = cerebro.est;
    const o = est.origen;
    const p = cerebro.player;
    let dirX = 0, dirY = 0, adelante = 0, saltar = false, subir = false;

    // Abrimos condicional: ir directo a un punto o seguir el camino
    if (cerebro.directo) {
      dirX = cerebro.directo[0] - o[0]; dirY = cerebro.directo[1] - o[1];
      adelante = 1;
      cerebro.camino = [];
    } else if (cerebro.camino.length) {
      // Avanzamos los puntos que ya alcanzamos
      while (cerebro.camino.length) {
        const q = nav.punto(cerebro.camino[0]);
        if (Math.hypot(q[0] - o[0], q[1] - o[1]) < 22 && Math.abs(q[2] - o[2]) < 40) {
          cerebro.nodoPrevio = cerebro.camino.shift();
        } else break;
      }
      // Abrimos condicional: todavía queda camino
      if (cerebro.camino.length) {
        const siguiente = cerebro.camino[0];
        const q = nav.punto(siguiente);
        dirX = q[0] - o[0]; dirY = q[1] - o[1];
        adelante = 1;
        subir = q[2] > o[2] + 4;
        // Abrimos condicional: tramo que se salta
        if (cerebro.nodoPrevio >= 0 && nav.tramoConSalto(cerebro.nodoPrevio, siguiente) && Math.hypot(dirX, dirY) < 56) saltar = true;
      } // Cerramos condicional de camino restante
    } // Cerramos condicional de dirección

    // Abrimos condicional: humanos que pelean se mueven de costado (strafe) para que sea más difícil alcanzarlos
    if (cerebro.mirar && esRolHumano(p.role)) {
      if (ahora >= cerebro.cambiarLadoEn) { cerebro.lado = -cerebro.lado; cerebro.cambiarLadoEn = ahora + azar(0.5, 1.3); }
      const yo = o;
      const ax = cerebro.mirar[0] - yo[0], ay = cerebro.mirar[1] - yo[1];
      const largo = Math.hypot(ax, ay) || 1;
      // Mezcla del camino (huida) con un paso al costado
      dirX = dirX * 0.7 + (ay / largo) * cerebro.lado * 120;
      dirY = dirY * 0.7 + (-ax / largo) * cerebro.lado * 120;
      adelante = 1;
    } // Cerramos condicional de strafe

    const largo = Math.hypot(dirX, dirY);
    if (largo > 0.001) { dirX /= largo; dirY /= largo; } else { adelante = 0; }

    // Detector de atascos: si casi no avanzó en 0,6 s, salta; si sigue trabado, recalcula; muy trabado, lo destrabamos
    if (ahora >= cerebro.revisarAtascoEn) {
      const movido = Math.hypot(o[0] - cerebro.ultimaPos[0], o[1] - cerebro.ultimaPos[1], o[2] - cerebro.ultimaPos[2]);
      cerebro.atascadoSeg = (adelante && movido < 10) ? cerebro.atascadoSeg + 0.6 : 0;
      cerebro.ultimaPos = o.slice();
      cerebro.revisarAtascoEn = ahora + 0.6;
      if (cerebro.atascadoSeg >= 0.6) cerebro.saltarAhora = true;
      if (cerebro.atascadoSeg >= 2.4) { cerebro.camino = []; cerebro.repensarEn = 0; cerebro.directo = null; }
      if (cerebro.atascadoSeg >= 6) {
        const n = nav.nodoCercano(o[0], o[1], o[2]);
        const q = nav.punto(n);
        o[0] = q[0]; o[1] = q[1]; o[2] = q[2] + 1; est.vel[0] = est.vel[1] = est.vel[2] = 0;
        cerebro.atascadoSeg = 0;
      }
    }
    if (cerebro.saltarAhora && est.enSuelo) { saltar = true; cerebro.saltarAhora = false; }
    if (saltar && est.enSuelo) cerebro.enSalto = true;

    // Mirada: al objetivo si pelea, si no hacia donde camina
    if (cerebro.mirar) cerebro.desvioMirada = this.mirarHacia(cerebro, cerebro.mirar, dt);
    else if (adelante) { this.mirarHacia(cerebro, [o[0] + dirX * 100, o[1] + dirY * 100, o[2]], dt); p.pitch *= 0.5; }

    const stats = p.stats || {};
    // Dos pasos de física por tick (25 ms cada uno), igual que se verificó la red de caminos
    const pasos = 2;
    for (let i = 0; i < pasos; i++) {
      simularMovimientoCS(nav.col, est, {
        adelante, lado: 0, dirX, dirY,
        saltar: saltar && i === 0,
        agachar: !est.enSuelo && cerebro.enSalto,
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

// Guardamos la referencia para que nadie se olvide que la velocidad base sale de las cvars de CS
export const VELOCIDAD_BASE_BOTS = CVARS_MOVIMIENTO_CS.velocidadMax;
