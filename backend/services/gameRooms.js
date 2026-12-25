import { randomInt, randomUUID } from "crypto";

const ROOM_CODE_CHARACTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const LANGUAGES = new Set(["en", "hi", "es", "fr", "ta", "ko"]);

const createRoomCode = () =>
  Array.from(
    { length: 6 },
    () => ROOM_CODE_CHARACTERS[randomInt(ROOM_CODE_CHARACTERS.length)]
  ).join("");

const normalizeAnswer = (value) =>
  value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^\p{Letter}\p{Number}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");

const spellingDistance = (left, right, limit) => {
  const leftChars = [...left];
  const rightChars = [...right];
  if (Math.abs(leftChars.length - rightChars.length) > limit) return limit + 1;

  let previousRow = Array.from(
    { length: rightChars.length + 1 },
    (_, index) => index
  );
  let previousPreviousRow;
  for (let row = 1; row <= leftChars.length; row += 1) {
    const currentRow = [row];
    let rowMinimum = row;
    for (let column = 1; column <= rightChars.length; column += 1) {
      currentRow[column] = Math.min(
        previousRow[column] + 1,
        currentRow[column - 1] + 1,
        previousRow[column - 1] +
          (leftChars[row - 1] === rightChars[column - 1] ? 0 : 1)
      );
      if (
        row > 1 &&
        column > 1 &&
        leftChars[row - 1] === rightChars[column - 2] &&
        leftChars[row - 2] === rightChars[column - 1]
      ) {
        currentRow[column] = Math.min(
          currentRow[column],
          previousPreviousRow[column - 2] + 1
        );
      }
      rowMinimum = Math.min(rowMinimum, currentRow[column]);
    }
    if (rowMinimum > limit) return limit + 1;
    previousPreviousRow = previousRow;
    previousRow = currentRow;
  }
  return previousRow[rightChars.length];
};

const allowedSpellingDistance = (answer) => {
  if (answer.length < 4) return 0;
  if (answer.length < 10) return 1;
  if (answer.length < 18) return 2;
  return 3;
};

export class GameRooms {
  rooms = new Map();

  create(hostSocketId) {
    let roomCode;
    do {
      roomCode = createRoomCode();
    } while (this.rooms.has(roomCode));

    const room = {
      code: roomCode,
      hostSocketId,
      status: "lobby",
      fromLang: null,
      toLang: null,
      players: [],
      round: {
        status: "idle",
        artist: null,
        track: null,
        translated: null,
        buzzedPlayerId: null,
        solvedByPlayerId: null,
      },
    };

    this.rooms.set(roomCode, room);
    return this.snapshot(roomCode);
  }

  join({ code, name, socketId, playerId }) {
    const roomCode = String(code || "").trim().toUpperCase();
    const room = this.rooms.get(roomCode);
    if (!room) {
      throw new Error("That room code was not found.");
    }

    if (playerId) {
      const existingPlayer = room.players.find((player) => player.id === playerId);
      if (existingPlayer) {
        if (existingPlayer.online) {
          throw new Error("That player is already connected.");
        }

        existingPlayer.online = true;
        existingPlayer.socketId = socketId;
        return { playerId: existingPlayer.id, snapshot: this.snapshot(roomCode) };
      }
    }

    if (room.status !== "lobby") {
      throw new Error("This game has already started.");
    }

    const playerName = String(name || "").trim();
    if (!playerName || playerName.length > 24) {
      throw new Error("Enter a name between 1 and 24 characters.");
    }

    const player = {
      id: randomUUID(),
      name: playerName,
      socketId,
      online: true,
      score: 0,
    };
    room.players.push(player);

    return { playerId: player.id, snapshot: this.snapshot(roomCode) };
  }

  startGame({ code, hostSocketId }) {
    const room = this.#requireHost(code, hostSocketId);
    if (room.status !== "lobby") {
      throw new Error("The game has already started.");
    }
    if (room.players.length === 0) {
      throw new Error("At least one player must join before starting.");
    }
    room.status = "playing";
    return this.snapshot(room.code);
  }

  beginSong({ code, hostSocketId, fromLang, toLang }) {
    const room = this.#requireHost(code, hostSocketId);
    if (room.status !== "playing") {
      throw new Error("Start the game before loading a song.");
    }
    if (!["idle", "solved", "error"].includes(room.round.status)) {
      throw new Error("Finish the current round before loading another song.");
    }
    this.#validateLanguages(fromLang, toLang);

    room.fromLang = fromLang;
    room.toLang = toLang;
    room.round = {
      status: "loading",
      artist: null,
      track: null,
      translated: null,
      buzzedPlayerId: null,
      solvedByPlayerId: null,
    };
    return { fromLang, toLang };
  }

  setSong(code, hostSocketId, song) {
    const room = this.#requireHost(code, hostSocketId);
    if (room.round.status !== "loading") {
      throw new Error("There is no song request in progress.");
    }
    if (!song?.artist || !song?.track || !song?.translated) {
      throw new Error("The song response was incomplete.");
    }

    room.round = {
      status: "ready",
      artist: song.artist,
      track: song.track,
      translated: song.translated,
      buzzedPlayerId: null,
      solvedByPlayerId: null,
    };
    return this.snapshot(room.code);
  }

