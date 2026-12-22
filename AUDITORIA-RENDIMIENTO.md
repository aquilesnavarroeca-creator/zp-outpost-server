# Auditoría de rendimiento · Zombie Plague Outpost

Fase 1 terminada el 21/12/2026. Servidor `61b2942`, cliente `5ff7bd3`. **No se cambió código del juego.**
Los experimentos se hicieron con parches en el navegador de prueba o sobre copias fuera de los repositorios, siempre contra un servidor local.

## 1. Resumen

1. El servidor está sano: 0,73 a 0,87 ms por tick de 50 ms disponibles. No conviene tocarlo por rendimiento.
2. El costo está en el cliente: dibujar jugadores, preparar modelos que no se ven y descargar animaciones que no se usan.
3. Se descargan 122,7 MB al entrar. Recortar las animaciones sin uso ahorra 36 MB sin cambiar ninguna animación (comprobado).
4. Los modelos y armas ocultos gastan CPU en cada cuadro. Saltearlos baja 17 % el JavaScript del dibujado.
5. Cada jugador repite su esqueleto por malla: 175 esqueletos donde alcanzan 25. Sumado a lo anterior, la baja es de 21 %.
6. Se crean entre 3 y 5 shaders en plena partida, uno medio segundo después de convertirte en zombie. Es un candidato directo a tirón.
7. Si la resolución adaptativa baja en un monitor de 60 Hz, no vuelve a subir; y en ALTO, al bajar puede duplicar el MSAA.
8. El Soldado (85.879 triángulos) y el AK de 28 piezas son lo que más dibuja, pero arreglarlos exige rehacer modelos y mirar capturas.
9. Hay un error visible en la red: un jugador que arranca después de estar quieto salta unos 31 cm en un cuadro.
10. FPS, tirones y tiempo de GPU no se pueden medir acá: los pasos para medirlos en tu PC están en la sección 9.

## 2. Plan por lotes

Un commit por cambio, con medición antes y después.

| Lote | Cambios | Impacto | Riesgo | ¿Se ve? |
|---|---|---|---|---|
| **1. Seguro y con más ganancia** | R1 recortar animaciones, R2 modelos ocultos, R3 esqueletos compartidos, R4 precalentar shaders | Alto | Bajo | No |
| **2. Ajustes chicos** | R5 resolución adaptativa, R6 caché y compresión, R7 segunda compilación, R8 animaciones del menú, R9 aviso `normalScale`, E1 salto al arrancar | Medio | Bajo a medio | R5 y E1 sí, para mejor |
| **3. Modelos (con capturas y tu decisión)** | R10 Soldado, R11 AK en 3ra persona, R12 Nemesis | Alto en GPU | Medio a alto | Puede verse |
| **4. Menores** | R13 a R17 | Bajo | Bajo | No |

Los errores E2 en adelante y todo lo de seguridad quedan fuera de los lotes hasta que lo decidas.

## 3. Rendimiento

Rutas relativas a `zp-outpost-client/public/js/`, salvo aclaración.

