// src/granadas.js — Granadas del servidor: vuelo con la colisión real del mapa, explosión y quemaduras
// El servidor es la autoridad: el cliente solo avisa "la tiré desde acá hacia allá" y el resto se calcula acá.
// Todo trabaja en UNIDADES DE GOLDSRC (Z arriba, 1 u = 2,5 cm); para hablar con los clientes se pasa al mundo del juego.

import { ROLES, esRolZombie, esRolHumano, obtenerArmaServidor, CONFIG_GRANADAS } from "./config.js";

// Abrimos el contenedor objeto con los valores fijos de la simulación
const FISICA_GRANADA = {
  gravedadMundo: 800,     // sv_gravity de CS
  subpasos: 2,            // pasos de simulación por tick de 50 ms (cada uno de 25 ms)
  separacionPared: 0.5,   // al chocar se aleja apenas de la superficie para no quedar adentro
  velocidadQuieta: 20,    // por debajo de esto, apoyada en el piso, deja de rodar
  friccionPiso: 0.8,      // cuánto conserva de su velocidad horizontal al rebotar en el piso
  roceRodando: 2.5,       // freno por segundo mientras rueda apoyada en el piso (si no, rueda cientos de unidades)
  pasoQuemaduraSeg: 0.25, // cada cuánto se aplica el daño del fuego
  maxDistanciaOrigen: 3.0 // el origen que manda el cliente tiene que estar a menos de 3 m de sus ojos
}; // Cerramos el contenedor objeto FISICA_GRANADA

// Abrimos la clase GestorGranadas: una por sala
export class GestorGranadas {
  // Abrimos el constructor
  constructor(sala) {
    this.sala = sala;
    this.enVuelo = new Map(); // id de granada → granada
    this.siguienteId = 1;
    this.acumuladoQuemadura = 0;
  } // Cerramos el constructor

  // Abrimos método: colisión y navegación del mapa (las mismas que usan los bots)
  navegacion() {
    return this.sala.bots.navegacion();
  } // Cerramos método navegacion

  // Abrimos método: socket de un jugador (para avisos personales y recompensas); null si ya no está
  socketDe(jugador) {
    // Abrimos bucle sobre la sala
    for (const [socket, p] of this.sala.players.entries()) {
      if (p === jugador) return socket;
    } // Cerramos bucle de búsqueda
    return null;
  } // Cerramos método socketDe

  // Abrimos método: le avisa a un jugador cuántas granadas tiene
  avisarCantidad(jugador) {
    const socket = this.socketDe(jugador);
    if (!socket) return;
    // Abrimos el contenedor objeto paqueteCantidad
    const paqueteCantidad = {
      type: "grenade_count",
      count: jugador.granadas || 0
    }; // Cerramos el contenedor objeto paqueteCantidad
    socket.send(JSON.stringify(paqueteCantidad));
  } // Cerramos método avisarCantidad

  // Abrimos método: al pasar a humano (inicio de ronda o revivir como humano) recibe sus granadas
  recargarAlSerHumano(jugador) {
    jugador.granadas = Math.min(CONFIG_GRANADAS.maximo, CONFIG_GRANADAS.porRonda);
    this.avisarCantidad(jugador);
  } // Cerramos método recargarAlSerHumano

  // Abrimos método: velocidad de salida como en CS 1.6 a partir de hacia dónde mira (en el mapa, Z arriba).
  // Al ángulo se le suman 10° hacia arriba y la fuerza depende de la mira: (90 − ángulo) × 6, con tope de 750.
  // Mirando al frente sale a 600 u/s; mirando abajo sale más suave (así se regula la distancia del tiro)
  velocidadLanzamiento(dirVista, config) {
    const largo = Math.hypot(dirVista[0], dirVista[1], dirVista[2]) || 1;
    // Ángulo de la mira en grados con la convención de GoldSrc (positivo = mirando hacia abajo)
    let angulo = -Math.asin(Math.max(-1, Math.min(1, dirVista[2] / largo))) * 180 / Math.PI;
    angulo = angulo < 0 ? -10 + angulo * ((90 - 10) / 90) : -10 + angulo * ((90 + 10) / 90);
    const fuerza = Math.min(config.velocidad, (90 - angulo) * 6);
    const horizontal = Math.hypot(dirVista[0], dirVista[1]) || 1;
    const elevacion = -angulo * Math.PI / 180;
    // Abrimos el contenedor array con la velocidad de salida
    return [
      dirVista[0] / horizontal * Math.cos(elevacion) * fuerza,
      dirVista[1] / horizontal * Math.cos(elevacion) * fuerza,
      Math.sin(elevacion) * fuerza
    ]; // Cerramos el contenedor array de velocidad
  } // Cerramos método velocidadLanzamiento

