// server/src/bots/colision-bsp.js — COPIA de js/mapas/colision-bsp.js del cliente (misma física CS 1.6) para mover a los bots.
// Si cambiás la física del cliente, copiá el archivo de nuevo y dejá el "export" del final.
// Usa los mismos datos que el motor original (clipnodes): casco 1 = parado (32x32x72), casco 3 = agachado (32x32x36).
// Todo trabaja en UNIDADES DE GOLDSRC (Z arriba). No usa Three.js, así que se puede probar fuera del navegador.

// === INICIO: Colisión BSP ===

// Contenidos de las hojas del árbol de colisión
const CONTENIDO_SOLIDO = -2;
const CONTENIDO_CIELO = -6;
// Margen numérico del motor original (1/32 de unidad)
const EPSILON_DISTANCIA = 0.03125;

// Medidas del jugador de CS 1.6 en unidades (el origen es el centro de la caja)
const CASCOS_JUGADOR = {
    parado: { indice: 1, mitadAlto: 36 },
    agachado: { indice: 3, mitadAlto: 18 }
}; // Cerramos el contenedor objeto CASCOS_JUGADOR

// Parámetros de movimiento del motor (unidades)
const ALTURA_ESCALON = 18;      // sv_stepsize
const NORMAL_SUELO_MINIMA = 0.7; // Pendiente máxima caminable (~45°)

// Entidades con geometría que bloquean al jugador
const ENTIDADES_BRUSH_SOLIDAS = new Set([
    "func_wall", "func_wall_toggle", "func_breakable", "func_door", "func_door_rotating", "func_pushable",
    "func_rotating", "func_train", "func_tracktrain", "func_plat", "func_button", "func_conveyor", "func_vehicle"
]); // Cerramos el Set ENTIDADES_BRUSH_SOLIDAS

