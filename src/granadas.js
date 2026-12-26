// src/granadas.js — Granadas del servidor: vuelo con la colisión real del mapa, explosión, quemaduras y congelamiento
// El servidor es la autoridad: el cliente solo avisa "la tiré desde acá hacia allá" y el resto se calcula acá.
// Todo trabaja en UNIDADES DE GOLDSRC (Z arriba, 1 u = 2,5 cm); para hablar con los clientes se pasa al mundo del juego.

import { ROLES, esRolZombie, esRolHumano, obtenerArmaServidor, CONFIG_GRANADAS, CONFIG_BAZOOKA_NEMESIS, CONFIG_SALA, CATALOGO_ARMAS_SERVIDOR, obtenerConfigModo, metidoEnCampo, protegidoPorCampo, cruceConCampo } from "./config.js";

// Abrimos el contenedor objeto con los valores fijos de la simulación
const FISICA_GRANADA = {
  gravedadMundo: 800,     // sv_gravity de CS
  subpasos: 2,            // pasos de simulación por tick de 50 ms (cada uno de 25 ms)
  separacionPared: 0.5,   // al chocar se aleja apenas de la superficie para no quedar adentro
  velocidadQuieta: 20,    // por debajo de esto, apoyada en el piso, deja de rodar
  friccionPiso: 0.8,      // cuánto conserva de su velocidad horizontal al rebotar en el piso
  roceRodando: 2.5,       // freno por segundo mientras rueda apoyada en el piso (si no, rueda cientos de unidades)
  pasoQuemaduraSeg: 0.25, // cada cuánto se aplica el daño del fuego
  maxDistanciaOrigen: 3.0, // el origen que manda el cliente tiene que estar a menos de 3 m de sus ojos
  toqueRadio: 26,         // distancia horizontal (u) a la que una granada "toca" a un zombie
  toqueDesdeSeg: 0.1      // las que explotan al tocar no lo hacen antes de esto (para no explotar en la mano)
}; // Cerramos el contenedor objeto FISICA_GRANADA

// Abrimos el contenedor objeto con los valores fijos del Campo de Fuerza (tamaño y duración están en reglas.js, en la granada "campo")
const AJUSTE_CAMPO = {
  toleranciaRed: 0.35,    // lo que se le perdona a un zombie real que en su pantalla frenó apenas adentro del borde (metros)
  ondaCohete: 2.0,        // un cohete que explota a menos de esto de la cúpula también la rompe (metros)
  distanciaEntreCampos: 2 // en radios: más cerca que esto es "la misma zona" y no se levanta un segundo campo
}; // Cerramos el contenedor objeto AJUSTE_CAMPO

// Abrimos función: alto del cuerpo y altura de los pies de un jugador en metros (su posición es la de los ojos)
const altoDe = (p) => (p.crouch ? 0.9 : 1.8);
const piesDe = (p) => p.y - (p.crouch ? 0.75 : 1.325);

// Precalculamos los IDs de granadas del catálogo y constantes físicas de vuelo una sola vez
const TIPOS_GRANADA = Object.values(CATALOGO_ARMAS_SERVIDOR).filter((a) => a.tipo === "granada").map((a) => a.id);
const VEL_QUIETA_SQ = FISICA_GRANADA.velocidadQuieta * FISICA_GRANADA.velocidadQuieta;
const FRENO_RODANDO_SUBPASO = Math.exp(-FISICA_GRANADA.roceRodando * (0.05 / FISICA_GRANADA.subpasos));
const _hastaGranada = [0, 0, 0];
const _pisoGranada = [0, 0, 0];

// Abrimos función: ids de todas las granadas del catálogo (fuego, hielo...)
function tiposDeGranada() {
  return TIPOS_GRANADA;
} // Cerramos función tiposDeGranada

// Abrimos función: cuántas recibe por ronda y cuántas puede tener como máximo de un tipo
function cupoGranada(id) {
  const porTipo = (CONFIG_GRANADAS.porTipo || {})[id] || {};
  // Abrimos el contenedor objeto con el cupo del tipo (con los valores generales de respaldo)
  return {
    porRonda: porTipo.porRonda ?? CONFIG_GRANADAS.porRonda ?? 0,
    maximo: porTipo.maximo ?? CONFIG_GRANADAS.maximo ?? 0
  }; // Cerramos el contenedor objeto de cupo
} // Cerramos función cupoGranada

// Abrimos la clase GestorGranadas: una por sala
export class GestorGranadas {
  // Abrimos el constructor
  constructor(sala) {
    this.sala = sala;
    this.enVuelo = new Map(); // id de granada → granada
    this.cohetes = new Map(); // id de cohete Nemesis → cohete
    this.quemados = new Set();   // jugadores activos con quemadura (evita escanear los 32 jugadores cuando está vacío)
    this.congelados = new Set(); // jugadores activos congelados
    this.camposFuerza = new Map(); // id de granada → campo de fuerza encendido
    this.siguienteId = 1;
    this.acumuladoQuemadura = 0;
  } // Cerramos el constructor

  // Abrimos método: colisión y navegación del mapa (las mismas que usan los bots)
  navegacion() {
    return this.sala.bots.navegacion();
  } // Cerramos método navegacion

  // Abrimos método: socket de un jugador en O(1); null si ya no está
  socketDe(jugador) {
    if (!jugador) return null;
    if (jugador._socket && this.sala.players.has(jugador._socket)) return jugador._socket;
    for (const [socket, p] of this.sala.players.entries()) {
      if (p === jugador) return socket;
    }
    return null;
  } // Cerramos método socketDe

  // Abrimos método: cuántas granadas de un tipo tiene un jugador
  cantidad(jugador, tipo) {
    return (jugador.granadasPorTipo && jugador.granadasPorTipo[tipo]) || 0;
  } // Cerramos método cantidad

