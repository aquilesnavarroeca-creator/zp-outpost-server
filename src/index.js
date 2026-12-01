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

    // Abre listener de mensajes entrantes desde este jugador
    server.addEventListener("message", (event) => {
      // Abre bloque try para evitar caídas por mensajes mal formados
      try {
        const msg = JSON.parse(event.data);

        // Abre condicional si el mensaje es una actualización de movimiento
        if (msg.type === "move") {
          player.x = msg.x;
          player.y = msg.y;
          player.z = msg.z;
          player.yaw = msg.yaw;
          player.pitch = msg.pitch;

          // Reenvía la nueva posición a todos los demás jugadores
          this.broadcast({
            type: "move",
            id: player.id,
            x: player.x,
            y: player.y,
            z: player.z,
            yaw: player.yaw,
            pitch: player.pitch
          }, server);
        }
        // Cierra condicional de movimiento
      } catch (err) {
        // Ignora paquetes inválidos
      }
      // Cierra bloque try/catch
    });
    // Cierra listener de mensajes

    // Abre listener de desconexión del jugador
    server.addEventListener("close", () => {
      this.players.delete(server); // Libera el slot
      this.broadcast({ type: "leave", id: player.id }); // Avisa a los demás
    });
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
// Abre objeto exportado del Worker
export default {
  // Abre función fetch principal del Worker
  async fetch(request, env) {
    const url = new URL(request.url);

    // Permite elegir sala por URL (?room=sala1), por defecto "principal"
    const roomName = url.searchParams.get("room") || "principal";

    // Obtiene la instancia única del Durable Object para esa sala
    const id = env.ZOMBIE_ROOM.idFromName(roomName);
    const room = env.ZOMBIE_ROOM.get(id);

    // Reenvía la petición (WebSocket) directo a la sala
    return room.fetch(request);
  }
  // Cierra función fetch principal del Worker
};
// Cierra objeto exportado del Worker
