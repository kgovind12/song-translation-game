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

  constructor({ redis = null } = {}) {
    this.redis = redis;
  }

  async create(hostSocketId) {
    let roomCode;
    const hostToken = randomUUID();
    let created = false;
    do {
      roomCode = createRoomCode();
      if (this.redis) {
        created = (await this.redis.set(
          this.#roomKey(roomCode),
          JSON.stringify(this.#newRoom(roomCode, hostSocketId, hostToken)),
          { NX: true, EX: 14400 }
        )) === "OK";
      } else {
        created = !this.rooms.has(roomCode);
        if (created) {
          this.rooms.set(
            roomCode,
            this.#newRoom(roomCode, hostSocketId, hostToken)
          );
        }
      }
    } while (!created);

    return { snapshot: await this.snapshot(roomCode), hostToken };
  }

  async join({ code, name, socketId, playerId }) {
    const roomCode = String(code || "").trim().toUpperCase();
    return this.#mutate(roomCode, (room) => {
      if (playerId) {
        const existingPlayer = room.players.find((player) => player.id === playerId);
        if (existingPlayer) {
          existingPlayer.online = true;
          existingPlayer.socketId = socketId;
          return {
            playerId: existingPlayer.id,
            snapshot: this.#snapshot(room),
          };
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

      return { playerId: player.id, snapshot: this.#snapshot(room) };
    });
  }

  async rejoinHost({ code, hostToken, socketId }) {
    return this.#mutate(code, (room) => {
      if (!hostToken || room.hostToken !== hostToken) {
        throw new Error("This host session could not be restored.");
      }
      room.hostSocketId = socketId;
      return {
        snapshot: this.#snapshot(room),
        song:
          room.round.track && room.round.translated
            ? {
                artist: room.round.artist,
                track: room.round.track,
                translated: room.round.translated,
              }
            : null,
      };
    });
  }

  async leaveHost({ code, hostSocketId }) {
    return this.#mutate(
      code,
      (room) => {
        this.#requireHost(room, hostSocketId);
        return true;
      },
      { deleteRoom: true }
    );
  }

  async startGame({ code, hostSocketId }) {
    return this.#mutate(code, (room) => {
      this.#requireHost(room, hostSocketId);
      if (room.status !== "lobby") {
        throw new Error("The game has already started.");
      }
      if (room.players.length === 0) {
        throw new Error("At least one player must join before starting.");
      }
      room.status = "playing";
      return this.#snapshot(room);
    });
  }

  async beginSong({ code, hostSocketId, fromLang, toLang }) {
    return this.#mutate(code, (room) => {
      this.#requireHost(room, hostSocketId);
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
    });
  }

  async setSong(code, hostSocketId, song) {
    return this.#mutate(code, (room) => {
      this.#requireHost(room, hostSocketId);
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
      return this.#snapshot(room);
    });
  }

  async failSong(code, hostSocketId) {
    return this.#mutate(code, (room) => {
      this.#requireHost(room, hostSocketId);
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
      return this.#snapshot(room);
    });
  }

  async buzz({ code, playerId, socketId }) {
    return this.#mutate(code, (room) => {
      this.#requirePlayer(room, playerId, socketId);
      if (room.status !== "playing" || room.round.status !== "ready") {
        throw new Error("The buzzer is not available right now.");
      }

      room.round.status = "buzzed";
      room.round.buzzedPlayerId = playerId;
      return this.#snapshot(room);
    });
  }

  async submitGuess({ code, playerId, socketId, guess }) {
    return this.#mutate(code, (room) => {
      this.#requirePlayer(room, playerId, socketId);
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
        return { correct: false, snapshot: this.#snapshot(room) };
      }

      player.score += 1;
      room.round.status = "solved";
      room.round.solvedByPlayerId = playerId;
      room.round.buzzedPlayerId = null;
      return {
        correct: true,
        correctedAnswer: correctedAnswer?.display,
        snapshot: this.#snapshot(room),
      };
    });
  }

  async disconnect({ code, socketId, role }) {
    const result = await this.#mutate(
      code,
      (room) => {
        if (role === "host" && room.hostSocketId === socketId) {
          room.hostSocketId = null;
          return { updatedRooms: [room.code], closedRooms: [] };
        }

        const player = room.players.find((item) => item.socketId === socketId);
        if (!player) return { updatedRooms: [], closedRooms: [] };

        player.online = false;
        player.socketId = null;
        if (
          room.round.status === "buzzed" &&
          room.round.buzzedPlayerId === player.id
        ) {
          room.round.status = "ready";
          room.round.buzzedPlayerId = null;
        }
        return { updatedRooms: [room.code], closedRooms: [] };
      },
      { allowMissing: true }
    );
    return result || { updatedRooms: [], closedRooms: [] };
  }

  async snapshot(code) {
    const room = await this.#getRoom(code);
    if (!room) return null;

    return this.#snapshot(room);
  }

  #snapshot(room) {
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

  #newRoom(code, hostSocketId, hostToken) {
    return {
      code,
      hostSocketId,
      hostToken,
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
  }

  #requireHost(room, socketId) {
    if (room.hostSocketId !== socketId) {
      throw new Error("Only the host can control this game.");
    }
  }

  #requirePlayer(room, playerId, socketId) {
    const player = room.players.find((item) => item.id === playerId);
    if (!player || !player.online || player.socketId !== socketId) {
      throw new Error("Rejoin the room before playing.");
    }
  }

  async #getRoom(code) {
    if (this.redis) {
      const data = await this.redis.get(this.#roomKey(code));
      return data ? JSON.parse(data) : null;
    }
    return this.rooms.get(code) ?? null;
  }

  async #mutate(
    code,
    action,
    { allowMissing = false, deleteRoom = false } = {}
  ) {
    if (!this.redis) {
      const room = this.rooms.get(code);
      if (!room) {
        if (allowMissing) return null;
        throw new Error("That room code was not found.");
      }
      const result = action(room);
      if (deleteRoom) this.rooms.delete(code);
      return result;
    }

    const roomKey = this.#roomKey(code);
    const lockKey = `${roomKey}:lock`;
    const token = randomUUID();
    let acquired = false;

    for (let attempt = 0; attempt < 60; attempt += 1) {
      if (
        (await this.redis.set(lockKey, token, { NX: true, PX: 30000 })) ===
        "OK"
      ) {
        acquired = true;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    if (!acquired) {
      throw new Error("The room is busy. Please try again.");
    }

    try {
      const room = await this.#getRoom(code);
      if (!room) {
        if (allowMissing) return null;
        throw new Error("That room code was not found.");
      }
      const result = action(room);
      if (deleteRoom) {
        await this.redis.del(roomKey);
      } else {
        await this.redis.set(roomKey, JSON.stringify(room), { EX: 14400 });
      }
      return result;
    } finally {
      await this.redis.eval(
        "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) else return 0 end",
        { keys: [lockKey], arguments: [token] }
      );
    }
  }

  #roomKey(code) {
    return `strofi:room:${code}`;
  }

  #validateLanguages(fromLang, toLang) {
    if (!LANGUAGES.has(fromLang) || !LANGUAGES.has(toLang) || fromLang === toLang) {
      throw new Error("Choose two different supported languages.");
    }
  }
}