| ID | Archivo:línea | Qué pasa y cuándo | Evidencia | Impacto | Riesgo | Propuesta | Cómo se comprueba |
|---|---|---|---|---|---|---|---|
| R1 | `models/humano/*.gltf`, `models/zombie/zombie_*out.gltf`; filtro en `zp/modelos-perfiles.js:874` | Al cargar se bajan y leen 651 animaciones por humano y 111 por zombie; después se usan 363 y 16 (35 en Nemesis). | **MEDIDO**: los 7 modelos pasan de 58,9 a 22,8 MB (7,9 MB con gzip). Los clips que quedan dan la misma huella en los 17 modelos y armas animados. | Alto en descarga | Bajo | Guardar los archivos recortados, con un script que lo repita. Un arma con otra familia de animación obligaría a regenerarlos. | Comparar huellas de clips y tamaño descargado |
| R2 | `zp/modelos-skins.js:613`, `zp/armas-tercera-persona.js:437` | Las skins y armas que un jugador ya no usa quedan ocultas, pero Three.js recalcula sus matrices en cada cuadro. Crece con cada infección y cambio de arma. | **MEDIDO** (A/B en la misma partida): 4,96 a 4,14 ms por cuadro; 710 de 2.690 objetos eran inactivos. | Alto en CPU | Bajo | Saltear `updateMatrixWorld` en lo inactivo, con interruptor. `matrixWorldAutoUpdate = false` no sirve: el padre lo fuerza. | Repetir A/B; disparar a jugadores que recién cambiaron de rol |
| R3 | `zp/modelos-skins.js:331`, `zp/armas-tercera-persona.js:269` | `SkeletonUtils.clone` crea un esqueleto y una textura de huesos por malla, no por jugador. | **MEDIDO**: 175 esqueletos, 25 distintos; 4,96 a 4,72 ms. Con R2: 3,91 ms (-21 %). | Medio | Bajo | Compartir el esqueleto entre mallas con los mismos huesos y las mismas matrices inversas. | A/B; capturas; memoria estable al entrar y salir jugadores |
| R4 | `zp/granadas.js:830`, `motor/arranque-juego.js` | Se crean de 3 a 5 shaders ya jugando: 1 o 2 al entrar (sombra de modelos y un material transparente), 1 al precalentar el hielo sobre otro jugador y 1 al precalentarlo sobre tus garras. | **MEDIDO** en 3 partidas; en las 2 con el rol registrado, el de las garras apareció 0,5 y 0,7 s después de pasar a zombie. Que cause un tirón en tu placa es **HIPÓTESIS**. | Alto si se confirma | Bajo | Pasarlos por la precarga existente, con el mismo destino, MSAA y luces. | 0 shaders nuevos en 80 s de partida; tu grabación |
| R5 | `motor/bucle.js:119-131`, `motor/postproceso.js:61` | La resolución sube solo con cuadros de menos de 13 ms, imposible a 60 Hz (16,7 ms). Al cruzar 1,25x, ALTO pasa de MSAA 2 a 4 cuando ya viene lento. | **LEÍDO EN CÓDIGO** | Medio | Medio | Subir según el refresco real, con margen para que no oscile. No aumentar el MSAA cuando la baja es automática. | Simular 60, 75 y 144 Hz; tu grabación |
| R6 | Falta `public/_headers` | Cada visita vuelve a consultar cada archivo, y los `.gltf` viajan sin comprimir. | Falta del archivo: **LEÍDO EN CÓDIGO**. Cabeceras reales: dato tuyo, no lo repetí porque es producción. | Alto en la 2da visita | Medio | Caché larga solo para rutas con versión; `index.html` y `arranque.js` siempre revalidan. La regla no distingue `?v=`, así que hay que revisar que todo cambio suba la versión. Que Cloudflare comprima los `.gltf` cambiando su tipo es **HIPÓTESIS**. | Versión de prueba, sin tocar `main` |
| R7 | `motor/arranque-juego.js:133-134` | La escena se compila otra vez para dibujar directo a pantalla, cosa que el juego no hace. | **MEDIDO**: 123 a 84 shaders creados. El tiempo de carga acá **no bajó** (10,7 contra 10,9 s). | Memoria; carga sin demostrar | Bajo | Quitar esas dos líneas solo si en tu PC baja la carga o la memoria. | Tu medición de carga |
| R8 | `css/estilos.css:80` | El menú queda transparente pero presente: 4 animaciones siguen corriendo toda la partida, dos con sombras que obligan a repintar. | **MEDIDO** que siguen activas. Costo: no medido. | Bajo a medio | Bajo | `visibility: hidden` al terminar el fundido. | `document.getAnimations()`; menú, pausa y muerte |
| R9 | `zp/modelos-perfiles.js:629` | `normalScale: undefined` produce un aviso en consola. | **MEDIDO** | Nulo | Bajo | No pasar la propiedad si no hay textura. | Consola limpia |
| R10 | `models/humano/Soldado1out.gltf` | 85.879 triángulos contra 2.542 del Humano, y se dibuja también en la sombra. | **MEDIDO** en ALTO, 6 soldados: 607.403 triángulos en total; sin sombras 422.205; sin sombras ni soldados 74.366. | Alto en GPU | Medio | Primero una malla simple solo para la sombra; después niveles de detalle por distancia. | Triángulos y capturas a 5, 15 y 30 m |
| R11 | `models/armas/p_ak47out.gltf` | El AK son 28 mallas con 28 materiales por jugador. | **MEDIDO** sin sombras: 278 a 165 draw calls sin armas de 3ra persona. | Alto en CPU y placa | Medio | Unirlo en una malla con atlas de texturas; conservar boca del cañón y agarre. | Draw calls y capturas |
| R12 | `models/zombie/zombie_nemesisout.gltf` | 27 mallas para 9 materiales. | **MEDIDO** | Bajo: hay pocos por ronda | Medio | Unir por material conservando huesos. | Draw calls en ronda Nemesis |
| R13 | `motor/escopeta-procedural.js:125,291` | Las texturas de la escopeta se pintan píxel a píxel durante la carga. | **MEDIDO**: 1,2 s de 10 s en este contenedor | Medio en carga | Bajo | Guardarlas como imagen o repartir el trabajo. | Tiempo de carga y captura |
| R14 | `motor/audio-sintetizado.js:10` | Al apretar INGRESAR, crear el audio frena la página. | **MEDIDO**: 89 ms, una vez | Bajo | Bajo | Preparar los datos durante la carga. | Duración de `audioInit` |
| R15 | `red/envio.js:45-49` | `* 0.01` y `* 0.001` dejan decimales de más en cada paquete `move`. | **MEDIDO**: los 5 números ocupan 35,1 bytes; dividiendo, 26,2 | Bajo | Muy bajo | Dividir por 100 y por 1000. | Bytes por segundo |
| R16 | `arranque.js`, `herramientas/editor-*.js` | Los editores (56 KB) se cargan para todos. | **MEDIDO** | Bajo | Bajo | Cargarlos al abrirlos. Ver E5. | V/F9 y M/F8 siguen andando |
| R17 | `zp/espectador.js`, `zp/manos-zombie.js`, `mapas/colision-bsp.js` | Crean objetos chicos en cada cuadro. | **LEÍDO EN CÓDIGO**; en la muestra de memoria casi todo lo asigna Three.js | Bajo | Bajo | Solo si queda tiempo. | Muestra de asignaciones |