// Abrimos la función que arma el sistema de colisión a partir de lo que devolvió leerBsp30
function crearColisionBsp(datos) {
    const { buffer, lumps, planos, tiposPlano, modelos } = datos.crudo;
    const vista = new DataView(buffer);

    // Clipnodes: plano + dos hijos (índice >= 0 = otro nodo, < 0 = contenido de la hoja)
    const lC = lumps.clipnodes;
    const cantNodos = lC.largo / 8;
    const nodoPlano = new Int32Array(cantNodos);
    const nodoHijos = new Int16Array(cantNodos * 2);
    // Abrimos bucle de lectura de clipnodes
    for (let i = 0; i < cantNodos; i++) {
        nodoPlano[i] = vista.getInt32(lC.pos + i * 8, true);
        nodoHijos[i * 2] = vista.getInt16(lC.pos + i * 8 + 4, true);
        nodoHijos[i * 2 + 1] = vista.getInt16(lC.pos + i * 8 + 6, true);
    } // Cerramos bucle de clipnodes

    // Modelos que bloquean: el mundo (0) + entidades sólidas, con su desplazamiento de origen
    // Abrimos el contenedor array solidos
    const solidos = [{ modelo: modelos[0], origen: [0, 0, 0] }]; // Cerramos el contenedor array solidos
    // Abrimos el contenedor array escaleras (cajas de func_ladder en unidades)
    const escaleras = []; // Cerramos el contenedor array escaleras
    // Abrimos bucle de entidades con modelo propio
    for (const ent of datos.entidades) {
        const m = /^\*(\d+)$/.exec(ent.model || "");
        if (!m || !modelos[Number(m[1])]) continue;
        const modelo = modelos[Number(m[1])];
        const origen = (ent.origin || "0 0 0").split(/\s+/).map(Number);
        // Abrimos condicional: escaleras aparte, sólidos a la lista de colisión
        if (ent.classname === "func_ladder") {
            escaleras.push({
                min: modelo.min.map((v, k) => v + origen[k]),
                max: modelo.max.map((v, k) => v + origen[k])
            });
        } else if (ENTIDADES_BRUSH_SOLIDAS.has(ent.classname)) {
            solidos.push({ modelo, origen });
        } // Cerramos condicional de tipo de entidad
    } // Cerramos bucle de entidades

    // Techos levantados (AJUSTES_MAPAS): el techo de un túnel bajo a altura "techo" es, para cada casco, un plano
    // horizontal a "techo - mitad de alto del casco" (36 parado, 18 agachado). Dentro de la caja de ese túnel
    // corremos ese plano hacia arriba lo que se levantó el techo, así la colisión coincide con lo que se ve.
    const corrimientosPlano = new Map(); // índice de plano -> [{ x0, y0, x1, y1, subir }]
    // Abrimos bucle sobre los techos a levantar
    for (const a of datos.ajustesTechos || []) {
        // Abrimos bucle sobre las alturas que usan los cascos parado (36) y agachado (18)
        for (const mitad of [36, 18]) {
            const d = a.techo - mitad;
            // Abrimos bucle sobre los planos horizontales del mapa
            for (let p = 0; p < tiposPlano.length; p++) {
                if (tiposPlano[p] !== 2 || Math.abs(planos[p * 4 + 3] - d) > 0.01) continue;
                if (!corrimientosPlano.has(p)) corrimientosPlano.set(p, []);
                corrimientosPlano.get(p).push({ x0: a.caja[0], y0: a.caja[1], x1: a.caja[2], y1: a.caja[3], subir: a.subir });
            } // Cerramos bucle de planos
        } // Cerramos bucle de cascos
    } // Cerramos bucle de techos

    // Abrimos función: distancia de un punto a un plano (los tipos 0-2 son planos alineados a un eje)
    function distanciaPlano(indicePlano, x, y, z) {
        const tipo = tiposPlano[indicePlano];
        let d = planos[indicePlano * 4 + 3];
        if (tipo === 0) return x - d;
        if (tipo === 1) return y - d;
        // Abrimos condicional: plano de un techo levantado (solo cuenta dentro de su caja)
        if (tipo === 2 && corrimientosPlano.size && corrimientosPlano.has(indicePlano)) {
            for (const c of corrimientosPlano.get(indicePlano)) {
                if (x >= c.x0 && x <= c.x1 && y >= c.y0 && y <= c.y1) { d += c.subir; break; }
            }
        } // Cerramos condicional de techo levantado
        if (tipo === 2) return z - d;
        return planos[indicePlano * 4] * x + planos[indicePlano * 4 + 1] * y + planos[indicePlano * 4 + 2] * z - d;
    } // Cerramos función distanciaPlano

    // Abrimos función: contenido del árbol en un punto (el cielo cuenta como sólido para el jugador)
    function contenidoEnNodo(nodo, x, y, z) {
        // Abrimos bucle de descenso por el árbol
        while (nodo >= 0) {
            const lado = distanciaPlano(nodoPlano[nodo], x, y, z) < 0 ? 1 : 0;
            nodo = nodoHijos[nodo * 2 + lado];
        } // Cerramos bucle de descenso
        return nodo === CONTENIDO_CIELO ? CONTENIDO_SOLIDO : nodo;
    } // Cerramos función contenidoEnNodo

    // Abrimos función recursiva de trazado (versión del SV_RecursiveHullCheck original)
    function trazarRecursivo(raiz, nodo, f1, f2, p1x, p1y, p1z, p2x, p2y, p2z, tr) {
        // Abrimos condicional: llegamos a una hoja
        if (nodo < 0) {
            const contenido = nodo === CONTENIDO_CIELO ? CONTENIDO_SOLIDO : nodo;
            // Abrimos condicional: hoja libre o sólida
            if (contenido !== CONTENIDO_SOLIDO) {
                tr.todoSolido = false;
            } else {
                tr.empiezaSolido = true;
            } // Cerramos condicional de hoja
            return true;
        } // Cerramos condicional de hoja

        const plano = nodoPlano[nodo];
        const t1 = distanciaPlano(plano, p1x, p1y, p1z);
        const t2 = distanciaPlano(plano, p2x, p2y, p2z);

        // Abrimos condicional: el segmento entero queda de un solo lado del plano
        if (t1 >= 0 && t2 >= 0) return trazarRecursivo(raiz, nodoHijos[nodo * 2], f1, f2, p1x, p1y, p1z, p2x, p2y, p2z, tr);
        if (t1 < 0 && t2 < 0) return trazarRecursivo(raiz, nodoHijos[nodo * 2 + 1], f1, f2, p1x, p1y, p1z, p2x, p2y, p2z, tr);
        // Cerramos condicional de un solo lado

        // Cortamos el segmento un poquito antes del plano
        let frac = t1 < 0 ? (t1 + EPSILON_DISTANCIA) / (t1 - t2) : (t1 - EPSILON_DISTANCIA) / (t1 - t2);
        frac = Math.min(1, Math.max(0, frac));
        let fm = f1 + (f2 - f1) * frac;
        let mx = p1x + frac * (p2x - p1x), my = p1y + frac * (p2y - p1y), mz = p1z + frac * (p2z - p1z);
        const lado = t1 < 0 ? 1 : 0;

        // Abrimos condicional: primero el lado de donde salimos
        if (!trazarRecursivo(raiz, nodoHijos[nodo * 2 + lado], f1, fm, p1x, p1y, p1z, mx, my, mz, tr)) {
            return false;
        } // Cerramos condicional del primer lado

        // Abrimos condicional: si del otro lado no es sólido, seguimos
        if (contenidoEnNodo(nodoHijos[nodo * 2 + (lado ^ 1)], mx, my, mz) !== CONTENIDO_SOLIDO) {
            return trazarRecursivo(raiz, nodoHijos[nodo * 2 + (lado ^ 1)], fm, f2, mx, my, mz, p2x, p2y, p2z, tr);
        } // Cerramos condicional de otro lado libre

        if (tr.todoSolido) return false;

        // Chocamos: guardamos el plano (dado vuelta si veníamos de atrás)
        const s = lado ? -1 : 1;
        tr.normal[0] = planos[plano * 4] * s;
        tr.normal[1] = planos[plano * 4 + 1] * s;
        tr.normal[2] = planos[plano * 4 + 2] * s;

        // Abrimos bucle: retrocedemos hasta salir de lo sólido (errores de redondeo)
        while (contenidoEnNodo(raiz, mx, my, mz) === CONTENIDO_SOLIDO) {
            frac -= 0.1;
            // Abrimos condicional: no hay más lugar para retroceder
            if (frac < 0) {
                tr.fraccion = fm;
                tr.fin[0] = mx; tr.fin[1] = my; tr.fin[2] = mz;
                return false;
            } // Cerramos condicional de retroceso agotado
            fm = f1 + (f2 - f1) * frac;
            mx = p1x + frac * (p2x - p1x); my = p1y + frac * (p2y - p1y); mz = p1z + frac * (p2z - p1z);
        } // Cerramos bucle de retroceso

        tr.fraccion = fm;
        tr.fin[0] = mx; tr.fin[1] = my; tr.fin[2] = mz;
        return false;
    } // Cerramos función trazarRecursivo

    // Abrimos función pública: mueve la caja del casco de "a" a "b" y devuelve dónde choca primero
    function trazar(indiceCasco, a, b) {
        // Abrimos el contenedor objeto resultado
        const mejor = { fraccion: 1, fin: [b[0], b[1], b[2]], normal: [0, 0, 0], todoSolido: false, empiezaSolido: false };
        // Abrimos bucle sobre el mundo y las entidades sólidas
        for (const { modelo, origen } of solidos) {
            const raiz = modelo.nodosCasco[indiceCasco];
            const tr = { fraccion: 1, fin: [b[0], b[1], b[2]], normal: [0, 0, 0], todoSolido: true, empiezaSolido: false };
            trazarRecursivo(raiz, raiz, 0, 1,
                a[0] - origen[0], a[1] - origen[1], a[2] - origen[2],
                b[0] - origen[0], b[1] - origen[1], b[2] - origen[2], tr);
            if (tr.todoSolido) tr.empiezaSolido = true;
            // Abrimos condicional: nos quedamos con el choque más cercano
            if (tr.todoSolido || tr.fraccion < mejor.fraccion) {
                mejor.fraccion = tr.todoSolido ? 0 : tr.fraccion;
                mejor.fin = tr.todoSolido ? [a[0], a[1], a[2]] : [tr.fin[0] + origen[0], tr.fin[1] + origen[1], tr.fin[2] + origen[2]];
                mejor.normal = tr.normal;
                mejor.todoSolido = tr.todoSolido;
            } // Cerramos condicional de choque más cercano
            if (tr.empiezaSolido) mejor.empiezaSolido = true;
        } // Cerramos bucle de sólidos
        return mejor;
    } // Cerramos función trazar

    // Abrimos función pública: true si la caja del casco entra en ese punto sin tocar nada sólido
    function hayLugar(indiceCasco, p) {
        // Abrimos bucle sobre el mundo y las entidades sólidas
        for (const { modelo, origen } of solidos) {
            if (contenidoEnNodo(modelo.nodosCasco[indiceCasco], p[0] - origen[0], p[1] - origen[1], p[2] - origen[2]) === CONTENIDO_SOLIDO) return false;
        } // Cerramos bucle de sólidos
        return true;
    } // Cerramos función hayLugar

    // --- Techos levantados para el casco de parado: en un túnel de 64 de alto el mapa compilado no tiene ningún
    // lugar libre para el casco de parado (72), así que no hay techo que correr. Pero la caja de parado es exactamente
    // dos cajas de agachado (36) una arriba de la otra: dentro de esas zonas probamos el casco de agachado (que sí
    // tiene el techo corrido) 18 unidades más abajo y 18 más arriba. Afuera de las zonas no cambia nada.
    const zonasTechos = (datos.ajustesTechos || []).map((a) => a.caja);
    // Abrimos función: ¿el rectángulo (x, y) entre a y b toca alguna zona de techo levantado? (con margen del casco)
    function tocaZonaTecho(a, b) {
        const x0 = Math.min(a[0], b[0]) - 16, x1 = Math.max(a[0], b[0]) + 16;
        const y0 = Math.min(a[1], b[1]) - 16, y1 = Math.max(a[1], b[1]) + 16;
        return zonasTechos.some((c) => x1 >= c[0] && x0 <= c[2] && y1 >= c[1] && y0 <= c[3]);
    } // Cerramos función tocaZonaTecho
    const CASCO_PARADO = 1, CASCO_AGACHADO = 3;
    // Abrimos función: trazado del casco de parado armado con dos de agachado (abajo y arriba)
    function trazarParadoCompuesto(a, b) {
        const abajo = trazar(CASCO_AGACHADO, [a[0], a[1], a[2] - 18], [b[0], b[1], b[2] - 18]);
        const arriba = trazar(CASCO_AGACHADO, [a[0], a[1], a[2] + 18], [b[0], b[1], b[2] + 18]);
        const r = arriba.fraccion < abajo.fraccion ? arriba : abajo;
        const f = r.fraccion;
        // Abrimos el contenedor objeto resultado (el fin vuelve al centro del casco de parado)
        return {
            fraccion: f,
            fin: (abajo.todoSolido || arriba.todoSolido) ? [a[0], a[1], a[2]] : [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f],
            normal: r.normal,
            todoSolido: abajo.todoSolido || arriba.todoSolido,
            empiezaSolido: abajo.empiezaSolido || arriba.empiezaSolido
        }; // Cerramos el contenedor objeto resultado
    } // Cerramos función trazarParadoCompuesto
    // Abrimos función pública: trazado que usa el casco compuesto dentro de las zonas de techo levantado
    function trazarConTechos(indiceCasco, a, b) {
        if (indiceCasco === CASCO_PARADO && zonasTechos.length && tocaZonaTecho(a, b)) return trazarParadoCompuesto(a, b);
        return trazar(indiceCasco, a, b);
    } // Cerramos función trazarConTechos
    // Abrimos función pública: ¿hay lugar? (casco compuesto dentro de las zonas de techo levantado)
    function hayLugarConTechos(indiceCasco, p) {
        if (indiceCasco === CASCO_PARADO && zonasTechos.length && tocaZonaTecho(p, p)) {
            return hayLugar(CASCO_AGACHADO, [p[0], p[1], p[2] - 18]) && hayLugar(CASCO_AGACHADO, [p[0], p[1], p[2] + 18]);
        } // Cerramos condicional de zona
        return hayLugar(indiceCasco, p);
    } // Cerramos función hayLugarConTechos

    return { trazar: trazarConTechos, hayLugar: hayLugarConTechos, escaleras };
} // Cerramos la función crearColisionBsp

