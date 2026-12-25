import dotenv from "dotenv";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { createServer } from "node:http";
import { Server } from "socket.io";

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, ".env") });

const [{ default: app }, { attachMultiplayer }] = await Promise.all([
  import("./app.js"),
  import("./services/multiplayer.js"),
]);
const server = createServer(app);
const io = new Server(server, {
  path: "/api/socket-io/socket.io",
  transports: ["websocket"],
  cors: {
    origin: true,
    methods: ["GET", "POST"],
  },
});

attachMultiplayer(io);

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