Los tiempos en ms de R2 y R3 son de JavaScript, con los dibujos de la placa anulados. En tu PC cambia el valor; importa la proporción.

## 4. Errores

| ID | Archivo:línea | Qué pasa y cuándo | Evidencia | Impacto | Riesgo | Propuesta | Cómo se comprueba |
|---|---|---|---|---|---|---|---|
| E1 | `red/jugadores-red.js:64-78`, `zp/jugadores-remotos.js:627` | El servidor no manda a quien está quieto. Al arrancar, el cliente mezcla con una muestra vieja: salta y queda frenado unos 4 cuadros. | **LEÍDO** y reproducido en simulación: paso de 31 cm donde deberían ser 10,6; con el arreglo, 10,6 | Medio, visible | Bajo | Agregar una muestra de anclaje si pasaron más de 120 ms. No cambia el protocolo. | Simulación; mirar bots arrancar |
| E2 | `motor/jugador-disparo.js:189` | Cada disparo pierde el tiempo sobrante: la cadencia depende de los FPS. | **MEDIDO** en simulación (AK): 10,0 disparos/s a 60 Hz, 9,4 a 75, 10,3 a 144; en teoría 10,5 | Jugabilidad | Cambia la cadencia | **No lo toco sin tu permiso.** | Simulación por refresco |
| E3 | `mapas/modernizar-bsp.js:85` | `CLASES_NO_SOLIDAS_BSP` no existe, así que el filtro nunca actúa. En `zm_fox_v2`, los `func_illusionary`, el agua y las escaleras pueden frenar balas. | **LEÍDO EN CÓDIGO**. En `zm_outpost` no afecta: sus 5 escaleras ya se saltean. | Medio en `zm_fox_v2` | Cambia por dónde pasan las balas | Definir la lista, si lo aprobás. | Disparar a través de esos objetos |
| E4 | `zp/jugadores-remotos.js:692-697` | Quien muere fuera de cámara hace la caída recién cuando lo mirás. Su sombra también se corta si él sale de cámara. | **LEÍDO EN CÓDIGO** | Bajo, visual | Bajo | Avanzar la animación de muerte aunque no se vea. | Matar a un bot de espaldas |
| E5 | `herramientas/editor-armas.js:648`, `editor-manos.js:543` | Cualquier jugador abre los editores con V, F9, M o F8, y el juego queda en pausa. | **LEÍDO EN CÓDIGO** | Bajo | Bajo | Pedir un parámetro en la dirección. Decisión tuya. | Probar las teclas |
| E6 | `zp/linternas-remotas.js:89` | El haz usa el ángulo de red sin suavizar: gira a 20 pasos por segundo. | **LEÍDO EN CÓDIGO** | Bajo, visual | Bajo | Usar el ángulo ya interpolado. | Mirar la linterna de un bot |
| E7 | `zp/armas-tercera-persona.js:135` | El material del fogonazo es compartido: al rotar uno, rotan todos. | **LEÍDO EN CÓDIGO** | Mínimo | Bajo | Dejarlo como está. | — |
| E8 | Servidor: `herramientas/mapa-outpost/construir.mjs:12`, `generar-mapa-bots.html:19` | Los generadores buscan `js/` y `maps/` en la raíz del cliente, pero están en `public/`. | **LEÍDO EN CÓDIGO** | Solo al regenerar mapas | Bajo | Corregir las rutas. | Ejecutarlos sobre una copia |