// Abrimos función auxiliar: quita de la velocidad la parte que va contra el plano (como PM_ClipVelocity)
function recortarVelocidadBsp(vel, normal, rebote = 1.0) {
    const contra = (vel[0] * normal[0] + vel[1] * normal[1] + vel[2] * normal[2]) * rebote;
    // Abrimos bucle de ejes
    for (let k = 0; k < 3; k++) {
        vel[k] -= normal[k] * contra;
        if (vel[k] > -0.1 && vel[k] < 0.1) vel[k] = 0;
    } // Cerramos bucle de ejes
} // Cerramos función recortarVelocidadBsp

// Abrimos función: mueve el origen deslizando por paredes (como PM_FlyMove), hasta 4 choques por paso
function deslizarBsp(col, casco, origen, vel, dt) {
    let tiempo = dt;
    // Abrimos el contenedor array de planos tocados en este paso
    const planosTocados = []; // Cerramos el contenedor array planosTocados
    const velInicial = vel.slice();
    let chocoPiso = false;
    // Abrimos bucle de rebotes
    for (let intento = 0; intento < 4; intento++) {
        if (!vel[0] && !vel[1] && !vel[2]) break;
        const fin = [origen[0] + vel[0] * tiempo, origen[1] + vel[1] * tiempo, origen[2] + vel[2] * tiempo];
        const tr = col.trazar(casco, origen, fin);
        // Abrimos condicional: quedamos trabados dentro de algo sólido
        if (tr.todoSolido) {
            vel[0] = vel[1] = 0;
            vel[2] = 0;
            return { trabado: true, chocoPiso };
        } // Cerramos condicional de trabado
        // Abrimos condicional: avanzamos lo que se pudo
        if (tr.fraccion > 0) {
            origen[0] = tr.fin[0]; origen[1] = tr.fin[1]; origen[2] = tr.fin[2];
            planosTocados.length = 0;
        } // Cerramos condicional de avance
        if (tr.fraccion === 1) break;
        if (tr.normal[2] >= NORMAL_SUELO_MINIMA) chocoPiso = true;
        tiempo -= tiempo * tr.fraccion;
        planosTocados.push(tr.normal.slice());

        // Recortamos contra el último plano y verificamos que no empuje contra los anteriores
        recortarVelocidadBsp(vel, tr.normal);
        // Abrimos condicional: esquina entre dos planos -> nos deslizamos por la arista
        if (planosTocados.length >= 2) {
            const [a, b] = planosTocados.slice(-2);
            const arista = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
            const largo = Math.hypot(arista[0], arista[1], arista[2]) || 1;
            const d = (arista[0] * vel[0] + arista[1] * vel[1] + arista[2] * vel[2]) / (largo * largo);
            vel[0] = arista[0] * d; vel[1] = arista[1] * d; vel[2] = arista[2] * d;
        } // Cerramos condicional de esquina
        // Abrimos condicional: si quedamos yendo para atrás, frenamos (evita temblores en rincones)
        if (vel[0] * velInicial[0] + vel[1] * velInicial[1] + vel[2] * velInicial[2] <= 0) {
            vel[0] = vel[1] = vel[2] = 0;
            break;
        } // Cerramos condicional de rebote hacia atrás
    } // Cerramos bucle de rebotes
    return { trabado: false, chocoPiso };
} // Cerramos función deslizarBsp

