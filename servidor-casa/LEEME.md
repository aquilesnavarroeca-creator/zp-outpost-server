# Servidor en tu PC (Windows 11)

Corre la misma sala que está en Cloudflare, con las mismas reglas, armas, bots y mapas. No reemplaza a la publicada: son dos servidores separados.

## Instalar (una sola vez)
1. Dejá esta carpeta junto a `src` y `public`. No la muevas sola: usa esos archivos.
2. Doble clic en **Instalar.bat**. Instala Node.js, un componente de conexiones y Cloudflare Tunnel.
3. Si aparece "Windows protegió su PC", tocá *Más información* y *Ejecutar de todas formas*.

## Usar
1. Doble clic en **Iniciar servidor.bat**.
2. Aparecen dos enlaces: uno para jugar vos en esa PC y otro para tus amigos. El segundo también queda guardado en `registro/enlace-para-amigos.txt`.
3. Para apagarlo, cerrá la ventana.

El enlace de tus amigos **cambia cada vez** que abrís el servidor. Para que sea fijo hace falta un dominio.

Si el navegador te pide permiso para acceder a dispositivos o aplicaciones de tu red local, aceptalo: es el juego hablando con tu propia PC.

## Que no se corte
- Configuración de Windows → Sistema → Energía: *Suspender* en **Nunca** mientras esté enchufada.
- Windows Update → *Horas activas*: poné el horario en que se juega.
- Cable de red en lugar de Wi-Fi.

## Cambiar algo (`configuracion.json`)
| Dato | Qué hace |
|---|---|
| `puerto` | Puerto interno. Cambialo solo si otro programa usa el 8787 |
| `pagina` | Dirección de la página del juego |
| `abrirAInternet` | `false` = solo se juega desde esta PC |
| `salas` | Salas permitidas. Cada una suma 20 bots |
| `conexionesPorDireccion` | Máximo de jugadores desde una misma casa |

## Si algo falla
Los mensajes quedan en `registro/servidor.log` (y los de la vez anterior en `servidor-anterior.log`).

## Cómo está hecho
- `cloudflare-local.mjs`: imita las tres piezas de Cloudflare que usa `src/index.js`, y corrige el reloj de Windows.
- `servidor.mjs`: abre la sala. Solo escucha dentro de la PC; de afuera se entra por el túnel, sin abrir puertos.
- `iniciar.mjs`: la ventana. Enciende la sala y el túnel, y los vuelve a abrir si se caen.

`src/` y `public/` no cambian: un arreglo hecho ahí sirve para Cloudflare y para la PC.