## 5. Seguridad (informado aparte, sin corregir)

Todo **LEÍDO EN CÓDIGO** en `src/index.js` del servidor. No se probó contra producción.

| ID | Línea | Riesgo |
|---|---|---|
| S1 | 1381 | Cualquier jugador puede mandar `force_mode` y elegir la próxima ronda. **Arreglado en la rama, sin publicar:** pide la clave secreta `CLAVE_PRUEBAS`; sin clave configurada no lo acepta de nadie. |
| S2 | 1679, 1685 | `shoot_hit` y `shoot_pellets` no validan distancia ni línea de visión. |
| S3 | 916 | El tiro a la cabeza lo declara el cliente. |
| S4 | 1402-1414 | `move` acepta cualquier posición dentro de ±10.000: permite teletransportarse. |
| S5 | 1792 | `?room=` con cualquier texto crea otra sala con sus bots, sin límite. Puede generar costo en Cloudflare. |
| S6 | — | No hay control de `Origin` ni límite general de mensajes por segundo. |

## 6. Las 13 pistas del pedido

| # | Resultado |
|---|---|
| 1, 2, 3 | Confirmadas: 85.879 triángulos y 10 materiales; 28 mallas y 28 materiales; 27 mallas y 9 materiales (R10, R11, R12) |
| 4 | Tamaños confirmados: los 24 `.gltf` pesan 46,9 MB y con gzip 3,45 MB. Que viajen sin comprimir no lo repetí (R6) |
| 5 | No hay `_headers` en el repositorio. Cabeceras de producción sin repetir (R6) |
| 6 | Confirmada: 651 y 111. Es la mejora más segura (R1) |
| 7, 8 | Confirmadas en código. Falta ver el tirón en tu PC (R5) |
| 9 | Confirmadas las 11 luces. Costo por píxel: no se puede medir acá |
| 10 | Confirmada, pero sin peso: descartada |
| 11 | Confirmada. En simulación, usar la marca del servidor mejora con atrasos de hasta 20 ms y **empeora** con 80 ms. No recomiendo tocarla sin medir la red real |
| 12 | Confirmada (R9) |
| 13 | Confirmada: 56,5 KB (R16) |

## 7. Descartado

- **Optimizar el servidor.** El 30 % de su CPU es la búsqueda de caminos, limitada a propósito por `AJUSTES_BOTS`. Casi todos los picos cambian de tick entre corridas idénticas: son ruido de la máquina. Se repiten el tick 200, primero medido y con código todavía frío, y búsquedas de unos 20 ms, lejos de los 50 disponibles.
- **Mezcla de las 9 versiones de mira:** 0,046 ms por cuadro.
- **Crear skins en partida:** 1,3 ms de media y 8,8 de máximo. Se revisa solo si tu grabación lo señala.
- **Partir el mapa en zonas:** son unos 25.000 triángulos.
- **Capa procedural e IK:** inactiva con `POSTURA_ORIGINAL`; no se toca.

## 8. Línea base

**Servidor** (Node 22.24, 6.000 ticks, 0 errores). Las tres huellas coinciden con las tuyas.

