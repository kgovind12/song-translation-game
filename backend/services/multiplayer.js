import { GameRooms } from "./gameRooms.js";
import { getTranslatedSong } from "../routes/song.js";

const respond = (acknowledge, result) => {
  if (typeof acknowledge === "function") acknowledge(result);
};

const respondWithError = (acknowledge, error) => {
  respond(acknowledge, {
    ok: false,
    error: error instanceof Error ? error.message : "The request failed.",
  });
};

export const attachMultiplayer = (io, { redis = null } = {}) => {
  const rooms = new GameRooms({ redis });

  const publishRoom = async (roomCode) => {
    const snapshot = await rooms.snapshot(roomCode);
    if (snapshot) io.to(roomCode).emit("room:update", snapshot);
  };

  io.on("connection", (socket) => {
    socket.on("room:create", async (acknowledge) => {
      try {
        const { snapshot, hostToken } = await rooms.create(socket.id);
        socket.data.role = "host";
        socket.data.roomCode = snapshot.code;
        socket.data.hostToken = hostToken;
        await socket.join(snapshot.code);
        respond(acknowledge, { ok: true, snapshot, hostToken });
      } catch (error) {
        respondWithError(acknowledge, error);
      }
    });

    socket.on("host:rejoin", async (payload, acknowledge) => {
      try {
        const result = await rooms.rejoinHost({
          code: payload?.code,
          hostToken: payload?.hostToken,
          socketId: socket.id,
        });
        socket.data.role = "host";
        socket.data.roomCode = result.snapshot.code;
        socket.data.hostToken = payload.hostToken;
        await socket.join(result.snapshot.code);
        respond(acknowledge, { ok: true, ...result });
        await publishRoom(result.snapshot.code);
      } catch (error) {
        respondWithError(acknowledge, error);
      }
    });

    socket.on("host:leave", async (acknowledge) => {
      try {
        if (socket.data.role !== "host") {
          throw new Error("Only the host can close this game.");
        }
        const code = socket.data.roomCode;
        await rooms.leaveHost({ code, hostSocketId: socket.id });
        io.to(code).emit("room:closed", {
          message: "The host left the game.",
        });
        socket.data.role = null;
        respond(acknowledge, { ok: true });
      } catch (error) {
        respondWithError(acknowledge, error);
      }
    });

    socket.on("room:join", async (payload, acknowledge) => {
      try {
        const result = await rooms.join({
          code: payload?.code,
          name: payload?.name,
          playerId: payload?.playerId,
          socketId: socket.id,
        });
        socket.data.role = "player";
        socket.data.roomCode = result.snapshot.code;
        socket.data.playerId = result.playerId;
        await socket.join(result.snapshot.code);
        respond(acknowledge, { ok: true, ...result });
        await publishRoom(result.snapshot.code);
      } catch (error) {
        respondWithError(acknowledge, error);
      }
    });

    socket.on("host:start-game", async (acknowledge) => {
      try {
        if (socket.data.role !== "host") {
          throw new Error("Only the host can start the game.");
        }
        const snapshot = await rooms.startGame({
          code: socket.data.roomCode,
          hostSocketId: socket.id,
        });
        respond(acknowledge, { ok: true, snapshot });
        await publishRoom(snapshot.code);
      } catch (error) {
        respondWithError(acknowledge, error);
      }
    });

    socket.on("host:get-song", async (payload, acknowledge) => {
      try {
        if (socket.data.role !== "host") {
          throw new Error("Only the host can load a song.");
        }
        const code = socket.data.roomCode;
        const { fromLang, toLang } = await rooms.beginSong({
          code,
          hostSocketId: socket.id,
          fromLang: payload?.fromLang,
          toLang: payload?.toLang,
        });
        respond(acknowledge, { ok: true });
        await publishRoom(code);

        try {
          const song = await getTranslatedSong(fromLang, toLang);
          if (!socket.connected) return;
          const snapshot = await rooms.setSong(code, socket.id, song);
          socket.emit("host:song", song);
          io.to(code).emit("room:update", snapshot);
        } catch (error) {
          if (!socket.connected) return;
          console.error("Unable to load multiplayer song:", error);
          const snapshot = await rooms.failSong(code, socket.id);
          socket.emit("host:song-error", {
            message: "Could not load a song. Check the backend configuration and logs.",
          });
          io.to(code).emit("room:update", snapshot);
        }
      } catch (error) {
        respondWithError(acknowledge, error);
      }
    });

    socket.on("player:buzz", async (acknowledge) => {
      try {
        if (socket.data.role !== "player") {
          throw new Error("Join the room as a player before buzzing.");
        }
        const snapshot = await rooms.buzz({
          code: socket.data.roomCode,
          playerId: socket.data.playerId,
          socketId: socket.id,
        });
        respond(acknowledge, { ok: true });
        await publishRoom(snapshot.code);
      } catch (error) {
        respondWithError(acknowledge, error);
      }
    });

    socket.on("player:submit-guess", async (payload, acknowledge) => {
      try {
        if (socket.data.role !== "player") {
          throw new Error("Join the room as a player before answering.");
        }
        const result = await rooms.submitGuess({
          code: socket.data.roomCode,
          playerId: socket.data.playerId,
          socketId: socket.id,
          guess: payload?.guess,
        });
        respond(acknowledge, {
          ok: true,
          correct: result.correct,
          correctedAnswer: result.correctedAnswer,
        });
        await publishRoom(result.snapshot.code);
      } catch (error) {
        respondWithError(acknowledge, error);
      }
    });

    socket.on("disconnect", async () => {
      try {
        const { updatedRooms, closedRooms } = await rooms.disconnect({
          code: socket.data.roomCode,
          socketId: socket.id,
          role: socket.data.role,
        });
        for (const roomCode of updatedRooms) await publishRoom(roomCode);
        for (const roomCode of closedRooms) {
          io.to(roomCode).emit("room:closed", {
            message: "The host left the game.",
          });
        }
      } catch (error) {
        console.error("Unable to update room after disconnect:", error);
      }
    });
  });
};