  // Abrimos método: recalcula el total (jugador.granadas = suma de todos los tipos; lo usan los chequeos rápidos)
  recontar(jugador) {
    let total = 0;
    // Abrimos bucle sobre los tipos que tiene
    for (const n of Object.values(jugador.granadasPorTipo || {})) total += n;
    // Cerramos bucle de suma
    jugador.granadas = total;
  } // Cerramos método recontar

  // Abrimos método: primer tipo de granada que le quede (preferido primero); null si no tiene ninguna
  tipoDisponible(jugador, preferido = null) {
    if (preferido && this.cantidad(jugador, preferido) > 0) return preferido;
    return tiposDeGranada().find((id) => this.cantidad(jugador, id) > 0) || null;
  } // Cerramos método tipoDisponible

  // Abrimos método: le avisa a un jugador real cuántas granadas tiene (total y por tipo)
  avisarCantidad(jugador) {
    if (!jugador || jugador.bot) return;
    const socket = this.socketDe(jugador);
    if (!socket || socket.esBot) return;
    // Abrimos el contenedor objeto paqueteCantidad
    const paqueteCantidad = {
      type: "grenade_count",
      count: jugador.granadas || 0,
      counts: { ...(jugador.granadasPorTipo || {}) }
    }; // Cerramos el contenedor objeto paqueteCantidad
    this.sala.enviarASocket(socket, paqueteCantidad);
  } // Cerramos método avisarCantidad

  // Abrimos método: al pasar a humano (inicio de ronda o revivir como humano) recibe sus granadas de cada tipo
  recargarAlSerHumano(jugador) {
    jugador.granadasPorTipo = {};
    // Abrimos bucle sobre los tipos de granada del catálogo
    for (const id of tiposDeGranada()) {
      const cupo = cupoGranada(id);
      jugador.granadasPorTipo[id] = this.leTocaGranada(jugador, id) ? Math.min(cupo.maximo, cupo.porRonda) : 0;
    } // Cerramos bucle de tipos
    this.recontar(jugador);
    this.avisarCantidad(jugador);
  } // Cerramos método recargarAlSerHumano

  // Abrimos método: ¿le corresponde esta granada? (nivel suficiente; en los modos que reparten pocos campos de fuerza, los da el modo)
  leTocaGranada(jugador, id) {
    if (id === "campo" && jugador.role === ROLES.SURVIVOR && obtenerConfigModo(this.sala.roundMode).parteConCampo !== undefined) return false;
    return (jugador.level || 1) >= (CATALOGO_ARMAS_SERVIDOR[id].minLevel || 1);
  } // Cerramos método leTocaGranada

  // Abrimos método: le da una granada suelta (la que reparte un modo o la que se devuelve porque no se pudo usar)
  dar(jugador, id) {
    jugador.granadasPorTipo ||= {};
    jugador.granadasPorTipo[id] = Math.min(cupoGranada(id).maximo, this.cantidad(jugador, id) + 1);
    this.recontar(jugador);
    this.avisarCantidad(jugador);
  } // Cerramos método dar

  // Abrimos método: se queda sin granadas (al dejar de ser humano)
  vaciar(jugador) {
    jugador.granadasPorTipo = {};
    jugador.granadas = 0;
    this.avisarCantidad(jugador);
  } // Cerramos método vaciar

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
    const rechazar = () => {
      // Reenviamos la cantidad real para resincronizar si el cliente descontó de forma optimista
      if (!jugador.bot) this.avisarCantidad(jugador);
      return false;
    };
    if (sala.roundState !== "PLAYING" || !jugador.alive || !esRolHumano(jugador.role)) return rechazar();
    const arma = obtenerArmaServidor(armaId);
    if (!arma || arma.tipo !== "granada" || !arma.granada) return rechazar();
    if (!(this.cantidad(jugador, arma.id) > 0)) return rechazar();
    // Abrimos condicional: el origen tiene que ser finito y estar pegado al jugador (nadie tira granadas desde la otra punta)
    if (!Number.isFinite(origenMundo.x) || !Number.isFinite(origenMundo.y) || !Number.isFinite(origenMundo.z)) return rechazar();
    const distanciaOrigen = Math.hypot(origenMundo.x - jugador.x, origenMundo.y - jugador.y, origenMundo.z - jugador.z);
    if (!Number.isFinite(distanciaOrigen) || distanciaOrigen > FISICA_GRANADA.maxDistanciaOrigen) return rechazar();
    // Cerramos condicional de origen
    if (!Number.isFinite(direccionMundo.x) || !Number.isFinite(direccionMundo.y) || !Number.isFinite(direccionMundo.z)) return rechazar();
    const largoDir = Math.hypot(direccionMundo.x, direccionMundo.y, direccionMundo.z);
    if (!Number.isFinite(largoDir) || largoDir < 1e-4) return rechazar();

    const nav = this.navegacion();
    const g = arma.granada;
    // Normalizamos la dirección ANTES de convertir a unidades GoldSrc para evitar overflow a Infinity/NaN
    const dirUnitX = direccionMundo.x / largoDir;
    const dirUnitY = direccionMundo.y / largoDir;
    const dirUnitZ = direccionMundo.z / largoDir;
    const dirMapa = nav.desdeMundo(dirUnitX, dirUnitY, dirUnitZ);
    const largoMapa = Math.hypot(dirMapa[0], dirMapa[1], dirMapa[2]);
    if (!Number.isFinite(largoMapa) || largoMapa < 1e-6) return rechazar();
    const dir = [dirMapa[0] / largoMapa, dirMapa[1] / largoMapa, dirMapa[2] / largoMapa];
    const pos = nav.desdeMundo(origenMundo.x, origenMundo.y, origenMundo.z);
    const ojos = nav.desdeMundo(jugador.x, jugador.y, jugador.z);
    if (!pos.every(Number.isFinite) || !ojos.every(Number.isFinite) || !dir.every(Number.isFinite)) return rechazar();

    jugador.granadasPorTipo[arma.id]--;
    this.recontar(jugador);
    this.avisarCantidad(jugador);

