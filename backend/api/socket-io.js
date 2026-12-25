import { createAdapter } from "@socket.io/redis-adapter";
import { Server } from "socket.io";
import { createServer } from "node:http";
import { getRedisClient } from "../services/redisClient.js";
import { attachMultiplayer } from "../services/multiplayer.js";

const allowedOrigins = process.env.FRONTEND_ORIGINS?.split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

if (!allowedOrigins?.length) {
  throw new Error("Set FRONTEND_ORIGINS to the frontend's public origin.");
}

const publisher = await getRedisClient({ required: true });
const subscriber = publisher.duplicate();
subscriber.on("error", (error) => {
  console.error("Redis subscriber error:", error.message);
});
await subscriber.connect();

const server = createServer();
const io = new Server(server, {
  path: "/api/socket-io/socket.io",
  transports: ["websocket"],
  cors: {
    origin: allowedOrigins,
    methods: ["GET", "POST"],
  },
  allowRequest: (request, callback) => {
    const origin = request.headers.origin;
    callback(null, !origin || allowedOrigins.includes(origin));
  },
});

io.adapter(createAdapter(publisher, subscriber));
attachMultiplayer(io, { redis: publisher });

export default server;