// Abrimos la función principal de movimiento (todo en unidades de GoldSrc)
// estado = { origen: [x,y,z] centro de la caja, vel: [x,y,z], enSuelo, agachado (pedido), agachadoReal }
// Devuelve { enSuelo, agachado, subioEscalon (unidades), aterrizo (velocidad z previa) }
function moverJugadorBsp(col, estado, dt) {
    const origen = estado.origen;
    const vel = estado.vel;
    const enSueloAntes = estado.enSuelo;
    let agachado = estado.agachadoReal;

    // --- Agacharse / pararse (al pararse verificamos que haya lugar sobre la cabeza)
    // Abrimos condicional de cambio de postura
    if (estado.agachado && !agachado) {
        // Pasamos al casco bajo manteniendo los pies en el mismo lugar (en el aire se encogen las piernas)
        if (estado.enSuelo) origen[2] -= CASCOS_JUGADOR.parado.mitadAlto - CASCOS_JUGADOR.agachado.mitadAlto;
        agachado = true;
    } else if (!estado.agachado && agachado) {
        const delta = CASCOS_JUGADOR.parado.mitadAlto - CASCOS_JUGADOR.agachado.mitadAlto;
        const candidato = [origen[0], origen[1], origen[2] + (estado.enSuelo ? delta : 0)];
        // Abrimos condicional: solo nos paramos si entra la caja de parado
        if (col.hayLugar(CASCOS_JUGADOR.parado.indice, candidato)) {
            origen[2] = candidato[2];
            agachado = false;
        } // Cerramos condicional de lugar para pararse
    } // Cerramos condicional de cambio de postura
    const casco = agachado ? CASCOS_JUGADOR.agachado.indice : CASCOS_JUGADOR.parado.indice;

    // Abrimos condicional: si quedamos metidos en algo sólido, buscamos el lugar libre más cercano (PM_CheckStuck)
    if (!col.hayLugar(casco, origen)) {
        destrabarBsp(col, casco, origen);
    } // Cerramos condicional de destrabe

    const velZPrevia = vel[2];
    let subioEscalon = 0;

    // Abrimos condicional: caminando en el piso usamos la lógica de escalones; en el aire, deslizamiento simple
    if (estado.enSuelo && vel[2] <= 0) {
        vel[2] = 0;
        const inicio = origen.slice();
        const velInicio = vel.slice();

        // Intento 1: movimiento directo
        deslizarBsp(col, casco, origen, vel, dt);
        const abajoO = origen.slice(), abajoV = vel.slice();

        // Intento 2: subimos un escalón, nos movemos y volvemos a bajar
        const o2 = inicio.slice(), v2 = velInicio.slice();
        const arriba = col.trazar(casco, o2, [o2[0], o2[1], o2[2] + ALTURA_ESCALON]);
        if (!arriba.todoSolido) { o2[0] = arriba.fin[0]; o2[1] = arriba.fin[1]; o2[2] = arriba.fin[2]; }
        deslizarBsp(col, casco, o2, v2, dt);
        const bajada = col.trazar(casco, o2, [o2[0], o2[1], o2[2] - ALTURA_ESCALON - (o2[2] - inicio[2])]);
        let usarEscalon = false;
        // Abrimos condicional: el escalón vale si aterrizamos sobre piso caminable y avanzamos más
        if (!bajada.todoSolido && bajada.fraccion < 1 && bajada.normal[2] >= NORMAL_SUELO_MINIMA) {
            const d1 = (abajoO[0] - inicio[0]) ** 2 + (abajoO[1] - inicio[1]) ** 2;
            const d2 = (bajada.fin[0] - inicio[0]) ** 2 + (bajada.fin[1] - inicio[1]) ** 2;
            usarEscalon = d2 > d1 + 0.01;
        } // Cerramos condicional de escalón válido
        // Abrimos condicional: aplicamos el resultado elegido
        if (usarEscalon) {
            subioEscalon = bajada.fin[2] - inicio[2];
            origen[0] = bajada.fin[0]; origen[1] = bajada.fin[1]; origen[2] = bajada.fin[2];
            vel[0] = v2[0]; vel[1] = v2[1]; vel[2] = 0;
        } else {
            origen[0] = abajoO[0]; origen[1] = abajoO[1]; origen[2] = abajoO[2];
            vel[0] = abajoV[0]; vel[1] = abajoV[1]; vel[2] = abajoV[2];
        } // Cerramos condicional de resultado
    } else {
        deslizarBsp(col, casco, origen, vel, dt);
    } // Cerramos condicional de piso vs aire

    // --- ¿Estamos parados sobre algo? (miramos 2 unidades abajo; si veníamos caminando, "pegamos" al piso al bajar escalones)
    let enSuelo = false;
    // Abrimos condicional: solo buscamos piso si no venimos subiendo rápido (como PM_CategorizePosition: más de
    // 180 u/s hacia arriba es un salto). Caminando cuesta arriba la velocidad queda apenas positiva al deslizar por la
    // rampa: antes eso contaba como "en el aire" y el jugador casi no podía avanzar (frenaba el control aéreo)
    if (vel[2] <= 180) {
        const distancia = estado.enSuelo ? ALTURA_ESCALON : 2;
        const abajo = col.trazar(casco, origen, [origen[0], origen[1], origen[2] - distancia]);
        // Abrimos condicional: piso caminable debajo
        if (!abajo.todoSolido && abajo.fraccion < 1 && abajo.normal[2] >= NORMAL_SUELO_MINIMA) {
            enSuelo = true;
            // Abrimos condicional: bajamos pegados al piso (escalones hacia abajo) sin "volar"
            if (estado.enSuelo || abajo.fraccion * distancia <= 2) {
                if (estado.enSuelo) subioEscalon += abajo.fin[2] - origen[2];
                origen[2] = abajo.fin[2];
            } // Cerramos condicional de pegado al piso
            vel[2] = 0;
        } // Cerramos condicional de piso caminable
    } // Cerramos condicional de búsqueda de piso

    estado.agachadoReal = agachado;
    estado.enSuelo = enSuelo;
    return { enSuelo, agachado, subioEscalon, aterrizo: (!enSueloAntes && enSuelo) ? velZPrevia : 0 };
} // Cerramos la función moverJugadorBsp