    // Si el origen quedó dentro de una pared (tirando pegado a un muro), separamos apenas de la superficie
    const libre = nav.trazarPunto(ojos, pos);
    const salida = libre.fraccion < 1
      ? [
          libre.fin[0] + libre.normal[0] * FISICA_GRANADA.separacionPared,
          libre.fin[1] + libre.normal[1] * FISICA_GRANADA.separacionPared,
          libre.fin[2] + libre.normal[2] * FISICA_GRANADA.separacionPared
        ]
      : pos;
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
      lanzadaEn: Date.now() / 1000,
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
    console.log(`[GRANADA] #${jugador.id} tiró una ${arma.nombre} (le quedan ${this.cantidad(jugador, arma.id)})`);
    return true;
  } // Cerramos método lanzar

  // Abrimos método: se llama cada 50 ms desde el bucle de la sala
  actualizar(dt, ahora = Date.now() / 1000) {
    // Abrimos condicional: si hay granadas en vuelo, las movemos y avisamos sus posiciones
    if (this.enVuelo.size) {
      const nav = this.navegacion();
      // Abrimos el contenedor array con las posiciones de este tick
      const posiciones = []; // Cerramos el contenedor array posiciones
      // Abrimos bucle sobre las granadas en vuelo (Map permite borrar la clave actual en iteración sin copiar array)
      for (const granada of this.enVuelo.values()) {
        // Abrimos condicional: se cumplió la mecha → explota
        if (ahora >= granada.explotaEn) {
          this.explotar(granada);
          continue;
        } // Cerramos condicional de mecha
        // Abrimos condicional: las que explotan al tocar a un zombie (hielo) avanzan en 2 subpasos con chequeo anti-tunneling
        if (granada.config.explotaAlTocarZombie && ahora - granada.lanzadaEn >= FISICA_GRANADA.toqueDesdeSeg) {
          let toco = false;
          for (let s = 0; s < 2; s++) {
            this.mover(granada, dt * 0.5);
            if (this.tocaZombie(granada.pos)) { toco = true; break; }
          }
          if (toco) {
            this.explotar(granada);
            continue;
          }
        } else {
          this.mover(granada, dt);
          // El campo de fuerza se activa apenas toca el piso (sin esperar toda la mecha)
          if (granada.tocoPiso && !granada.apurada && granada.config.alTocarPisoSeg !== undefined) {
            granada.apurada = true;
            granada.explotaEn = Math.min(granada.explotaEn, ahora + granada.config.alTocarPisoSeg);
          }
        } // Cerramos condicional de movimiento y toque
        const m = nav.aMundo(granada.pos);
        // Abrimos el contenedor objeto con la posición de esta granada (Math.round evita 3 strings toFixed por granada)
        posiciones.push({
          id: granada.id,
          x: Math.round(m.x * 1000) / 1000,
          y: Math.round(m.y * 1000) / 1000,
          z: Math.round(m.z * 1000) / 1000
        }); // Cerramos el contenedor objeto de posición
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
    this.actualizarCongelados(ahora);
    this.actualizarCohetes(dt, ahora);
    this.actualizarCampos(ahora);
  } // Cerramos método actualizar

  // Abrimos método: ¿la granada (en el mapa) está rozando a algún zombie vivo?
  tocaZombie(pos) {
    const nav = this.navegacion();
    // Abrimos bucle sobre la sala
    for (const p of this.sala.players.values()) {
      if (!p.alive || !esRolZombie(p.role)) continue;
      const o = nav.desdeMundo(p.x, p.y, p.z); // ojos del zombie (los pies están 53 u más abajo, 30 agachado)
      if (Math.hypot(o[0] - pos[0], o[1] - pos[1]) > FISICA_GRANADA.toqueRadio) continue;
      if (pos[2] > o[2] + 12 || pos[2] < o[2] - (p.crouch ? 32 : 55)) continue;
      return true;
    } // Cerramos bucle de zombies
    return false;
  } // Cerramos método tocaZombie

  // Abrimos método: un tick de vuelo con gravedad, rebotes y rodado (como las granadas de CS)
  mover(granada, dt) {
    if (granada.quieta) return;
    const nav = this.navegacion();
    const g = granada.config;
    const paso = dt / FISICA_GRANADA.subpasos;
    const frenoPaso = dt === 0.05 ? FRENO_RODANDO_SUBPASO : Math.exp(-FISICA_GRANADA.roceRodando * paso);
    const pos = granada.pos;
    const vel = granada.vel;
    // Abrimos bucle de subpasos
    for (let i = 0; i < FISICA_GRANADA.subpasos && !granada.quieta; i++) {
      vel[2] -= FISICA_GRANADA.gravedadMundo * g.gravedad * paso;
      _hastaGranada[0] = pos[0] + vel[0] * paso;
      _hastaGranada[1] = pos[1] + vel[1] * paso;
      _hastaGranada[2] = pos[2] + vel[2] * paso;
      // Casco 0: la granada es un punto (los cascos de jugador son de 32 u de ancho)
      const tr = nav.trazarPunto(pos, _hastaGranada);
      // Abrimos condicional: no chocó con nada → avanza (solo trazamos piso si |vz| < 80: ahorra ~75% de trazados en vuelo)
      if (tr.fraccion >= 1 && !tr.todoSolido) {
        pos[0] = _hastaGranada[0]; pos[1] = _hastaGranada[1]; pos[2] = _hastaGranada[2];
        if (Math.abs(vel[2]) < 80) {
          _pisoGranada[0] = pos[0]; _pisoGranada[1] = pos[1]; _pisoGranada[2] = pos[2] - 2;
          const piso = nav.trazarPunto(pos, _pisoGranada);
          // Abrimos condicional: rodando sobre el piso
          if (piso.fraccion < 1 && piso.normal[2] > 0.7) {
            vel[0] *= frenoPaso;
            vel[1] *= frenoPaso;
            if (vel[2] < 0) vel[2] = 0;
            if (vel[0] * vel[0] + vel[1] * vel[1] < VEL_QUIETA_SQ) granada.quieta = true;
          } // Cerramos condicional de rodado
        }
        continue;
      } // Cerramos condicional de vuelo libre
      // Si quedó metida en sólido, la detenemos en el lugar (evita flotar hacia arriba por la normal de respaldo)
      if (tr.todoSolido) {
        vel[0] = vel[1] = vel[2] = 0;
        granada.quieta = true;
        break;
      } // Cerramos protección de granada dentro de sólido
      // Chocó: queda apenas separada de la superficie y rebota perdiendo energía
      const n = tr.normal;
      pos[0] = tr.fin[0] + n[0] * FISICA_GRANADA.separacionPared;
      pos[1] = tr.fin[1] + n[1] * FISICA_GRANADA.separacionPared;
      pos[2] = tr.fin[2] + n[2] * FISICA_GRANADA.separacionPared;
      const contra = vel[0] * n[0] + vel[1] * n[1] + vel[2] * n[2];
      // Abrimos condicional: solo reflejamos si la granada iba hacia la superficie (contra < 0)
      if (contra < 0) {
        const kRef = (1 + g.rebote) * contra;
        vel[0] -= kRef * n[0];
        vel[1] -= kRef * n[1];
        vel[2] -= kRef * n[2];
      } // Cerramos condicional de reflejo
      // Abrimos condicional: si rebotó en el piso, el roce le saca velocidad horizontal
      if (n[2] > 0.7) {
        granada.tocoPiso = true;
        vel[0] *= FISICA_GRANADA.friccionPiso;
        vel[1] *= FISICA_GRANADA.friccionPiso;
        if (vel[0] * vel[0] + vel[1] * vel[1] + vel[2] * vel[2] < VEL_QUIETA_SQ) granada.quieta = true;
      } // Cerramos condicional de rebote en el piso
    } // Cerramos bucle de subpasos
  } // Cerramos método mover

  // Abrimos método: dónde terminaría una granada tirada desde "pos" con "vel" (en el mapa) cuando se cumple la mecha.
  // Soporta pasoSim más grueso (ej. 0.1 s) en barrido inicial para ahorrar raycasts en Workers
  simularTrayectoria(pos, vel, config, pasoSim = 0.05) {
    // Abrimos el contenedor objeto de una granada de prueba (no se agrega a las que están en vuelo)
    const prueba = { pos: pos.slice(), vel: vel.slice(), config, quieta: false }; // Cerramos el contenedor objeto prueba
    const ticks = Math.ceil(config.mechaSeg / pasoSim);
    // Abrimos bucle de ticks hasta la mecha
    for (let i = 0; i < ticks && !prueba.quieta; i++) this.mover(prueba, pasoSim);
    // Cerramos bucle de simulación
    return prueba.pos;
  } // Cerramos método simularTrayectoria

  // Abrimos método: explosión: prende fuego a los zombies a la vista dentro del radio
  explotar(granada) {
    this.enVuelo.delete(granada.id);
    const sala = this.sala;
    const nav = this.navegacion();
    const g = granada.config;
    // El campo de fuerza no explota: se enciende
    if (g.efecto === "campo") { this.encenderCampo(granada); return; }
    // Subimos el centro de explosión hasta 8 u sin atravesar techos bajos (si no, seVen falla para todos)
    const arribaExp = nav.trazarPunto(granada.pos, [granada.pos[0], granada.pos[1], granada.pos[2] + 8]);
    const centro = arribaExp.fraccion < 1
      ? [arribaExp.fin[0], arribaExp.fin[1], arribaExp.fin[2] - 0.5]
      : arribaExp.fin;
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
      // Abrimos condicional: cada granada hace lo suyo
      if (g.efecto === "hielo") this.congelar(victima, granada);
      else this.prender(victima, granada);
      // Cerramos condicional de efecto
      prendidos++;
    } // Cerramos bucle de zombies alcanzados
    console.log(`[GRANADA] explotó la #${granada.id} (${granada.arma}): ${prendidos} zombie(s) alcanzados`);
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
    this.quemados.add(victima);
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

  // Abrimos método: congela a un zombie (el Nemesis no se congela: solo se frena un rato)
  congelar(victima, granada) {
    const g = granada.config;
    const ahora = Date.now() / 1000;
    const esNemesis = victima.role === ROLES.NEMESIS;
    const segundos = esNemesis ? g.nemesisSeg : g.congeladoSeg;
    // Abrimos el contenedor objeto congelado (lentitud 0 = no se mueve, no salta y no ataca)
    victima.congelado = {
      hasta: ahora + segundos,
      lentitud: esNemesis ? g.nemesisLentitud : 0,
      atacanteId: granada.duenoId
    }; // Cerramos el contenedor objeto congelado
    this.congelados.add(victima);
    // Los bots saben quién los congeló
    if (granada.dueno && granada.dueno.alive) this.sala.bots.alSerHerido(victima, granada.dueno);
    // Abrimos el contenedor objeto paqueteHielo (todos dibujan el bloque de hielo; el congelado además se frena)
    const paqueteHielo = {
      type: "freeze",
      id: victima.id,
      attackerId: granada.duenoId,
      seconds: segundos,
      slow: victima.congelado.lentitud
    }; // Cerramos el contenedor objeto paqueteHielo
    this.sala.broadcast(paqueteHielo);
  } // Cerramos método congelar

  // Abrimos método: ¿está completamente congelado? (no se mueve, no salta, no ataca)
  estaCongelado(jugador, ahora = Date.now() / 1000) {
    const c = jugador.congelado;
    return Boolean(c && c.lentitud === 0 && jugador.alive && ahora < c.hasta);
  } // Cerramos método estaCongelado

  // Abrimos método: se derrite el hielo (vence el tiempo, muere o deja de ser zombie)
  actualizarCongelados(ahora) {
    if (this.congelados.size === 0) return;
    // Abrimos bucle solo sobre los jugadores activos en el Set de congelados
    for (const p of this.congelados) {
      const c = p.congelado;
      if (!c) { this.congelados.delete(p); continue; }
      // Abrimos condicional: se terminó → avisamos a todos para que saquen el bloque de hielo
      if (ahora >= c.hasta || !p.alive || !esRolZombie(p.role) || !this.sala.playersById.has(p.id)) {
        p.congelado = null;
        this.congelados.delete(p);
        this.sala.broadcast({ type: "unfreeze", id: p.id }); // paquete de fin del congelamiento
      } // Cerramos condicional de fin
    } // Cerramos bucle de congelados
  } // Cerramos método actualizarCongelados

  // Abrimos método: cuánto se frena un jugador por el fuego y el hielo (1 = nada, 0 = quieto)
  lentitudDe(jugador, ahora = Date.now() / 1000) {
    const q = jugador.quemadura;
    const c = jugador.congelado;
    if (!q && !c) return 1;
    const fuego = q && ahora < q.hasta && jugador.alive ? q.lentitud : 1;
    const hielo = c && ahora < c.hasta && jugador.alive ? c.lentitud : 1;
    return fuego * hielo;
  } // Cerramos método lentitudDe

  // Abrimos método: daño del fuego, cada 0,25 s, por el camino común de daño (combo, Ammo Packs y muertes)
  actualizarQuemaduras(dt, ahora) {
    if (this.quemados.size === 0) { this.acumuladoQuemadura = 0; return; }
    this.acumuladoQuemadura += dt;
    if (this.acumuladoQuemadura < FISICA_GRANADA.pasoQuemaduraSeg) return;
    const paso = this.acumuladoQuemadura;
    this.acumuladoQuemadura = 0;
    // Abrimos bucle solo sobre los jugadores activos en el Set de quemados
    for (const victima of this.quemados) {
      const q = victima.quemadura;
      if (!q) { this.quemados.delete(victima); continue; }
      // Abrimos condicional: se apagó, murió, se fue o dejó de ser zombie
      if (ahora >= q.hasta || !victima.alive || !esRolZombie(victima.role) || this.sala.roundState !== "PLAYING" || !this.sala.playersById.has(victima.id)) {
        victima.quemadura = null;
        this.quemados.delete(victima);
        continue;
      } // Cerramos condicional de fuego apagado
      const danio = Math.max(1, Math.round(q.danioPorSeg * paso));
      // Si el que la tiró se fue de la sala o ya no es humano, el fuego quema igual pero sin premio para nadie
      const sockAtacante = q.atacante ? this.socketDe(q.atacante) : null;
      const atacanteValido = Boolean(q.atacante && sockAtacante && esRolHumano(q.atacante.role));
      this.sala.aplicarDanioAZombie(atacanteValido ? sockAtacante : null, atacanteValido ? q.atacante : null, victima, danio, {
        arma: q.arma,
        fuego: true,
        atacanteId: q.atacanteId
      });
    } // Cerramos bucle de quemaduras
  } // Cerramos método actualizarQuemaduras

  // === Campo de Fuerza: una cúpula que los zombies no cruzan ===

  // Abrimos método: la granada llegó al piso → levanta la cúpula ahí (si ya hay una en esa zona, la granada vuelve a su dueño)
  encenderCampo(granada) {
    const sala = this.sala;
    const nav = this.navegacion();
    const g = granada.config;
    const dueno = granada.dueno;
    // Apoyamos la cúpula en el piso que tenga debajo
    const piso = nav.trazarPunto(granada.pos, [granada.pos[0], granada.pos[1], granada.pos[2] - 240]);
    const m = nav.aMundo(piso.fraccion < 1 && !piso.todoSolido ? piso.fin : granada.pos);
    const radio = g.radio * nav.escala;
    let ocupado = false;
    // Abrimos bucle: ¿ya hay un campo encendido en esa zona?
    for (const otro of this.camposFuerza.values()) {
      if (Math.hypot(otro.x - m.x, otro.y - m.y, otro.z - m.z) < radio * AJUSTE_CAMPO.distanciaEntreCampos) ocupado = true;
    } // Cerramos bucle de campos encendidos
    // Abrimos condicional: ya no se juega o la zona está ocupada → la granada se apaga sin levantar nada
    if (ocupado || sala.roundState !== "PLAYING") {
      sala.broadcast({ type: "grenade_fizzle", id: granada.id });
      if (ocupado && dueno && dueno.alive && esRolHumano(dueno.role) && sala.playersById.has(dueno.id)) this.dar(dueno, granada.arma);
      return;
    } // Cerramos condicional de campo que no se levanta
    const ahora = Date.now() / 1000;
    const redondo = (n) => Math.round(n * 1000) / 1000;
    // Abrimos el contenedor objeto campo (en metros, que es como lo usan el movimiento de las personas y las garras)
    const campo = {
      id: granada.id,
      x: redondo(m.x), y: redondo(m.y), z: redondo(m.z),
      radio: redondo(radio),
      hasta: ahora + g.duracionSeg,
      avisoSeg: g.avisoSeg,
      nemesisPasa: Boolean(obtenerConfigModo(sala.roundMode).nemesisCruzaCampo),
      duenoId: granada.duenoId
    }; // Cerramos el contenedor objeto campo
    this.camposFuerza.set(campo.id, campo);
    sala.broadcast({ type: "field_on", ...this.datosCampo(campo, ahora) }); // todos dibujan la cúpula y frenan a su zombie
    console.log(`[CAMPO] #${granada.duenoId} levantó un campo de fuerza (${g.duracionSeg}s)`);
  } // Cerramos método encenderCampo

  // Abrimos método: lo que el cliente necesita saber de un campo encendido
  datosCampo(campo, ahora = Date.now() / 1000) {
    return {
      id: campo.id, ownerId: campo.duenoId, x: campo.x, y: campo.y, z: campo.z, radius: campo.radio,
      seconds: Math.round((campo.hasta - ahora) * 100) / 100, warn: campo.avisoSeg, nemesisPasses: campo.nemesisPasa
    };
  } // Cerramos método datosCampo

  // Abrimos método: los campos encendidos, para el que entra a mitad de la ronda
  listaCampos() {
    const lista = [];
    for (const campo of this.camposFuerza.values()) lista.push(this.datosCampo(campo));
    return lista;
  } // Cerramos método listaCampos

  // Abrimos método: apaga un campo ("fin" = se le acabó el tiempo, "roto" = lo rompió un cohete)
  apagarCampo(campo, motivo) {
    if (!this.camposFuerza.delete(campo.id)) return;
    this.sala.broadcast({ type: "field_off", id: campo.id, reason: motivo });
    if (motivo === "roto") console.log(`[CAMPO] Un cohete rompió el campo de fuerza de #${campo.duenoId}`);
  } // Cerramos método apagarCampo

  // Abrimos método: apaga los campos que cumplieron su tiempo
  actualizarCampos(ahora) {
    if (this.camposFuerza.size === 0) return;
    for (const campo of this.camposFuerza.values()) if (ahora >= campo.hasta) this.apagarCampo(campo, "fin");
  } // Cerramos método actualizarCampos

  // Abrimos método: ¿este campo frena a este jugador? (a los humanos nunca; al Nemesis no, si es su ronda)
  campoFrena(campo, jugador) {
    return esRolZombie(jugador.role) && !(campo.nemesisPasa && jugador.role === ROLES.NEMESIS);
  } // Cerramos método campoFrena

  // Abrimos método: campo que está protegiendo a un humano de este zombie (null si ninguno). Sin zombie, cualquiera que lo cubra
  campoQueProtege(humano, zombie = null) {
    if (this.camposFuerza.size === 0) return null;
    for (const campo of this.camposFuerza.values()) {
      if (zombie && !this.campoFrena(campo, zombie)) continue;
      if (protegidoPorCampo(campo, humano.x, piesDe(humano), humano.z, altoDe(humano))) return campo;
    }
    return null;
  } // Cerramos método campoQueProtege

  // Abrimos método: ¿un campo se interpone entre la garra de este zombie y su víctima?
  campoTapaGarra(zombie, victima) {
    if (this.camposFuerza.size === 0) return false;
    if (this.campoQueProtege(victima, zombie)) return true;
    for (const campo of this.camposFuerza.values()) {
      if (!this.campoFrena(campo, zombie)) continue;
      if (cruceConCampo(campo, zombie.x, zombie.y - 0.45, zombie.z, victima.x, victima.y - 0.45, victima.z) >= 0) return true;
    }
    return false;
  } // Cerramos método campoTapaGarra

  // Abrimos método: ¿se acepta que este zombie real pase a (x, y, z)? No puede entrar a un campo. Si ya estaba adentro cuando se encendió
  // puede caminar para salir (mientras tanto sus garras no sirven)
  campoDejaMover(jugador, x, y, z, agachado) {
    if (this.camposFuerza.size === 0 || !esRolZombie(jugador.role)) return true;
    const alto = agachado ? 0.9 : 1.8, pies = y - (agachado ? 0.75 : 1.325);
    for (const campo of this.camposFuerza.values()) {
      if (!this.campoFrena(campo, jugador)) continue;
      if (metidoEnCampo(campo, x, pies, z, alto) <= AJUSTE_CAMPO.toleranciaRed) continue;
      if (metidoEnCampo(campo, jugador.x, piesDe(jugador), jugador.z, altoDe(jugador)) <= AJUSTE_CAMPO.toleranciaRed) return false;
    }
    return true;
  } // Cerramos método campoDejaMover

  // === Cohete de la Bazooka del Nemesis (autoridad en el servidor, recarga de 30 s) ===

  // Abrimos método: el Nemesis dispara un cohete desde su bazooka (jugador real o bot)
  dispararCoheteNemesis(jugador, origenMundo, direccionMundo) {
    const sala = this.sala;
    const ahora = Date.now() / 1000;
    const cfg = CONFIG_BAZOOKA_NEMESIS;
    if (!jugador || !jugador.alive || jugador.role !== ROLES.NEMESIS || sala.roundState !== "PLAYING") return false;
    if (this.estaCongelado(jugador, ahora)) return false;
    if (jugador.bazookaListoEn && ahora < jugador.bazookaListoEn - 0.15) return false;
    if (!direccionMundo || typeof direccionMundo !== "object") return false;

    const nav = this.navegacion();
    const ojos = nav.desdeMundo(jugador.x, jugador.y, jugador.z);
    // Convertimos dirección Three.js (x, y, z) -> GoldSrc (x, -z, y)
    const dirRaw = [Number(direccionMundo.x), -Number(direccionMundo.z), Number(direccionMundo.y)];
    const largoDir = Math.hypot(dirRaw[0], dirRaw[1], dirRaw[2]);
    if (!Number.isFinite(largoDir) || largoDir < 0.01) return false;
    const dir = [dirRaw[0] / largoDir, dirRaw[1] / largoDir, dirRaw[2] / largoDir];

    // Validamos que el origen esté cerca de los ojos del Nemesis (máx 3.5 m)
    const pos = (origenMundo && Number.isFinite(origenMundo.x) && Math.hypot(origenMundo.x - jugador.x, origenMundo.y - jugador.y, origenMundo.z - jugador.z) <= 3.5)
      ? nav.desdeMundo(origenMundo.x, origenMundo.y, origenMundo.z)
      : [ojos[0] + dir[0] * 18, ojos[1] + dir[1] * 18, ojos[2] + dir[2] * 18 - 6];
    if (!pos.every(Number.isFinite) || !ojos.every(Number.isFinite)) return false;

    // Separamos el punto de salida si está pegado a una pared para que no explote en la cara
    const libre = nav.trazarPunto(ojos, pos);
    const salida = libre.fraccion < 1
      ? [
          libre.fin[0] + libre.normal[0] * 2.0,
          libre.fin[1] + libre.normal[1] * 2.0,
          libre.fin[2] + libre.normal[2] * 2.0
        ]
      : pos;

    jugador.bazookaListoEn = ahora + cfg.recargaSeg;
    const vel = [dir[0] * cfg.velocidad, dir[1] * cfg.velocidad, dir[2] * cfg.velocidad];
    const cohete = {
      id: this.siguienteId++,
      dueno: jugador,
      duenoId: jugador.id,
      pos: [salida[0], salida[1], salida[2]],
      vel,
      disparadoEn: ahora,
      expiraEn: ahora + cfg.vidaMaxSeg
    };
    this.cohetes.set(cohete.id, cohete);

    const m = nav.aMundo(cohete.pos);
    const esc = nav.escala || 0.025;
    const velMundo = { x: vel[0] * esc, y: vel[2] * esc, z: -vel[1] * esc };
    sala.broadcast({
      type: "rocket_fired",
      id: cohete.id,
      ownerId: jugador.id,
      x: Math.round(m.x * 1000) / 1000,
      y: Math.round(m.y * 1000) / 1000,
      z: Math.round(m.z * 1000) / 1000,
      vx: Math.round(velMundo.x * 100) / 100,
      vy: Math.round(velMundo.y * 100) / 100,
      vz: Math.round(velMundo.z * 100) / 100,
      cooldown: cfg.recargaSeg
    });
    console.log(`[BAZOOKA] Nemesis #${jugador.id} disparó cohete #${cohete.id} (próximo en ${cfg.recargaSeg}s)`);
    return true;
  } // Cerramos método dispararCoheteNemesis

  // Abrimos método: comprueba si el cohete impactó directamente contra algún Humano vivo
  tocaHumanoCohete(pos) {
    const nav = this.navegacion();
    const r = CONFIG_BAZOOKA_NEMESIS.toqueRadio;
    for (const p of this.sala.players.values()) {
      if (!p.alive || !esRolHumano(p.role)) continue;
      const g = nav.desdeMundo(p.x, p.y, p.z);
      const altoOjos = p.crouch ? 30 : 53;
      const piesZ = g[2] - altoOjos;
      if (pos[2] < piesZ - 8 || pos[2] > piesZ + (p.crouch ? 42 : 76)) continue;
      if (Math.hypot(pos[0] - g[0], pos[1] - g[1]) <= r) return true;
    }
    return false;
  } // Cerramos método tocaHumanoCohete

  // Abrimos método: avanza todos los cohetes en vuelo en 2 subpasos y detona al chocar con paredes o humanos
  actualizarCohetes(dt, ahora) {
    if (this.cohetes.size === 0) return;
    const nav = this.navegacion();
    const posiciones = [];
    const paso = dt / 2;

    for (const cohete of this.cohetes.values()) {
      if (ahora >= cohete.expiraEn) {
        this.explotarCohete(cohete);
        continue;
      }
      let choco = false;
      for (let s = 0; s < 2; s++) {
        _hastaGranada[0] = cohete.pos[0] + cohete.vel[0] * paso;
        _hastaGranada[1] = cohete.pos[1] + cohete.vel[1] * paso;
        _hastaGranada[2] = cohete.pos[2] + cohete.vel[2] * paso;
        const tr = nav.trazarPunto(cohete.pos, _hastaGranada);
        // Un campo de fuerza en el camino lo para en seco (y el campo se rompe): ver explotarCohete
        const enCampo = this.campoEnCamino(cohete.pos, tr.fin || _hastaGranada);
        if (enCampo) {
          for (let k = 0; k < 3; k++) cohete.pos[k] = enCampo[k];
          choco = true;
          break;
        }
        if (tr.fraccion < 1 || tr.todoSolido) {
          cohete.pos[0] = tr.fin[0] + (tr.normal ? tr.normal[0] * 3 : 0);
          cohete.pos[1] = tr.fin[1] + (tr.normal ? tr.normal[1] * 3 : 0);
          cohete.pos[2] = tr.fin[2] + (tr.normal ? tr.normal[2] * 3 : 0);
          choco = true;
          break;
        }
        cohete.pos[0] = _hastaGranada[0];
        cohete.pos[1] = _hastaGranada[1];
        cohete.pos[2] = _hastaGranada[2];
        if (this.tocaHumanoCohete(cohete.pos)) {
          choco = true;
          break;
        }
      }
      if (choco) {
        this.explotarCohete(cohete);
        continue;
      }
      const m = nav.aMundo(cohete.pos);
      posiciones.push({
        id: cohete.id,
        x: Math.round(m.x * 1000) / 1000,
        y: Math.round(m.y * 1000) / 1000,
        z: Math.round(m.z * 1000) / 1000
      });
    }
    if (posiciones.length) {
      this.sala.broadcast({ type: "rocket_pos", list: posiciones });
    }
  } // Cerramos método actualizarCohetes

  // Abrimos método: punto (en el mapa) donde un cohete que va de "a" a "b" se estrella contra un campo de fuerza desde afuera; null si ninguno
  campoEnCamino(a, b) {
    if (this.camposFuerza.size === 0) return null;
    const nav = this.navegacion();
    const ma = nav.aMundo(a), mb = nav.aMundo(b);
    for (const campo of this.camposFuerza.values()) {
      const t = cruceConCampo(campo, ma.x, ma.y, ma.z, mb.x, mb.y, mb.z);
      if (t > 0) return [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * t);
    }
    return null;
  } // Cerramos método campoEnCamino

  // Abrimos método: un cohete explotó en (x, y, z). Rompe los campos que alcanza y devuelve los humanos que estaban adentro de un campo:
  // la cúpula se come esa explosión por ellos (el siguiente cohete ya los encuentra sin nada)
  cubiertosDelCohete(m) {
    const cubiertos = new Set();
    for (const campo of this.camposFuerza.values()) {
      const distancia = Math.hypot(m.x - campo.x, m.y - campo.y, m.z - campo.z) - campo.radio;
      // Explotó afuera: los de adentro no reciben nada
      if (distancia > -0.1) {
        for (const p of this.sala.players.values()) {
          if (p.alive && esRolHumano(p.role) && protegidoPorCampo(campo, p.x, piesDe(p), p.z, altoDe(p))) cubiertos.add(p);
        }
      }
      if (distancia < AJUSTE_CAMPO.ondaCohete) this.apagarCampo(campo, "roto");
    }
    return cubiertos;
  } // Cerramos método cubiertosDelCohete

  // Abrimos método: explosión del cohete del Nemesis → daño letal en área a Humanos con línea libre
  explotarCohete(cohete) {
    this.cohetes.delete(cohete.id);
    const sala = this.sala;
    const nav = this.navegacion();
    const cfg = CONFIG_BAZOOKA_NEMESIS;
    const m = nav.aMundo(cohete.pos);
    const esc = nav.escala || 0.025;
    const radioMetros = cfg.radioExplosion * esc;

    sala.broadcast({
      type: "rocket_explode",
      id: cohete.id,
      ownerId: cohete.duenoId,
      x: Math.round(m.x * 1000) / 1000,
      y: Math.round(m.y * 1000) / 1000,
      z: Math.round(m.z * 1000) / 1000,
      radius: radioMetros
    });

    if (sala.roundState !== "PLAYING") return;
    const cubiertos = this.camposFuerza.size ? this.cubiertosDelCohete(m) : null;

    const sockAtacante = cohete.dueno ? this.socketDe(cohete.dueno) : null;
    const atacante = (cohete.dueno && sockAtacante) ? cohete.dueno : null;
    let huboMuerte = false;

    for (const victima of sala.players.values()) {
      if (!victima.alive || !esRolHumano(victima.role) || (cubiertos && cubiertos.has(victima))) continue;
      const ojosV = nav.desdeMundo(victima.x, victima.y, victima.z);
      const pechoV = [ojosV[0], ojosV[1], ojosV[2] - (victima.crouch ? 12 : 20)];
      const dist = Math.hypot(pechoV[0] - cohete.pos[0], pechoV[1] - cohete.pos[1], pechoV[2] - cohete.pos[2]);
      if (dist > cfg.radioExplosion) continue;
      if (!nav.seVen(cohete.pos, ojosV) && !nav.seVen(cohete.pos, pechoV)) continue;

      const factor = Math.max(0, 1 - dist / cfg.radioExplosion);
      const danio = Math.round(cfg.danioMinBorde + (cfg.danioDirecto - cfg.danioMinBorde) * factor);
      victima.hp = Math.max(0, victima.hp - danio);

      if (victima.hp <= 0) {
        victima.alive = false;
        victima.respawnAt = 0;
        victima.deaths = (victima.deaths || 0) + 1;
        if (atacante) atacante.kills = (atacante.kills || 0) + 1;
        huboMuerte = true;
        sala.broadcast({
          type: "player_kill",
          id: victima.id,
          killerId: cohete.duenoId,
          weapon: "bazooka_nemesis",
          isHeadshot: false,
          willRespawn: false,
          respawnIn: 0
        });
        if (atacante && sockAtacante) {
          sala.otorgarRecompensa(sockAtacante, atacante, sala.premioPorBaja(victima), `${victima.role === ROLES.SURVIVOR ? "SURVIVOR" : "HUMANO"} ELIMINADO (BAZOOKA)`);
        }
        console.log(`[BAZOOKA KILL] Nemesis #${cohete.duenoId} voló a #${victima.id} (${danio} dmg, dist ${(dist * esc).toFixed(1)}m)`);
      } else {
        if (atacante && atacante.alive && sala.bots && typeof sala.bots.alSerHerido === "function") {
          sala.bots.alSerHerido(victima, atacante);
        }
        const dx = victima.x - m.x, dy = victima.y - m.y, dz = victima.z - m.z;
        const ld = Math.hypot(dx, dy, dz) || 1;
        sala.broadcast({
          type: "damage",
          attackerId: cohete.duenoId,
          targetId: victima.id,
          weapon: "bazooka_nemesis",
          hp: victima.hp,
          dmg: danio,
          isHeadshot: false,
          dx: dx / ld,
          dy: dy / ld,
          dz: dz / ld
        });
      }
    }
    if (huboMuerte) sala.verificarFinDeRonda();
  } // Cerramos método explotarCohete

  // Abrimos método: quita quemaduras/congelamientos huérfanos de un jugador al desconectarse o cambiar de rol
  limpiarJugador(p) {
    if (!p) return;
    p.quemadura = null;
    this.quemados.delete(p);
    if (p.congelado) {
      p.congelado = null;
      this.congelados.delete(p);
    }
  } // Cerramos método limpiarJugador

  // Abrimos método: entre rondas no queda nada en vuelo ni prendido
  limpiar() {
    this.enVuelo.clear();
    this.cohetes.clear();
    this.quemados.clear();
    this.congelados.clear();
    this.acumuladoQuemadura = 0;
    for (const campo of this.camposFuerza.values()) this.apagarCampo(campo, "ronda");
    // Abrimos bucle: nadie queda prendido fuego, congelado ni con bazooka en enfriamiento
    for (const p of this.sala.players.values()) {
      p.quemadura = null;
      p.bazookaListoEn = 0;
      p.bazookaActiva = false;
      if (p.congelado) {
        p.congelado = null;
        this.sala.broadcast({ type: "unfreeze", id: p.id });
      } // Cerramos condicional de aviso de descongelamiento
    } // Cerramos bucle de limpieza
  } // Cerramos método limpiar
} // Cerramos la clase GestorGranadas