| Semilla | Huella | Media | p99 | Máximo | Red |
|---|---|---:|---:|---:|---:|
| 1 | `65b322e338e2fb73` | 0,871 ms | 3,489 | 22,342 | 6,57 KB/s |
| 2 | `b4a4f366f97be075` | 0,795 ms | 3,482 | 13,611 | 6,10 KB/s |
| 3 | `d4c823f27341c794` | 0,728 ms | 3,054 | 17,237 | 6,31 KB/s |

**Cliente** (`zm_outpost`, 20 bots). Las filas no se comparan entre sí: cambia la cantidad de jugadores en cámara.

| Calidad | En cámara | Draw calls | Triángulos | Sin sombras | Sin sombras ni jugadores | Shaders | Carga |
|---|---:|---:|---:|---:|---:|---:|---:|
| MEDIO | 17 | 498 | 701.124 | 498 / 701.124 | 69 / 25.125 | 115 | 9,23 s |
| ALTO | 15 | 302 | 607.403 | 278 / 422.205 | 67 / 25.995 | 133 | 10,08 s |
| ULTRA | 9 | 289 | 241.807 | 258 / 148.302 | 72 / 25.165 | 128 | 9,66 s |

**Descarga al entrar:** 122,7 MB en 307 pedidos: `.gltf` 46,9, `.png` 35,9, `.bin` 23,1, `.jpg` 10,0, `.wav` 3,9, `.js` 1,5, mapa 1,5. Texturas en memoria: unos 400 MB (estimado). Audio decodificado: 22 MB.

**Límites:** sin placa de video, una corrida por calidad y bots con azar. Sirve para contar trabajo y comparar dentro de una misma corrida.

**No probado:** FPS, tirones y GPU reales; `zm_fox` y `zm_fox_v2` en partida; fugas tras muchas rondas o reconexiones; rondas completas jugadas a mano.

## 9. Qué medir en tu PC

1. Abrí el juego en Chrome, en una ventana de incógnito y con calidad ALTO.
2. Apretá F12, abrí la pestaña **Performance** y activá **Screenshots**.
3. Entrá a la partida. Apretá grabar durante la cuenta regresiva y pará unos 40 segundos después de la infección.
4. Anotá el cuadro más largo en la fila **Frames**, en qué momento cayó, y qué bloque lo ocupa en **Main**.
5. Si te convertís en zombie durante la grabación, anotá también el cuadro de ese instante.
6. Pasame: FPS habituales, los tres cuadros más largos, placa de video, resolución y Hz del monitor.
7. Para la carga: pestaña **Network** con **Disable cache** marcado, recargá y pasame el total transferido y el tiempo hasta INGRESAR.

## 10. Cobertura

Todos los archivos escritos a mano se leyeron enteros. La columna de hallazgos usa los ID de arriba.