// Abrimos función: prueba pequeños desplazamientos hasta encontrar lugar libre (como PM_CheckStuck del motor)
function destrabarBsp(col, casco, origen) {
    // Abrimos bucle de distancias crecientes (0.125 a 8 unidades)
    for (let distancia = 0.125; distancia <= 8; distancia *= 2) {
        // Abrimos bucle sobre las 26 direcciones alrededor (primero hacia arriba)
        for (const dz of [1, 0, -1]) {
            for (const dx of [0, 1, -1]) {
                for (const dy of [0, 1, -1]) {
                    if (!dx && !dy && !dz) continue;
                    const prueba = [origen[0] + dx * distancia, origen[1] + dy * distancia, origen[2] + dz * distancia];
                    // Abrimos condicional: encontramos lugar libre
                    if (col.hayLugar(casco, prueba)) {
                        origen[0] = prueba[0]; origen[1] = prueba[1]; origen[2] = prueba[2];
                        return true;
                    } // Cerramos condicional de lugar libre
                }
            }
        } // Cerramos bucle de direcciones
    } // Cerramos bucle de distancias
    return false;
} // Cerramos función destrabarBsp

// Abrimos función: true si la caja del jugador toca alguna escalera (func_ladder)
function tocaEscaleraBsp(col, origen, agachado) {
    const mitadAlto = agachado ? CASCOS_JUGADOR.agachado.mitadAlto : CASCOS_JUGADOR.parado.mitadAlto;
    // Abrimos bucle de escaleras (media caja de 16 + 4 unidades de margen: muchas escaleras están pegadas a una pared sólida)
    for (const e of col.escaleras) {
        if (origen[0] + 20 > e.min[0] && origen[0] - 20 < e.max[0] &&
            origen[1] + 20 > e.min[1] && origen[1] - 20 < e.max[1] &&
            origen[2] + mitadAlto + 1 > e.min[2] && origen[2] - mitadAlto - 1 < e.max[2]) return true;
    } // Cerramos bucle de escaleras
    return false;
} // Cerramos función tocaEscaleraBsp