  // Abrimos método: tira una granada. "origen" y "direccion" (hacia dónde mira) en el mundo del juego (metros, Y arriba)
  // Devuelve true si se pudo tirar (personas por mensaje, bots directamente)
  lanzar(jugador, armaId, origenMundo, direccionMundo) {
    const sala = this.sala;
    if (sala.roundState !== "PLAYING" || !jugador.alive || !esRolHumano(jugador.role)) return false;
    if (!(jugador.granadas > 0)) return false;
    const arma = obtenerArmaServidor(armaId);
    if (!arma || arma.tipo !== "granada" || !arma.granada) return false;
    // Abrimos condicional: el origen tiene que estar pegado al jugador (nadie tira granadas desde la otra punta)
    const distanciaOrigen = Math.hypot(origenMundo.x - jugador.x, origenMundo.y - jugador.y, origenMundo.z - jugador.z);
    if (!Number.isFinite(distanciaOrigen) || distanciaOrigen > FISICA_GRANADA.maxDistanciaOrigen) return false;
    // Cerramos condicional de origen
    const largoDir = Math.hypot(direccionMundo.x, direccionMundo.y, direccionMundo.z);
    if (!Number.isFinite(largoDir) || largoDir < 1e-4) return false;

    jugador.granadas--;
    this.avisarCantidad(jugador);

    const nav = this.navegacion();
    const g = arma.granada;
    const pos = nav.desdeMundo(origenMundo.x, origenMundo.y, origenMundo.z);
    // La conversión al mapa también escala (divide por 0,025): la volvemos a dejar de largo 1
    const dirMapa = nav.desdeMundo(direccionMundo.x, direccionMundo.y, direccionMundo.z);
    const largoMapa = Math.hypot(dirMapa[0], dirMapa[1], dirMapa[2]);
    const dir = [dirMapa[0] / largoMapa, dirMapa[1] / largoMapa, dirMapa[2] / largoMapa];
    // Si el origen quedó dentro de una pared (tirando pegado a un muro), la granada sale desde los ojos
    const ojos = nav.desdeMundo(jugador.x, jugador.y, jugador.z);
    const libre = nav.trazarPunto(ojos, pos);
    const salida = libre.fraccion < 1 ? libre.fin : pos;
    // Abrimos el contenedor objeto granada
    const granada = {
      id: this.siguienteId++,
      arma: arma.id,
      config: g,
      dueno: jugador,
      duenoId: jugador.id,
      pos: [salida[0], salida[1], salida[2]],
      vel: this.velocidadLanzamiento(dir, g),
      quieta: false,
      explotaEn: Date.now() / 1000 + g.mechaSeg
    }; // Cerramos el contenedor objeto granada
    this.enVuelo.set(granada.id, granada);

    const m = nav.aMundo(granada.pos);
    // Abrimos el contenedor objeto paqueteLanzamiento (los clientes crean el modelo en vuelo)
    const paqueteLanzamiento = {
      type: "grenade_thrown",
      id: granada.id,
      ownerId: jugador.id,
      weapon: arma.id,
      x: m.x, y: m.y, z: m.z
    }; // Cerramos el contenedor objeto paqueteLanzamiento
    sala.broadcast(paqueteLanzamiento);
    console.log(`[GRANADA] #${jugador.id} tiró una ${arma.nombre} (le quedan ${jugador.granadas})`);
    return true;
  } // Cerramos método lanzar

  // Abrimos método: se llama cada 50 ms desde el bucle de la sala
  actualizar(dt) {
    const ahora = Date.now() / 1000;
    // Abrimos condicional: si hay granadas en vuelo, las movemos y avisamos sus posiciones
    if (this.enVuelo.size) {
      const nav = this.navegacion();
      // Abrimos el contenedor array con las posiciones de este tick
      const posiciones = []; // Cerramos el contenedor array posiciones
      // Abrimos bucle sobre las granadas en vuelo
      for (const granada of [...this.enVuelo.values()]) {
        // Abrimos condicional: se cumplió la mecha → explota
        if (ahora >= granada.explotaEn) {
          this.explotar(granada);
          continue;
        } // Cerramos condicional de mecha
        this.mover(granada, dt);
        const m = nav.aMundo(granada.pos);
        // Abrimos el contenedor objeto con la posición de esta granada
        posiciones.push({ id: granada.id, x: Number(m.x.toFixed(3)), y: Number(m.y.toFixed(3)), z: Number(m.z.toFixed(3)) }); // Cerramos el contenedor objeto de posición
      } // Cerramos bucle de granadas
      // Abrimos condicional: un paquete con todas las que siguen en vuelo
      if (posiciones.length) {
        // Abrimos el contenedor objeto paquetePosiciones
        const paquetePosiciones = {
          type: "grenade_pos",
          list: posiciones
        }; // Cerramos el contenedor objeto paquetePosiciones
        this.sala.broadcast(paquetePosiciones);
      } // Cerramos condicional de envío
    } // Cerramos condicional de granadas en vuelo
    this.actualizarQuemaduras(dt, ahora);
  } // Cerramos método actualizar

