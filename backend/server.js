import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { createServer } from "http";
import { Server } from "socket.io";
import songRoute from "./routes/song.js";
import spotifyRoute from "./routes/spotify.js";
import feedbackRoute from "./routes/feedback.js";
import { attachMultiplayer } from "./services/multiplayer.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const PORT = process.env.PORT || 3001;

dotenv.config({ path: join(__dirname, ".env") });

const app = express();
app.use(cors());
app.use(express.json());

app.use("/api/song", songRoute);
app.use("/api/spotify", spotifyRoute);
app.use("/api/feedback", feedbackRoute);

const server = createServer(app);
const io = new Server(server, {
  cors: {
    origin: true,
    methods: ["GET", "POST"],
  },
});

attachMultiplayer(io);

server.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});