| Archivo | Líneas | Leído hasta | Hallazgos |
|---|---:|---|---|
| `servidor/herramientas/generar-mapa-bots.html` | 53 | final | E8 |
| `servidor/herramientas/generar-mapa-bots.js` | 452 | final | — |
| `servidor/herramientas/mapa-outpost/compilar-bsp.mjs` | 836 | final | — |
| `servidor/herramientas/mapa-outpost/construir.mjs` | 95 | final | E8 |
| `servidor/herramientas/mapa-outpost/texturas-clasicas.mjs` | 131 | final | — |
| `servidor/herramientas/mapa-outpost/zm_outpost.mjs` | 322 | final | — |
| `servidor/public/compartido/reglas.js` | 519 | final | — |
| `servidor/src/bots/cerebro-bots.js` | 3811 | final | — |
| `servidor/src/bots/colision-bsp.js` | 691 | final | — |
| `servidor/src/bots/mapa-zm_fox.js` | 4 | dato generado: formato y uso | — |
| `servidor/src/bots/mapa-zm_fox_v2.js` | 4 | dato generado: formato y uso | — |
| `servidor/src/bots/mapa-zm_outpost.js` | 4 | dato generado: formato y uso | — |
| `servidor/src/bots/navegacion.js` | 785 | final | — |
| `servidor/src/config.js` | 209 | final | — |
| `servidor/src/granadas.js` | 757 | final | — |
| `servidor/src/index.js` | 1797 | final | S1 a S6 |
| `servidor/src/modes/index.js` | 35 | final | — |
| `servidor/src/modes/infection.js` | 74 | final | — |
| `servidor/src/modes/nemesis.js` | 70 | final | — |
| `servidor/wrangler.jsonc` | 38 | final | — |
| `cliente/README.md` | 19 | final | — |
| `cliente/herramientas/exportar_blends.py` | 62 | final | R1 |
| `cliente/herramientas/mdl_lib.py` | 46 | final | — |
| `cliente/public/css/estilos.css` | 163 | final | R8 |
| `cliente/public/index.html` | 71 | final | — |
| `cliente/public/js/arranque.js` | 314 | final | R16 |
| `cliente/public/js/herramientas/editor-armas.js` | 662 | final | R16, E5 |
| `cliente/public/js/herramientas/editor-manos.js` | 557 | final | R16, E5 |
| `cliente/public/js/mapas/ambiente-mapa.js` | 341 | final | — |
| `cliente/public/js/mapas/colision-bsp.js` | 665 | final | R17 |
| `cliente/public/js/mapas/lector-bsp.js` | 549 | final | — |
| `cliente/public/js/mapas/mapa-bsp.js` | 591 | final | — |
| `cliente/public/js/mapas/mapa-moderno.js` | 665 | final | — |
| `cliente/public/js/mapas/modernizar-bsp.js` | 580 | final | E3 |
| `cliente/public/js/motor/arma-procedural.js` | 235 | final | — |
| `cliente/public/js/motor/arranque-juego.js` | 153 | final | R4, R7 |
| `cliente/public/js/motor/audio-sintetizado.js` | 208 | final | R14 |
| `cliente/public/js/motor/bucle.js` | 135 | final | R5 |
| `cliente/public/js/motor/efectos.js` | 388 | final | — |
| `cliente/public/js/motor/escena-mundo.js` | 452 | final | — |
| `cliente/public/js/motor/escopeta-procedural.js` | 812 | final | R13 |
| `cliente/public/js/motor/estado-entrada.js` | 140 | final | — |
| `cliente/public/js/motor/hud.js` | 169 | final | — |
| `cliente/public/js/motor/jugador-disparo.js` | 557 | final | E2 |
| `cliente/public/js/motor/postproceso.js` | 216 | final | R5 |
| `cliente/public/js/motor/robots-oleadas.js` | 183 | final | — |
| `cliente/public/js/motor/sonidos-embebidos.js` | 14 | dato generado: formato y uso | — |
| `cliente/public/js/motor/texturas-materiales.js` | 307 | final | — |
| `cliente/public/js/nucleo/reglas-cliente.js` | 25 | final | — |
| `cliente/public/js/nucleo/utilidades.js` | 40 | final | — |
| `cliente/public/js/red/conexion.js` | 281 | final | — |
| `cliente/public/js/red/envio.js` | 121 | final | R15 |
| `cliente/public/js/red/jugadores-red.js` | 370 | final | E1 |
| `cliente/public/js/red/mensajes.js` | 1088 | final | — |
| `cliente/public/js/zp/armas-primera-persona.js` | 919 | final | — |
| `cliente/public/js/zp/armas-tercera-persona.js` | 558 | final | R2, R3, E7 |
| `cliente/public/js/zp/atmosfera.js` | 452 | final | — |
| `cliente/public/js/zp/audio-zp.js` | 642 | final | — |
| `cliente/public/js/zp/combate.js` | 162 | final | — |
| `cliente/public/js/zp/espectador.js` | 573 | final | R17 |
| `cliente/public/js/zp/granadas.js` | 1409 | final | R4 |
| `cliente/public/js/zp/hud-progresion.js` | 113 | final | S1 |
| `cliente/public/js/zp/jugadores-remotos.js` | 934 | final | E1, E4 |
| `cliente/public/js/zp/linternas-remotas.js` | 109 | final | E6 |
| `cliente/public/js/zp/locomocion-procedural.js` | 441 | final | — |
| `cliente/public/js/zp/manos-zombie.js` | 1064 | final | R17 |
| `cliente/public/js/zp/menu-equipo.js` | 300 | final | — |
| `cliente/public/js/zp/modelos-perfiles.js` | 937 | final | R1, R9 |
| `cliente/public/js/zp/modelos-skins.js` | 995 | final | R2, R3 |
| `cliente/public/js/zp/reparar-animaciones.js` | 392 | final | — |
| `cliente/public/js/zp/scoreboard.js` | 529 | final | — |
| `cliente/public/maps/hd/zm_fox/manifest.json` | 38 | dato generado: formato y uso | — |
| `cliente/wrangler.jsonc` | 13 | final | R6 |