  failSong(code, hostSocketId) {
    const room = this.#requireHost(code, hostSocketId);
    if (room.round.status === "loading") {
      room.round = {
        status: "error",
        artist: null,
        track: null,
        translated: null,
        buzzedPlayerId: null,
        solvedByPlayerId: null,
      };
    }
    return this.snapshot(room.code);
  }

  buzz({ code, playerId, socketId }) {
    const room = this.#requirePlayer(code, playerId, socketId);
    if (room.status !== "playing" || room.round.status !== "ready") {
      throw new Error("The buzzer is not available right now.");
    }

    room.round.status = "buzzed";
    room.round.buzzedPlayerId = playerId;
    return this.snapshot(room.code);
  }

  submitGuess({ code, playerId, socketId, guess }) {
    const room = this.#requirePlayer(code, playerId, socketId);
    if (
      room.round.status !== "buzzed" ||
      room.round.buzzedPlayerId !== playerId
    ) {
      throw new Error("You need to buzz in before submitting an answer.");
    }

    const normalizedGuess = normalizeAnswer(String(guess || ""));
    if (!normalizedGuess) {
      throw new Error("Enter an answer before submitting.");
    }

    const player = room.players.find((item) => item.id === playerId);
    const answerOptions = [
      {
        normalized: normalizeAnswer(room.round.track),
        display: room.round.track,
      },
      {
        normalized: normalizeAnswer(
          `${room.round.artist} ${room.round.track}`
        ),
        display: `${room.round.artist} - ${room.round.track}`,
      },
    ];
    const exactAnswer = answerOptions.find(
      (answer) => normalizedGuess === answer.normalized
    );
    const correctedAnswer = exactAnswer
      ? null
      : answerOptions.find((answer) => {
          const maxDistance = allowedSpellingDistance(answer.normalized);
          if (maxDistance === 0) return false;
          const distance = spellingDistance(
            normalizedGuess,
            answer.normalized,
            maxDistance
          );
          return distance > 0 && distance <= maxDistance;
        });
    const isCorrect = Boolean(exactAnswer || correctedAnswer);

    if (!isCorrect) {
      room.round.status = "ready";
      room.round.buzzedPlayerId = null;
      return { correct: false, snapshot: this.snapshot(room.code) };
    }

    player.score += 1;
    room.round.status = "solved";
    room.round.solvedByPlayerId = playerId;
    room.round.buzzedPlayerId = null;
    return {
      correct: true,
      correctedAnswer: correctedAnswer?.display,
      snapshot: this.snapshot(room.code),
    };
  }

  disconnect(socketId) {
    const updatedRooms = [];
    const closedRooms = [];

    for (const [roomCode, room] of this.rooms) {
      if (room.hostSocketId === socketId) {
        this.rooms.delete(roomCode);
        closedRooms.push(roomCode);
        continue;
      }

      const player = room.players.find((item) => item.socketId === socketId);
      if (!player) continue;

      player.online = false;
      player.socketId = null;
      if (
        room.round.status === "buzzed" &&
        room.round.buzzedPlayerId === player.id
      ) {
        room.round.status = "ready";
        room.round.buzzedPlayerId = null;
      }
      updatedRooms.push(roomCode);
    }

    return { updatedRooms, closedRooms };
  }

  snapshot(code) {
    const room = this.rooms.get(code);
    if (!room) return null;

    const buzzedPlayer = room.players.find(
      (player) => player.id === room.round.buzzedPlayerId
    );
    const solvedByPlayer = room.players.find(
      (player) => player.id === room.round.solvedByPlayerId
    );

    return {
      code: room.code,
      status: room.status,
      fromLang: room.fromLang,
      toLang: room.toLang,
      players: room.players.map(({ id, name, online, score }) => ({
        id,
        name,
        online,
        score,
      })),
      round: {
        status: room.round.status,
        buzzedPlayerId: room.round.buzzedPlayerId,
        buzzedPlayerName: buzzedPlayer?.name ?? null,
        solvedByPlayerId: room.round.solvedByPlayerId,
        solvedByName: solvedByPlayer?.name ?? null,
      },
    };
  }

  #requireHost(code, socketId) {
    const room = this.rooms.get(code);
    if (!room || room.hostSocketId !== socketId) {
      throw new Error("Only the host can control this game.");
    }
    return room;
  }

  #requirePlayer(code, playerId, socketId) {
    const room = this.rooms.get(code);
    const player = room?.players.find((item) => item.id === playerId);
    if (!player || !player.online || player.socketId !== socketId) {
      throw new Error("Rejoin the room before playing.");
    }
    return room;
  }

  #validateLanguages(fromLang, toLang) {
    if (!LANGUAGES.has(fromLang) || !LANGUAGES.has(toLang) || fromLang === toLang) {
      throw new Error("Choose two different supported languages.");
    }
  }
}