  // Abrimos método: un tick de vuelo con gravedad, rebotes y rodado (como las granadas de CS)
  mover(granada, dt) {
    if (granada.quieta) return;
    const nav = this.navegacion();
    const g = granada.config;
    const paso = dt / FISICA_GRANADA.subpasos;
    // Abrimos bucle de subpasos
    for (let i = 0; i < FISICA_GRANADA.subpasos && !granada.quieta; i++) {
      granada.vel[2] -= FISICA_GRANADA.gravedadMundo * g.gravedad * paso;
      const desde = granada.pos;
      const hasta = [desde[0] + granada.vel[0] * paso, desde[1] + granada.vel[1] * paso, desde[2] + granada.vel[2] * paso];
      // Casco 0: la granada es un punto (los cascos de jugador son de 32 u de ancho)
      const tr = nav.trazarPunto(desde, hasta);
      // Abrimos condicional: no chocó con nada → avanza (y si va apoyada en el piso, el roce la frena)
      if (tr.fraccion >= 1 && !tr.todoSolido) {
        granada.pos = hasta;
        const piso = nav.trazarPunto(hasta, [hasta[0], hasta[1], hasta[2] - 2]);
        // Abrimos condicional: rodando sobre el piso
        if (piso.fraccion < 1 && piso.normal[2] > 0.7 && Math.abs(granada.vel[2]) < 80) {
          const freno = Math.exp(-FISICA_GRANADA.roceRodando * paso);
          granada.vel[0] *= freno;
          granada.vel[1] *= freno;
          if (granada.vel[2] < 0) granada.vel[2] = 0;
          if (Math.hypot(granada.vel[0], granada.vel[1]) < FISICA_GRANADA.velocidadQuieta) granada.quieta = true;
        } // Cerramos condicional de rodado
        continue;
      } // Cerramos condicional de vuelo libre
      // Chocó: queda apenas separada de la superficie y rebota perdiendo energía
      const n = tr.normal;
      granada.pos = [tr.fin[0] + n[0] * FISICA_GRANADA.separacionPared, tr.fin[1] + n[1] * FISICA_GRANADA.separacionPared, tr.fin[2] + n[2] * FISICA_GRANADA.separacionPared];
      const contra = granada.vel[0] * n[0] + granada.vel[1] * n[1] + granada.vel[2] * n[2];
      // Abrimos bucle: reflejamos la velocidad contra la superficie
      for (let k = 0; k < 3; k++) granada.vel[k] -= (1 + g.rebote) * contra * n[k];
      // Cerramos bucle de reflejo
      // Abrimos condicional: si rebotó en el piso, el roce le saca velocidad horizontal
      if (n[2] > 0.7) {
        granada.vel[0] *= FISICA_GRANADA.friccionPiso;
        granada.vel[1] *= FISICA_GRANADA.friccionPiso;
        if (Math.hypot(granada.vel[0], granada.vel[1], granada.vel[2]) < FISICA_GRANADA.velocidadQuieta) granada.quieta = true;
      } // Cerramos condicional de rebote en el piso
    } // Cerramos bucle de subpasos
  } // Cerramos método mover

  // Abrimos método: dónde terminaría una granada tirada desde "pos" con "vel" (en el mapa) cuando se cumple la mecha.
  // Usa exactamente la misma física que el vuelo real (los bots la usan para no tirarla contra un techo)
  simularTrayectoria(pos, vel, config) {
    // Abrimos el contenedor objeto de una granada de prueba (no se agrega a las que están en vuelo)
    const prueba = { pos: pos.slice(), vel: vel.slice(), config, quieta: false }; // Cerramos el contenedor objeto prueba
    const ticks = Math.ceil(config.mechaSeg / 0.05);
    // Abrimos bucle de ticks de 50 ms hasta la mecha
    for (let i = 0; i < ticks && !prueba.quieta; i++) this.mover(prueba, 0.05);
    // Cerramos bucle de simulación
    return prueba.pos;
  } // Cerramos método simularTrayectoria