## 11. Resultados del lote 1

Aplicado en la rama `claude/wizardly-pascal-0lwxzg` del cliente, sobre `5ff7bd3`. Un commit por cambio. Todo medido en local, sin placa de video, con 20 bots.

| Commit | Cambio | Antes | Después | Interruptor |
|---|---|---|---|---|
| `66b2089` | R1. Saca las animaciones sin uso | 122,7 MB al entrar | 87,0 MB | No tiene: revertir el commit |
| `71692fa` | R2. No recalcula modelos ocultos | 5,27 ms por cuadro (JavaScript del dibujado) | 4,72 ms | `window.SALTEAR_MODELOS_OCULTOS = false` |
| `e36cddc` | R3. Esqueletos compartidos | 4,34 ms por cuadro (otra partida); 173 esqueletos | 3,93 ms; 31 esqueletos | `window.ESQUELETOS_COMPARTIDOS = false` |
| `678254a` | R4. Shaders en la carga | De 3 a 5 shaders creados ya jugando | 0 | `window.PRECALENTAR_HIELO_CARGA = false` (solo el hielo) |

R2 y R3 se midieron en partidas distintas: los milisegundos de una fila no se comparan con los de la otra.

**Hallazgo nuevo en R4.** La llama del cohete del Nemesis también compilaba su shader con el primer disparo. No estaba en la auditoría; quedó incluida.

**Texturas en la placa** (MEDIO, tras 8 s de partida): 421 → 280. **Memoria de JavaScript** tras recolectar: 28,3 → 27,9 MB, sin cambio real.

**Tiempo de carga local:** sin mejora demostrada. R4 compila 6 programas más; en 4 cargas alternadas dio 7,0 / 13,3 / 12,2 / 12,4 s antes y 13,5 / 12,5 / 13,6 / 12,2 s después. El ruido es mayor que la diferencia. La baja de descarga se nota con internet real, y eso no está probado.

**Comprobado**
- 17 de 17 grupos de animaciones idénticos después de cargar.
- Imagen idéntica píxel por píxel con R2 y R3 activados o desactivados (6 tomas cada uno).
- 160 de 160 disparos con el mismo resultado con R2 activado o desactivado.
- MEDIO, ALTO y ULTRA sin errores nuevos de consola.
- Ronda completa y comienzo de la siguiente en Infección (ALTO) y Nemesis (ULTRA).
- Texturas y geometrías estables tras 20 entradas y salidas de jugadores. A lo largo de una ronda las texturas suben unas 20, igual que en el código original.
- Reconexión tras un corte de red: 1,8 s (original: 1,7 s).

**No probado**
- FPS y tirones en una placa de video real.
- Jugar como Nemesis con el código nuevo (garra, bazooka, visión nocturna).
- Granadas lanzadas a mano, menú de equipo, espectador y cambio de pestaña.
- `zm_fox` y `zm_fox_v2` (no se tocaron mapas ni colisión).

## 12. Resultados del lote 2

Publicado: `main` del cliente en `3566e13`, sobre `678254a` (lote 1). Medido en local, sin placa de video, salvo lo que dice producción.

**Confirmado en producción:** los 24 `.gltf` viajan comprimidos, 13,27 MB en disco y 0,98 MB por la red (antes, sin comprimir). Las cabeceras de caché son las esperadas y los archivos publicados son idénticos a los probados.

| Commit | Cambio | Antes | Después | Volver atrás |
|---|---|---|---|---|
| `3694d87` | E1. Remotos que arrancan desde quietos | Primer paso de 22,5 cm y 4 cuadros frenado (correcto: 7,7 cm) | 6,1 y después 7,7 cm parejo | Revertir |
| `c75c3a2` | R8. Menú apagado en partida | 975 pintados y 488 recálculos de estilo en 8 s | 30 y 18 | Revertir |
| `cb84da1` | R9. Aviso `normalScale` | 1 aviso | 0 | Revertir |
| `6fa03a2` | R5a. La resolución vuelve a subir a 60 y 75 Hz | Simulado, pico de 20 s en 10 min: escala media 0,76 | 0,99, con los mismos 59 FPS | `window.SUBIR_AL_REFRESCO = false` |
| `1d2de68` | R5b. No sube el MSAA al bajar la resolución | ALTO a 1,5x: 0,84 a 1,33 millones de muestras | 0,84 a 0,66 | Revertir |
| `3566e13` | R6. Caché del navegador | Segunda visita: 308 pedidos | 4 | Borrar `public/_headers` |