// === FIN: Colisión BSP ===

// === INICIO: Movimiento estilo CS 1.6 (pm_shared) ===

// Abrimos el contenedor objeto con las cvars de movimiento por defecto de CS 1.6 (unidades/segundo)
const CVARS_MOVIMIENTO_CS = {
    gravedad: 800,          // sv_gravity
    friccion: 4,            // sv_friction
    velocidadFreno: 75,     // sv_stopspeed
    aceleracion: 5,         // sv_accelerate
    aceleracionAire: 10,    // sv_airaccelerate
    velocidadMax: 250,      // sv_maxspeed / cuchillo
    topeAire: 30,           // límite de "wishspeed" en el aire (permite strafear como en CS)
    salto: Math.sqrt(2 * 800 * 45), // 268 u/s: salto de 45 unidades
    factorAgachado: 0.333,  // PLAYER_DUCKING_MULTIPLIER
    factorCaminar: 0.52,    // SHIFT camina (silencioso) como en CS
    velocidadEscalera: 200  // MAX_CLIMB_SPEED
}; // Cerramos el contenedor objeto CVARS_MOVIMIENTO_CS

// Abrimos función: aceleración en el piso (PM_Accelerate) o en el aire (PM_AirAccelerate)
function acelerarCS(vel, dirX, dirY, velDeseada, aceleracion, dt, tope = Infinity) {
    const velTope = Math.min(velDeseada, tope);
    const actual = vel[0] * dirX + vel[1] * dirY;
    const falta = velTope - actual;
    // Abrimos condicional: ya vamos a esa velocidad o más rápido en esa dirección
    if (falta <= 0) {
        return;
    } // Cerramos condicional de velocidad alcanzada
    const suma = Math.min(aceleracion * dt * velDeseada, falta);
    vel[0] += suma * dirX;
    vel[1] += suma * dirY;
} // Cerramos función acelerarCS

