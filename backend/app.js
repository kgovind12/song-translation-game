import express from "express";
import cors from "cors";
import songRoute from "./routes/song.js";
import spotifyRoute from "./routes/spotify.js";
import feedbackRoute from "./routes/feedback.js";

const app = express();
const allowedOrigins = process.env.FRONTEND_ORIGINS?.split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: allowedOrigins?.length ? allowedOrigins : true,
    methods: ["GET", "POST"],
  })
);
app.use(express.json());

app.use("/api/song", songRoute);
app.use("/api/spotify", spotifyRoute);
app.use("/api/feedback", feedbackRoute);

export default app;