**Descartado: R7 (segunda compilación).** Quitarla baja los programas de 121 a 81, pero la carga no mejora: 8,0 a 9,0 s con ella y 8,4 a 9,3 s sin ella, 4 cargas alternadas de cada una. No se aplicó.

**Se ve en pantalla (R5b).** Solo en pantallas de más de 1,25x y cuando la resolución automática ya bajó. En MEDIO los bordes quedan algo más duros: cambia el 0,94 % de los píxeles. En ALTO no se pudo comparar: el dibujado por software trata MSAA 2 como 4.

**Comprobado**
- Rondas completas y comienzo de la siguiente en ALTO, MEDIO y ULTRA, sin avisos en consola y con la memoria estable.
- 0 shaders creados en partida. Reconexión en 2,1 s.
- `zm_fox` y `zm_fox_v2` cargan y se puede entrar. `zm_fox_v2` da un 404 que ya existía: no tiene paquete moderno ni `.wad`.
- Con la caché puesta, al subir una versión nueva se vuelve a bajar todo lo versionado.

**No probado**
- La resolución automática en una placa y un monitor reales: la subida se probó con un simulador y con tiempos simulados en el navegador.

**Cuidado al subir cambios.** Con la caché larga, olvidarse de cambiar `VERSION_ARCHIVOS` deja a los jugadores con archivos viejos hasta 30 días (7 en mapas, 1 en sonidos).

## 13. Sombra liviana y AK agrupados (publicados el 22/12/2026)

Medido con dibujo por software (sin placa de video): los conteos valen para cualquier equipo; los milisegundos y los FPS en una placa real están **no probados**.

| Cambio | Situación | Antes | Después |
|---|---|---:|---:|
| Sombra liviana del Soldado (`cd88132`) | ALTO, 6 Soldados con sombra: triángulos | 1.068.996 | 571.716 |
| | Los mismos: dibujos por cuadro | 327 | 273 |
| | Tiempo total del cuadro por software, ALTO, 3 mapas | 632–707 ms | 535–605 ms |
| AK agrupados (`e2037ad`) | ALTO, 10 AK a la vista: dibujos por cuadro | 422 | 170 |
| | JS del dibujado, ALTO / ULTRA | 2,4 / 3,6 ms | 1,8 / 2,2 ms |

**Imagen.** Sombra, con la luz real de cada mapa en ALTO: ningún píxel cambia más de 9 niveles de 255. Con el sol forzado a 4 (unas 11 veces lo normal) cambia como mucho el 0,22 % de los píxeles, en el borde de la sombra. AK: 17 píxeles distintos de 518.400 en ALTO y 4 en ULTRA.

**Alcance.** La sombra no aporta nada en MEDIO (ahí los jugadores no proyectan sombra) ni con modelos que no sean el Soldado. El AK ahorra 28 dibujos por cada jugador con AK a la vista después del primero.

**Costo.** 73 KB más de descarga y 2 o 3 programas de shader más en la carga (120–121 → 123). Si se cambia `Soldado1out.gltf` hay que volver a correr `herramientas/generar_sombra_liviana.mjs`.

**Comprobado.** 0 shaders tardíos en MEDIO, ALTO y ULTRA; rondas de Infección (ALTO) y Nemesis (MEDIO y ULTRA) y comienzo de la siguiente; reconexión; carga de `zm_fox` y `zm_fox_v2`; 61 revisiones con jugadores que mueren, salen y vuelven sin sombras ni armas colgadas. **No probado:** partida en una placa real, jugar como Nemesis a mano, menú de equipo, espectador y cambio de pestaña.

**Volver atrás.** `window.SOMBRAS_LIVIANAS = false` (en vivo) y `window.ARMAS_P_AGRUPADAS = false` (antes de la carga), o revertir cada commit.
