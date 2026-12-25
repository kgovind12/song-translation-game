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

export const attachMultiplayer = (io) => {
  const rooms = new GameRooms();

  const publishRoom = (roomCode) => {
    const snapshot = rooms.snapshot(roomCode);
    if (snapshot) io.to(roomCode).emit("room:update", snapshot);
  };

  io.on("connection", (socket) => {
    socket.on("room:create", (acknowledge) => {
      try {
        const snapshot = rooms.create(socket.id);
        socket.data.role = "host";
        socket.data.roomCode = snapshot.code;
        socket.join(snapshot.code);
        respond(acknowledge, { ok: true, snapshot });
      } catch (error) {
        respondWithError(acknowledge, error);
      }
    });

    socket.on("room:join", (payload, acknowledge) => {
      try {
        const result = rooms.join({
          code: payload?.code,
          name: payload?.name,
          playerId: payload?.playerId,
          socketId: socket.id,
        });
        socket.data.role = "player";
        socket.data.roomCode = result.snapshot.code;
        socket.data.playerId = result.playerId;
        socket.join(result.snapshot.code);
        respond(acknowledge, { ok: true, ...result });
        publishRoom(result.snapshot.code);
      } catch (error) {
        respondWithError(acknowledge, error);
      }
    });

    socket.on("host:start-game", (acknowledge) => {
      try {
        if (socket.data.role !== "host") {
          throw new Error("Only the host can start the game.");
        }
        const snapshot = rooms.startGame({
          code: socket.data.roomCode,
          hostSocketId: socket.id,
        });
        respond(acknowledge, { ok: true, snapshot });
        publishRoom(snapshot.code);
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
        const { fromLang, toLang } = rooms.beginSong({
          code,
          hostSocketId: socket.id,
          fromLang: payload?.fromLang,
          toLang: payload?.toLang,
        });
        respond(acknowledge, { ok: true });
        publishRoom(code);

        try {
          const song = await getTranslatedSong(fromLang, toLang);
          if (!socket.connected) return;
          const snapshot = rooms.setSong(code, socket.id, song);
          socket.emit("host:song", song);
          io.to(code).emit("room:update", snapshot);
        } catch (error) {
          if (!socket.connected) return;
          console.error("Unable to load multiplayer song:", error);
          const snapshot = rooms.failSong(code, socket.id);
          socket.emit("host:song-error", {
            message: "Could not load a song. Check the backend configuration and logs.",
          });
          io.to(code).emit("room:update", snapshot);
        }
      } catch (error) {
        respondWithError(acknowledge, error);
      }
    });

    socket.on("player:buzz", (acknowledge) => {
      try {
        if (socket.data.role !== "player") {
          throw new Error("Join the room as a player before buzzing.");
        }
        const snapshot = rooms.buzz({
          code: socket.data.roomCode,
          playerId: socket.data.playerId,
          socketId: socket.id,
        });
        respond(acknowledge, { ok: true });
        publishRoom(snapshot.code);
      } catch (error) {
        respondWithError(acknowledge, error);
      }
    });

    socket.on("player:submit-guess", (payload, acknowledge) => {
      try {
        if (socket.data.role !== "player") {
          throw new Error("Join the room as a player before answering.");
        }
        const result = rooms.submitGuess({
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
        publishRoom(result.snapshot.code);
      } catch (error) {
        respondWithError(acknowledge, error);
      }
    });

    socket.on("disconnect", () => {
      const { updatedRooms, closedRooms } = rooms.disconnect(socket.id);
      for (const roomCode of updatedRooms) publishRoom(roomCode);
      for (const roomCode of closedRooms) {
        io.to(roomCode).emit("room:closed", {
          message: "The host left the game.",
        });
      }
    });
  });
};