  // Abrimos método: explosión: prende fuego a los zombies a la vista dentro del radio
  explotar(granada) {
    this.enVuelo.delete(granada.id);
    const sala = this.sala;
    const nav = this.navegacion();
    const g = granada.config;
    const centro = [granada.pos[0], granada.pos[1], granada.pos[2] + 8];
    const m = nav.aMundo(granada.pos);
    // Abrimos el contenedor objeto paqueteExplosion
    const paqueteExplosion = {
      type: "grenade_explode",
      id: granada.id,
      weapon: granada.arma,
      x: m.x, y: m.y, z: m.z,
      radius: Number((g.radio * nav.escala).toFixed(2))
    }; // Cerramos el contenedor objeto paqueteExplosion
    sala.broadcast(paqueteExplosion);
    if (sala.roundState !== "PLAYING") return;
    let prendidos = 0;
    // Abrimos bucle: zombies alcanzados (a la vista desde la explosión, sin atravesar paredes)
    for (const victima of sala.players.values()) {
      if (!victima.alive || !esRolZombie(victima.role)) continue;
      const o = nav.desdeMundo(victima.x, victima.y, victima.z); // ojos de la víctima
      const cuerpo = [o[0], o[1], o[2] - 17];
      if (Math.hypot(cuerpo[0] - centro[0], cuerpo[1] - centro[1], cuerpo[2] - centro[2]) > g.radio) continue;
      // Abrimos condicional: alcanza si ve el cuerpo o la cabeza (detrás de una caja baja también se quema)
      if (!nav.seVen(centro, cuerpo) && !nav.seVen(centro, o)) continue;
      // Cerramos condicional de línea de visión
      this.prender(victima, granada);
      prendidos++;
    } // Cerramos bucle de zombies alcanzados
    console.log(`[GRANADA] explotó la #${granada.id}: ${prendidos} zombie(s) prendidos fuego`);
  } // Cerramos método explotar

  // Abrimos método: prende fuego a un zombie (si ya estaba quemándose, se renueva la duración)
  prender(victima, granada) {
    const g = granada.config;
    const ahora = Date.now() / 1000;
    const esNemesis = victima.role === ROLES.NEMESIS;
    victima.quemadura = {
      hasta: ahora + g.duracionSeg,
      atacante: granada.dueno,
      atacanteId: granada.duenoId,
      arma: granada.arma,
      danioPorSeg: g.danioPorSeg * (esNemesis ? g.nemesisDanio : 1),
      lentitud: esNemesis ? g.nemesisLentitud : g.lentitud
    };
    // Los bots saben quién los prendió (se dan vuelta a buscarlo)
    if (granada.dueno && granada.dueno.alive) this.sala.bots.alSerHerido(victima, granada.dueno);
    // Abrimos el contenedor objeto paqueteFuego (todos dibujan las llamas; el quemado además se frena)
    const paqueteFuego = {
      type: "burn",
      id: victima.id,
      attackerId: granada.duenoId,
      seconds: g.duracionSeg,
      slow: victima.quemadura.lentitud
    }; // Cerramos el contenedor objeto paqueteFuego
    this.sala.broadcast(paqueteFuego);
  } // Cerramos método prender

  // Abrimos método: cuánto se frena un jugador por el fuego (1 = nada)
  lentitudDe(jugador) {
    const q = jugador.quemadura;
    return q && Date.now() / 1000 < q.hasta && jugador.alive ? q.lentitud : 1;
  } // Cerramos método lentitudDe

  // Abrimos método: daño del fuego, cada 0,25 s, por el camino común de daño (combo, Ammo Packs y muertes)
  actualizarQuemaduras(dt, ahora) {
    this.acumuladoQuemadura += dt;
    if (this.acumuladoQuemadura < FISICA_GRANADA.pasoQuemaduraSeg) return;
    const paso = this.acumuladoQuemadura;
    this.acumuladoQuemadura = 0;
    // Abrimos bucle sobre la sala
    for (const victima of this.sala.players.values()) {
      const q = victima.quemadura;
      if (!q) continue;
      // Abrimos condicional: se apagó, murió o dejó de ser zombie
      if (ahora >= q.hasta || !victima.alive || !esRolZombie(victima.role) || this.sala.roundState !== "PLAYING") {
        victima.quemadura = null;
        continue;
      } // Cerramos condicional de fuego apagado
      const danio = Math.max(1, Math.round(q.danioPorSeg * paso));
      // Si el que la tiró se fue de la sala o ya no es humano, el fuego quema igual pero sin premio para nadie
      const atacanteValido = q.atacante && this.sala.players.has(this.socketDe(q.atacante)) && esRolHumano(q.atacante.role);
      this.sala.aplicarDanioAZombie(atacanteValido ? this.socketDe(q.atacante) : null, atacanteValido ? q.atacante : null, victima, danio, {
        arma: q.arma,
        fuego: true,
        atacanteId: q.atacanteId
      });
    } // Cerramos bucle de quemaduras
  } // Cerramos método actualizarQuemaduras

  // Abrimos método: entre rondas no queda nada en vuelo ni prendido
  limpiar() {
    this.enVuelo.clear();
    for (const p of this.sala.players.values()) p.quemadura = null;
  } // Cerramos método limpiar
} // Cerramos la clase GestorGranadas
