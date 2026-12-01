import { DurableObject } from "cloudflare:workers";

// Constante con el límite máximo de jugadores por sala
const MAX_PLAYERS = 32;

// =====================================================================
//  DURABLE OBJECT: SALA DE JUEGO (SERVIDOR DEDICADO EN MEMORIA)
// =====================================================================
// Abre clase ZombieRoom (controla una sala de hasta 32 jugadores)
export class ZombieRoom extends DurableObject {
  // Abre constructor de la sala
  constructor(ctx, env) {
    super(ctx, env);
    this.players = new Map(); // Mapa: WebSocket -> datos del jugador { id, x, y, z, yaw, pitch, isZombie }
    this.nextId = 1; // Contador simple para asignar IDs únicos
  }
  // Cierra constructor de la sala

  // Abre método fetch (recibe cada nueva conexión WebSocket que entra a la sala)
  async fetch(request) {
    // Verifica que la petición quiera abrir un WebSocket
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("Se esperaba una conexión WebSocket", { status: 426 });
    }

    // Rechaza la conexión si la sala ya llegó a los 32 jugadores
    if (this.players.size >= MAX_PLAYERS) {
      return new Response("Sala llena (32/32)", { status: 503 });
    }

    // Crea el par de sockets (uno para el cliente y otro para el servidor)
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];

    // Acepta el socket del lado del servidor
    server.accept();

    // Crea el estado inicial del jugador recién conectado
    const player = {
      id: this.nextId++,
      x: 0,
      y: 2,
      z: 24,
      yaw: 0,
      pitch: 0,
      isZombie: false
    };

    // Guarda al jugador en el mapa de conectados
    this.players.set(server, player);

    // Le envía al jugador nuevo su propio ID y la lista de todos los que ya estaban en la sala
    const snapshot = Array.from(this.players.values());
    server.send(JSON.stringify({ type: "welcome", id: player.id, players: snapshot }));

    // Avisa al resto de la sala que entró un jugador nuevo
    this.broadcast({ type: "join", player }, server);

    // === INICIO: Logs de auditoría y Ping/Pong en ZombieRoom ===
    
    // Registramos en los logs de Cloudflare cuando entra un jugador y cuántos hay en la sala
    console.log(`[JOIN] Jugador ID ${player.id} conectado. Total en sala: ${this.players.size}/${MAX_PLAYERS}`);
    
    // Abrimos el listener 'message' para procesar cada paquete que envía este cliente
    server.addEventListener("message", (event) => {
      // Abrimos bloque try para leer el JSON sin que un paquete corrupto corte la ejecución
      try {
        // Convertimos el texto recibido a objeto JavaScript
        const msg = JSON.parse(event.data);
    
        // Abrimos condicional: si el cliente pide medir latencia (ping), le devolvemos su marca de tiempo
        if (msg.type === "ping") {
          // Abrimos el objeto de respuesta pong con el mismo timestamp 't' que mandó el cliente
          const respuestaPong = {
            type: "pong",
            t: msg.t
          }; // Cerramos el objeto respuestaPong
    
          // Respondemos el pong únicamente al jugador que consultó (sin reenviarlo al resto)
          server.send(JSON.stringify(respuestaPong));
          // Cortamos la ejecución de este paquete porque ya fue atendido
          return;
        } // Cerramos condicional de evento 'ping'
    
        // Abrimos condicional: si el cliente envía una actualización de movimiento
        if (msg.type === "move") {
          // Actualizamos las coordenadas y rotación del jugador en la memoria de la sala
          player.x = msg.x;
          player.y = msg.y;
          player.z = msg.z;
          player.yaw = msg.yaw;
          player.pitch = msg.pitch;
    
          // Abrimos el objeto paqueteMove que vamos a retransmitir al resto de los jugadores
          const paqueteMove = {
            type: "move",
            id: player.id,
            x: player.x,
            y: player.y,
            z: player.z,
            yaw: player.yaw,
            pitch: player.pitch
          }; // Cerramos el objeto paqueteMove
    
          // Retransmitimos la nueva posición a todos los demás clientes excepto al emisor
          this.broadcast(paqueteMove, server);
        } // Cerramos condicional de evento 'move'
      } catch (err) {
        // Registramos el error en Observability si llegó un paquete roto o ilegible
        console.error(`[ERROR] Paquete inválido del jugador ID ${player.id}:`, err.message, "| Crudo:", event.data);
      } // Cerramos el bloque try/catch
    }); // Cerramos el listener 'message'
    
    // Abrimos el listener 'close' para limpiar y auditar cuando un jugador cierra la pestaña
    server.addEventListener("close", () => {
      // Eliminamos al jugador del mapa de conexiones activas
      this.players.delete(server);
    
      // Abrimos el objeto de aviso de desconexión
      const paqueteLeave = {
        type: "leave",
        id: player.id
      }; // Cerramos el objeto paqueteLeave
    
      // Avisamos al resto de los jugadores para que borren su modelo 3D
      this.broadcast(paqueteLeave);
      // Registramos la salida en los logs de Cloudflare
      console.log(`[LEAVE] Jugador ID ${player.id} desconectado. Restantes: ${this.players.size}/${MAX_PLAYERS}`);
    }); // Cerramos el listener 'close'
    
    // === FIN: Logs de auditoría y Ping/Pong en ZombieRoom ===
    // Cierra listener de desconexión

    // Devuelve el socket cliente al navegador
    return new Response(null, { status: 101, webSocket: client });
  }
  // Cierra método fetch

  // Abre método broadcast (envía un mensaje JSON a todos, opcionalmente excluyendo al emisor)
  broadcast(data, excludeSocket = null) {
    const payload = JSON.stringify(data);
    // Abre bucle sobre todos los jugadores conectados
    for (const socket of this.players.keys()) {
      if (socket === excludeSocket) continue; // No reenviar al mismo que lo mandó
      try {
        socket.send(payload);
      } catch (e) {
        // Si el socket falló, se limpiará en el evento close
      }
    }
    // Cierra bucle de jugadores
  }
  // Cierra método broadcast
}
// Cierra clase ZombieRoom

// =====================================================================
//  WORKER PRINCIPAL: ENRUTA AL DURABLE OBJECT DE LA SALA
// =====================================================================
// Abrimos el objeto exportado del Worker principal
export default {
  // Abrimos la función fetch principal que enruta cada conexión a su sala
  async fetch(request, env) {
    // Parseamos la URL entrante para leer el parámetro ?room=
    const url = new URL(request.url);

    // Leemos el nombre de la sala (usamos "latam" por defecto para crear una instancia nueva)
    const roomName = url.searchParams.get("room") || "latam";

    // Generamos el ID determinístico del Durable Object para ese nombre de sala
    const id = env.ZOMBIE_ROOM.idFromName(roomName);

    // Abrimos el contenedor de opciones con el hint de Sudamérica
    const opcionesUbicacion = {
      locationHint: "sam"
    }; // Cerramos el contenedor opcionesUbicacion

    // Obtenemos la sala pasando las opciones (solo aplica la primera vez que se crea la sala)
    const room = env.ZOMBIE_ROOM.get(id, opcionesUbicacion);

    // Reenviamos la petición WebSocket directo a la sala
    return room.fetch(request);
  } // Cerramos la función fetch principal del Worker
}; // Cerramos el objeto exportado del Worker principal
