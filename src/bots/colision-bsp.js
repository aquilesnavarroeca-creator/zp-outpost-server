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

    // Modelos que bloquean: el mundo (0) + entidades sólidas con AABB precalculado para broadphase
    // Abrimos el contenedor array solidos
    const solidos = [{ modelo: modelos[0], origen: [0, 0, 0], esMundo: true, minX: -Infinity, minY: -Infinity, minZ: -Infinity, maxX: Infinity, maxY: Infinity, maxZ: Infinity }]; // Cerramos el contenedor array solidos
    // Abrimos el contenedor array escaleras (cajas de func_ladder en unidades)
    const escaleras = []; // Cerramos el contenedor array escaleras
    // Abrimos bucle de entidades con modelo propio
    for (const ent of datos.entidades) {
        const m = /^\*(\d+)$/.exec(ent.model || "");
        if (!m || !modelos[Number(m[1])]) continue;
        const modelo = modelos[Number(m[1])];
        const origen = (ent.origin || "0 0 0").split(/\s+/).map(Number);
        // Abrimos condicional: escaleras aparte, sólidos con casco válido a la lista de colisión
        if (ent.classname === "func_ladder") {
            escaleras.push({
                min: modelo.min.map((v, k) => v + origen[k]),
                max: modelo.max.map((v, k) => v + origen[k])
            });
        } else if (ENTIDADES_BRUSH_SOLIDAS.has(ent.classname)) {
            if (ent.zhlt_noclip === "1" || ent.zhlt_invisible === "1") continue;
            const nc = modelo.nodosCasco;
            if (nc && nc[1] === -1 && nc[2] === -1 && nc[3] === -1) continue;
            solidos.push({
                modelo,
                origen,
                esMundo: false,
                minX: modelo.min[0] + origen[0],
                minY: modelo.min[1] + origen[1],
                minZ: modelo.min[2] + origen[2],
                maxX: modelo.max[0] + origen[0],
                maxY: modelo.max[1] + origen[1],
                maxZ: modelo.max[2] + origen[2]
            });
        } // Cerramos condicional de tipo de entidad
    } // Cerramos bucle de entidades

    // Techos levantados (AJUSTES_MAPAS): array plano por índice de plano (evita Map.has/get en cada nodo del árbol)
    const corrimientosPorPlano = new Array(tiposPlano.length);
    let tieneCorrimientos = false;
    // Abrimos bucle sobre los techos a levantar
    for (const a of datos.ajustesTechos || []) {
        // Abrimos bucle sobre las alturas que usan los cascos parado (36) y agachado (18)
        for (const mitad of [36, 18]) {
            const d = a.techo - mitad;
            // Abrimos bucle sobre los planos horizontales del mapa
            for (let p = 0; p < tiposPlano.length; p++) {
                if (tiposPlano[p] !== 2 || Math.abs(planos[p * 4 + 3] - d) > 0.01) continue;
                if (!corrimientosPorPlano[p]) corrimientosPorPlano[p] = [];
                corrimientosPorPlano[p].push({ x0: a.caja[0], y0: a.caja[1], x1: a.caja[2], y1: a.caja[3], subir: a.subir });
                tieneCorrimientos = true;
            } // Cerramos bucle de planos
        } // Cerramos bucle de cascos
    } // Cerramos bucle de techos

    // Abrimos función: distancia de un punto a un plano (los tipos 0-2 son planos alineados a un eje)
    function distanciaPlano(indicePlano, x, y, z) {
        const tipo = tiposPlano[indicePlano];
        let d = planos[indicePlano * 4 + 3];
        if (tipo === 0) return x - d;
        if (tipo === 1) return y - d;
        if (tipo === 2) {
            // Abrimos condicional: plano de un techo levantado (solo cuenta dentro de su caja)
            if (tieneCorrimientos) {
                const lista = corrimientosPorPlano[indicePlano];
                if (lista) {
                    for (let i = 0; i < lista.length; i++) {
                        const c = lista[i];
                        if (x >= c.x0 && x <= c.x1 && y >= c.y0 && y <= c.y1) { d += c.subir; break; }
                    }
                }
            } // Cerramos condicional de techo levantado
            return z - d;
        }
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

    // Objeto de trabajo reutilizado en cada sólido dentro de trazar (evita 25 alocaciones por trazado)
    const trScratch = { fraccion: 1, fin: [0, 0, 0], normal: [0, 0, 0], todoSolido: true, empiezaSolido: false };

    // Abrimos función pública: mueve la caja del casco de "a" a "b" y devuelve dónde choca primero
    // Parámetro opcional "out" reutilizable para cero alocaciones en bucles calientes
    function trazar(indiceCasco, a, b, out = null) {
        const ax = a[0], ay = a[1], az = a[2];
        const bx = b[0], by = b[1], bz = b[2];
        const padXY = indiceCasco === 0 ? 2 : (indiceCasco === 2 ? 36 : 18);
        const padZ = indiceCasco === 0 ? 2 : (indiceCasco === 3 ? 20 : 38);
        const segMinX = (ax < bx ? ax : bx) - padXY, segMaxX = (ax > bx ? ax : bx) + padXY;
        const segMinY = (ay < by ? ay : by) - padXY, segMaxY = (ay > by ? ay : by) + padXY;
        const segMinZ = (az < bz ? az : bz) - padZ, segMaxZ = (az > bz ? az : bz) + padZ;

        // Abrimos el contenedor objeto resultado (reutiliza "out" si fue provisto)
        let mejor;
        if (out) {
            mejor = out;
            mejor.fraccion = 1;
            mejor.fin[0] = bx; mejor.fin[1] = by; mejor.fin[2] = bz;
            mejor.normal[0] = 0; mejor.normal[1] = 0; mejor.normal[2] = 0;
            mejor.todoSolido = false;
            mejor.empiezaSolido = false;
        } else {
            mejor = { fraccion: 1, fin: [bx, by, bz], normal: [0, 0, 0], todoSolido: false, empiezaSolido: false };
        }
        // Abrimos bucle sobre el mundo y las entidades sólidas (con rechazo AABB)
        for (let i = 0; i < solidos.length; i++) {
            const s = solidos[i];
            if (!s.esMundo) {
                if (segMaxX < s.minX || segMinX > s.maxX || segMaxY < s.minY || segMinY > s.maxY || segMaxZ < s.minZ || segMinZ > s.maxZ) continue;
            }
            const raiz = s.modelo.nodosCasco[indiceCasco];
            if (raiz === -1) continue;
            const ox = s.origen[0], oy = s.origen[1], oz = s.origen[2];
            trScratch.fraccion = 1;
            trScratch.fin[0] = bx - ox; trScratch.fin[1] = by - oy; trScratch.fin[2] = bz - oz;
            trScratch.normal[0] = 0; trScratch.normal[1] = 0; trScratch.normal[2] = 0;
            trScratch.todoSolido = true;
            trScratch.empiezaSolido = false;
            trazarRecursivo(raiz, raiz, 0, 1,
                ax - ox, ay - oy, az - oz,
                bx - ox, by - oy, bz - oz, trScratch);
            if (trScratch.todoSolido) trScratch.empiezaSolido = true;
            // Abrimos condicional: nos quedamos con el choque más cercano
            if (trScratch.todoSolido || trScratch.fraccion < mejor.fraccion) {
                mejor.fraccion = trScratch.todoSolido ? 0 : trScratch.fraccion;
                if (trScratch.todoSolido) {
                    mejor.fin[0] = ax; mejor.fin[1] = ay; mejor.fin[2] = az;
                } else {
                    mejor.fin[0] = trScratch.fin[0] + ox; mejor.fin[1] = trScratch.fin[1] + oy; mejor.fin[2] = trScratch.fin[2] + oz;
                }
                mejor.normal[0] = trScratch.normal[0]; mejor.normal[1] = trScratch.normal[1]; mejor.normal[2] = trScratch.normal[2];
                mejor.todoSolido = trScratch.todoSolido;
            } // Cerramos condicional de choque más cercano
            if (trScratch.empiezaSolido) mejor.empiezaSolido = true;
        } // Cerramos bucle de sólidos
        return mejor;
    } // Cerramos función trazar

    // Abrimos función pública: true si la caja del casco entra en ese punto sin tocar nada sólido
    function hayLugar(indiceCasco, p) {
        const px = p[0], py = p[1], pz = p[2];
        const padXY = indiceCasco === 0 ? 2 : (indiceCasco === 2 ? 36 : 18);
        const padZ = indiceCasco === 0 ? 2 : (indiceCasco === 3 ? 20 : 38);
        // Abrimos bucle sobre el mundo y las entidades sólidas (con rechazo AABB)
        for (let i = 0; i < solidos.length; i++) {
            const s = solidos[i];
            if (!s.esMundo) {
                if (px + padXY < s.minX || px - padXY > s.maxX || py + padXY < s.minY || py - padXY > s.maxY || pz + padZ < s.minZ || pz - padZ > s.maxZ) continue;
            }
            const raiz = s.modelo.nodosCasco[indiceCasco];
            if (raiz === -1) continue;
            if (contenidoEnNodo(raiz, px - s.origen[0], py - s.origen[1], pz - s.origen[2]) === CONTENIDO_SOLIDO) return false;
        } // Cerramos bucle de sólidos
        return true;
    } // Cerramos función hayLugar

    // --- Techos levantados para el casco de parado: en un túnel de 64 de alto el mapa compilado no tiene ningún
    // lugar libre para el casco de parado (72), así que no hay techo que correr. Pero la caja de parado es exactamente
    // dos cajas de agachado (36) una arriba de la otra: dentro de esas zonas probamos el casco de agachado (que sí
    // tiene el techo corrido) 18 unidades más abajo y 18 más arriba. Afuera de las zonas no cambia nada.
    const zonasTechos = (datos.ajustesTechos || []).map((a) => a.caja);
    let ztMinX = Infinity, ztMinY = Infinity, ztMaxX = -Infinity, ztMaxY = -Infinity;
    for (let i = 0; i < zonasTechos.length; i++) {
        const c = zonasTechos[i];
        if (c[0] < ztMinX) ztMinX = c[0];
        if (c[1] < ztMinY) ztMinY = c[1];
        if (c[2] > ztMaxX) ztMaxX = c[2];
        if (c[3] > ztMaxY) ztMaxY = c[3];
    }
    const _aComp = [0, 0, 0], _bComp = [0, 0, 0], _pComp = [0, 0, 0];
    // Abrimos función: ¿el rectángulo (x, y) entre a y b toca alguna zona de techo levantado? (con margen del casco)
    function tocaZonaTecho(a, b) {
        const x0 = (a[0] < b[0] ? a[0] : b[0]) - 16, x1 = (a[0] > b[0] ? a[0] : b[0]) + 16;
        const y0 = (a[1] < b[1] ? a[1] : b[1]) - 16, y1 = (a[1] > b[1] ? a[1] : b[1]) + 16;
        if (x1 < ztMinX || x0 > ztMaxX || y1 < ztMinY || y0 > ztMaxY) return false;
        for (let i = 0; i < zonasTechos.length; i++) {
            const c = zonasTechos[i];
            if (x1 >= c[0] && x0 <= c[2] && y1 >= c[1] && y0 <= c[3]) return true;
        }
        return false;
    } // Cerramos función tocaZonaTecho
    const CASCO_PARADO = 1, CASCO_AGACHADO = 3;
    const _trCompAbajo = { fraccion: 1, fin: [0, 0, 0], normal: [0, 0, 0], todoSolido: false, empiezaSolido: false };
    const _trCompArriba = { fraccion: 1, fin: [0, 0, 0], normal: [0, 0, 0], todoSolido: false, empiezaSolido: false };
    // Abrimos función: trazado del casco de parado armado con dos de agachado (abajo y arriba)
    function trazarParadoCompuesto(a, b, out = null) {
        _aComp[0] = a[0]; _aComp[1] = a[1]; _aComp[2] = a[2] - 18;
        _bComp[0] = b[0]; _bComp[1] = b[1]; _bComp[2] = b[2] - 18;
        const abajo = trazar(CASCO_AGACHADO, _aComp, _bComp, _trCompAbajo);
        _aComp[2] = a[2] + 18; _bComp[2] = b[2] + 18;
        const arriba = trazar(CASCO_AGACHADO, _aComp, _bComp, _trCompArriba);
        const r = arriba.fraccion < abajo.fraccion ? arriba : abajo;
        const f = r.fraccion;
        const todoSolido = abajo.todoSolido || arriba.todoSolido;
        const empiezaSolido = abajo.empiezaSolido || arriba.empiezaSolido;
        const fx = todoSolido ? a[0] : a[0] + (b[0] - a[0]) * f;
        const fy = todoSolido ? a[1] : a[1] + (b[1] - a[1]) * f;
        const fz = todoSolido ? a[2] : a[2] + (b[2] - a[2]) * f;
        if (out) {
            out.fraccion = f;
            out.fin[0] = fx; out.fin[1] = fy; out.fin[2] = fz;
            out.normal[0] = r.normal[0]; out.normal[1] = r.normal[1]; out.normal[2] = r.normal[2];
            out.todoSolido = todoSolido;
            out.empiezaSolido = empiezaSolido;
            return out;
        }
        // Abrimos el contenedor objeto resultado (el fin vuelve al centro del casco de parado)
        return {
            fraccion: f,
            fin: [fx, fy, fz],
            normal: [r.normal[0], r.normal[1], r.normal[2]],
            todoSolido,
            empiezaSolido
        }; // Cerramos el contenedor objeto resultado
    } // Cerramos función trazarParadoCompuesto
    // Abrimos función pública: trazado que usa el casco compuesto dentro de las zonas de techo levantado (propaga scratch out)
    function trazarConTechos(indiceCasco, a, b, out = null) {
        if (indiceCasco === CASCO_PARADO && zonasTechos.length && tocaZonaTecho(a, b)) return trazarParadoCompuesto(a, b, out);
        return trazar(indiceCasco, a, b, out);
    } // Cerramos función trazarConTechos
    // Abrimos función pública: ¿hay lugar? (casco compuesto dentro de las zonas de techo levantado)
    function hayLugarConTechos(indiceCasco, p) {
        if (indiceCasco === CASCO_PARADO && zonasTechos.length && tocaZonaTecho(p, p)) {
            _pComp[0] = p[0]; _pComp[1] = p[1]; _pComp[2] = p[2] - 18;
            if (!hayLugar(CASCO_AGACHADO, _pComp)) return false;
            _pComp[2] = p[2] + 18;
            return hayLugar(CASCO_AGACHADO, _pComp);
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

// Buffers temporales reutilizados por deslizarBsp / moverJugadorBsp / destrabarBsp (evitan GC en 20-120 Hz)
const _finDeslizar = [0, 0, 0];
const _planosDeslizar = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]];
const _resDeslizar = { trabado: false, chocoPiso: false, choco: false };
const _candBsp = [0, 0, 0];
const _finBsp = [0, 0, 0];
const _o2Bsp = [0, 0, 0];
const _v2Bsp = [0, 0, 0];
const _pruebaDestrabe = [0, 0, 0];
const _DIRS_DESTRABE_Z = [1, 0, -1];
const _DIRS_DESTRABE_XY = [0, 1, -1];
const _trOutDeslizar = { fraccion: 1, fin: [0, 0, 0], normal: [0, 0, 0], todoSolido: false, empiezaSolido: false };
const _trOutMover = { fraccion: 1, fin: [0, 0, 0], normal: [0, 0, 0], todoSolido: false, empiezaSolido: false };
const _resMoverBsp = { enSuelo: false, agachado: false, subioEscalon: 0, aterrizo: 0 };

// Abrimos función: mueve el origen deslizando por paredes (como PM_FlyMove), hasta 4 choques por paso
function deslizarBsp(col, casco, origen, vel, dt) {
    let tiempo = dt;
    let cantPlanos = 0;
    const vi0 = vel[0], vi1 = vel[1], vi2 = vel[2];
    let chocoPiso = false;
    let choco = false;
    // Abrimos bucle de rebotes
    for (let intento = 0; intento < 4; intento++) {
        if (!vel[0] && !vel[1] && !vel[2]) break;
        _finDeslizar[0] = origen[0] + vel[0] * tiempo;
        _finDeslizar[1] = origen[1] + vel[1] * tiempo;
        _finDeslizar[2] = origen[2] + vel[2] * tiempo;
        const tr = col.trazar(casco, origen, _finDeslizar, _trOutDeslizar);
        // Abrimos condicional: quedamos trabados dentro de algo sólido
        if (tr.todoSolido) {
            vel[0] = vel[1] = vel[2] = 0;
            _resDeslizar.trabado = true; _resDeslizar.chocoPiso = chocoPiso; _resDeslizar.choco = true;
            return _resDeslizar;
        } // Cerramos condicional de trabado
        // Abrimos condicional: avanzamos lo que se pudo
        if (tr.fraccion > 0) {
            origen[0] = tr.fin[0]; origen[1] = tr.fin[1]; origen[2] = tr.fin[2];
            cantPlanos = 0;
        } // Cerramos condicional de avance
        if (tr.fraccion === 1) break;
        choco = true;
        if (tr.normal[2] >= NORMAL_SUELO_MINIMA) chocoPiso = true;
        tiempo -= tiempo * tr.fraccion;
        const pSlot = _planosDeslizar[cantPlanos < 4 ? cantPlanos : 3];
        pSlot[0] = tr.normal[0]; pSlot[1] = tr.normal[1]; pSlot[2] = tr.normal[2];
        if (cantPlanos < 4) cantPlanos++;

        // Recortamos contra el último plano y verificamos que no empuje contra los anteriores
        recortarVelocidadBsp(vel, tr.normal);
        // Abrimos condicional: esquina entre dos planos -> nos deslizamos por la arista
        if (cantPlanos >= 2) {
            const a = _planosDeslizar[cantPlanos - 2], b = _planosDeslizar[cantPlanos - 1];
            const ax = a[1] * b[2] - a[2] * b[1], ay = a[2] * b[0] - a[0] * b[2], az = a[0] * b[1] - a[1] * b[0];
            const l2 = ax * ax + ay * ay + az * az;
            const d = l2 > 0 ? (ax * vel[0] + ay * vel[1] + az * vel[2]) / l2 : 0;
            vel[0] = ax * d; vel[1] = ay * d; vel[2] = az * d;
        } // Cerramos condicional de esquina
        // Abrimos condicional: si quedamos yendo para atrás, frenamos (evita temblores en rincones)
        if (vel[0] * vi0 + vel[1] * vi1 + vel[2] * vi2 <= 0) {
            vel[0] = vel[1] = vel[2] = 0;
            break;
        } // Cerramos condicional de rebote hacia atrás
    } // Cerramos bucle de rebotes
    _resDeslizar.trabado = false; _resDeslizar.chocoPiso = chocoPiso; _resDeslizar.choco = choco;
    return _resDeslizar;
} // Cerramos función deslizarBsp

// Abrimos la función principal de movimiento (todo en unidades de GoldSrc)
// estado = { origen: [x,y,z] centro de la caja, vel: [x,y,z], enSuelo, agachado (pedido), agachadoReal }
// Devuelve { enSuelo, agachado, subioEscalon (unidades), aterrizo (velocidad z previa) }
function moverJugadorBsp(col, estado, dt, enEscalera = false) {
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
        _candBsp[0] = origen[0]; _candBsp[1] = origen[1]; _candBsp[2] = origen[2] + (estado.enSuelo ? delta : 0);
        // Abrimos condicional: solo nos paramos si entra la caja de parado
        if (col.hayLugar(CASCOS_JUGADOR.parado.indice, _candBsp)) {
            origen[2] = _candBsp[2];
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

    // Abrimos condicional: caminando en el piso usamos la lógica de escalones; en el aire o escalera, deslizamiento simple
    if (!enEscalera && estado.enSuelo && vel[2] <= 0) {
        vel[2] = 0;
        const ix = origen[0], iy = origen[1], iz = origen[2];
        const vix = vel[0], viy = vel[1], viz = vel[2];

        // Intento 1: movimiento directo
        const res1 = deslizarBsp(col, casco, origen, vel, dt);

        // Solo probamos subir escalón si el intento directo chocó contra algo (si pasó libre, el escalón nunca avanza más)
        if (res1.choco) {
            const aox = origen[0], aoy = origen[1], aoz = origen[2];
            const avx = vel[0], avy = vel[1], avz = vel[2];

            // Intento 2: subimos un escalón, nos movemos y volvemos a bajar
            _o2Bsp[0] = ix; _o2Bsp[1] = iy; _o2Bsp[2] = iz;
            _v2Bsp[0] = vix; _v2Bsp[1] = viy; _v2Bsp[2] = viz;
            _finBsp[0] = ix; _finBsp[1] = iy; _finBsp[2] = iz + ALTURA_ESCALON;
            const arriba = col.trazar(casco, _o2Bsp, _finBsp, _trOutMover);
            if (!arriba.todoSolido) { _o2Bsp[0] = arriba.fin[0]; _o2Bsp[1] = arriba.fin[1]; _o2Bsp[2] = arriba.fin[2]; }
            deslizarBsp(col, casco, _o2Bsp, _v2Bsp, dt);
            _finBsp[0] = _o2Bsp[0]; _finBsp[1] = _o2Bsp[1]; _finBsp[2] = _o2Bsp[2] - ALTURA_ESCALON - (_o2Bsp[2] - iz);
            const bajada = col.trazar(casco, _o2Bsp, _finBsp, _trOutMover);
            let usarEscalon = false;
            // Abrimos condicional: el escalón vale si aterrizamos sobre piso caminable y avanzamos más
            if (!bajada.todoSolido && bajada.fraccion < 1 && bajada.normal[2] >= NORMAL_SUELO_MINIMA) {
                const d1 = (aox - ix) * (aox - ix) + (aoy - iy) * (aoy - iy);
                const d2 = (bajada.fin[0] - ix) * (bajada.fin[0] - ix) + (bajada.fin[1] - iy) * (bajada.fin[1] - iy);
                usarEscalon = d2 > d1 + 0.01;
            } // Cerramos condicional de escalón válido
            // Abrimos condicional: aplicamos el resultado elegido
            if (usarEscalon) {
                subioEscalon = bajada.fin[2] - iz;
                origen[0] = bajada.fin[0]; origen[1] = bajada.fin[1]; origen[2] = bajada.fin[2];
                vel[0] = _v2Bsp[0]; vel[1] = _v2Bsp[1]; vel[2] = 0;
            } else {
                origen[0] = aox; origen[1] = aoy; origen[2] = aoz;
                vel[0] = avx; vel[1] = avy; vel[2] = avz;
            } // Cerramos condicional de resultado
        } // Cerramos condicional de intento de escalón
    } else {
        deslizarBsp(col, casco, origen, vel, dt);
    } // Cerramos condicional de piso vs aire

    // --- ¿Estamos parados sobre algo? (miramos 2 unidades abajo; si veníamos caminando, "pegamos" al piso al bajar escalones)
    let enSuelo = false;
    // Abrimos condicional: solo buscamos piso si no venimos subiendo rápido (en escalera solo al bajar o quietos,
    // para que jugadores ralentizados/quemados no queden pegados al piso al empezar a subir)
    if (enEscalera ? vel[2] <= 0 : vel[2] <= 180) {
        const distancia = (!enEscalera && estado.enSuelo) ? ALTURA_ESCALON : 2;
        _finBsp[0] = origen[0]; _finBsp[1] = origen[1]; _finBsp[2] = origen[2] - distancia;
        const abajo = col.trazar(casco, origen, _finBsp, _trOutMover);
        // Abrimos condicional: piso caminable debajo
        if (!abajo.todoSolido && abajo.fraccion < 1 && abajo.normal[2] >= NORMAL_SUELO_MINIMA) {
            enSuelo = true;
            // Abrimos condicional: bajamos pegados al piso (escalones hacia abajo) sin "volar"
            if ((!enEscalera && estado.enSuelo) || abajo.fraccion * distancia <= 2) {
                if (!enEscalera && estado.enSuelo) subioEscalon += abajo.fin[2] - origen[2];
                origen[2] = abajo.fin[2];
            } // Cerramos condicional de pegado al piso
            vel[2] = 0;
        } // Cerramos condicional de piso caminable
    } // Cerramos condicional de búsqueda de piso

    estado.agachadoReal = agachado;
    estado.enSuelo = enSuelo;
    _resMoverBsp.enSuelo = enSuelo;
    _resMoverBsp.agachado = agachado;
    _resMoverBsp.subioEscalon = subioEscalon;
    _resMoverBsp.aterrizo = (!enSueloAntes && enSuelo) ? velZPrevia : 0;
    return _resMoverBsp;
} // Cerramos la función moverJugadorBsp

// Abrimos función: prueba pequeños desplazamientos hasta encontrar lugar libre (como PM_CheckStuck del motor)
function destrabarBsp(col, casco, origen) {
    // Abrimos bucle de distancias crecientes (0.125 a 8 unidades)
    for (let distancia = 0.125; distancia <= 8; distancia *= 2) {
        // Abrimos bucle sobre las 26 direcciones alrededor (primero hacia arriba)
        for (let iz = 0; iz < 3; iz++) {
            const dz = _DIRS_DESTRABE_Z[iz];
            for (let ix = 0; ix < 3; ix++) {
                const dx = _DIRS_DESTRABE_XY[ix];
                for (let iy = 0; iy < 3; iy++) {
                    const dy = _DIRS_DESTRABE_XY[iy];
                    if (!dx && !dy && !dz) continue;
                    _pruebaDestrabe[0] = origen[0] + dx * distancia;
                    _pruebaDestrabe[1] = origen[1] + dy * distancia;
                    _pruebaDestrabe[2] = origen[2] + dz * distancia;
                    // Abrimos condicional: encontramos lugar libre
                    if (col.hayLugar(casco, _pruebaDestrabe)) {
                        origen[0] = _pruebaDestrabe[0]; origen[1] = _pruebaDestrabe[1]; origen[2] = _pruebaDestrabe[2];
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

    // --- Escaleras: sin gravedad; escaleraModo (1=subir, 0=salir horizontal en la punta, -1=bajar) evita rebotes en el borde superior
    // ignorarEscalera evita que un salto verificado cerca de una escalera se vuelva a pegar en el segundo subpaso
    const enEscalera = !ent.saltar && !ent.ignorarEscalera && tocaEscaleraBsp(col, est.origen, est.agachadoReal);
    // Abrimos condicional: movimiento en escalera
    if (enEscalera) {
        const sentido = (typeof ent.escaleraModo === "number")
            ? ent.escaleraModo
            : (ent.mirandoArriba ? 1 : -1);
        if (sentido === 0) {
            vel[2] = 0;
            vel[0] = wx * velDeseada;
            vel[1] = wy * velDeseada;
        } else {
            vel[2] = ent.adelante * sentido * cv.velocidadEscalera * multVel;
            const kHoriz = sentido > 0 ? 0.8 : 0.6;
            vel[0] = wx * velDeseada * kHoriz;
            vel[1] = wy * velDeseada * kHoriz;
        }
        const res = moverJugadorBsp(col, est, dt, true);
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

export { crearColisionBsp, simularMovimientoCS, tocaEscaleraBsp, CASCOS_JUGADOR, CVARS_MOVIMIENTO_CS };