// Abrimos la función principal: un paso de movimiento como CS 1.6 (todo en unidades de GoldSrc)
// ent = { adelante, lado (-1..1), dirX, dirY (adelante horizontal), saltar (recién apretado), agachar, caminar,
//         multVelocidad, multGravedad, mirandoArriba (para escaleras) }
function simularMovimientoCS(col, est, ent, dt) {
    const cv = CVARS_MOVIMIENTO_CS;
    const vel = est.vel;
    est.agachado = ent.agachar;

    // Dirección deseada: adelante/atrás + costados (derecha = (dirY, -dirX))
    let wx = ent.dirX * ent.adelante + ent.dirY * ent.lado;
    let wy = ent.dirY * ent.adelante - ent.dirX * ent.lado;
    const largo = Math.hypot(wx, wy);
    if (largo > 0) { wx /= largo; wy /= largo; }
    const multVel = ent.multVelocidad ?? 1;
    let velDeseada = largo > 0 ? cv.velocidadMax * multVel : 0;
    if (est.agachadoReal && est.enSuelo) velDeseada *= cv.factorAgachado;
    else if (ent.caminar) velDeseada *= cv.factorCaminar;

    // --- Escaleras: sin gravedad, W sube mirando arriba y baja mirando abajo
    const enEscalera = !ent.saltar && tocaEscaleraBsp(col, est.origen, est.agachadoReal);
    // Abrimos condicional: movimiento en escalera
    if (enEscalera) {
        const sentido = ent.mirandoArriba ? 1 : -1;
        vel[2] = ent.adelante * sentido * cv.velocidadEscalera * multVel;
        vel[0] = wx * velDeseada * 0.6;
        vel[1] = wy * velDeseada * 0.6;
        const res = moverJugadorBsp(col, est, dt);
        res.enEscalera = true;
        return res;
    } // Cerramos condicional de escalera

    // --- Salto (hay que soltar y volver a apretar, como en CS)
    // Abrimos condicional de salto
    if (ent.saltar && est.enSuelo) {
        vel[2] = cv.salto;
        est.enSuelo = false;
    } // Cerramos condicional de salto

    // Abrimos condicional: fricción + aceleración en el piso, o control aéreo
    if (est.enSuelo) {
        const rapidez = Math.hypot(vel[0], vel[1]);
        // Abrimos condicional: fricción (PM_Friction)
        if (rapidez > 0.1) {
            const control = Math.max(rapidez, cv.velocidadFreno);
            const nueva = Math.max(0, rapidez - control * cv.friccion * dt);
            vel[0] *= nueva / rapidez;
            vel[1] *= nueva / rapidez;
        } else {
            vel[0] = vel[1] = 0;
        } // Cerramos condicional de fricción
        acelerarCS(vel, wx, wy, velDeseada, cv.aceleracion, dt);
    } else {
        acelerarCS(vel, wx, wy, velDeseada, cv.aceleracionAire, dt, cv.topeAire);
    } // Cerramos condicional de piso vs aire

    // Gravedad (la del rol: Nemesis 0.6, Zombie 0.92...): mitad antes y mitad después del movimiento, como el motor
    const gravedadPaso = cv.gravedad * (ent.multGravedad || 1) * dt;
    vel[2] -= gravedadPaso / 2;

    const res = moverJugadorBsp(col, est, dt);
    // Abrimos condicional: segunda mitad de la gravedad solo si seguimos en el aire
    if (!res.enSuelo) {
        vel[2] -= gravedadPaso / 2;
    } // Cerramos condicional de segunda mitad
    res.enEscalera = false;
    return res;
} // Cerramos la función simularMovimientoCS

// === FIN: Movimiento estilo CS 1.6 ===

export { crearColisionBsp, simularMovimientoCS, CASCOS_JUGADOR, CVARS_MOVIMIENTO_CS };
