import assert from "node:assert/strict";
import test from "node:test";
import { GameRooms } from "./gameRooms.js";

const createRedisStore = () => {
  const values = new Map();
  return {
    async get(key) {
      return values.get(key) ?? null;
    },
    async set(key, value, options = {}) {
      if (options.NX && values.has(key)) return null;
      values.set(key, value);
      return "OK";
    },
    async del(key) {
      return values.delete(key) ? 1 : 0;
    },
    async eval(_script, { keys, arguments: args }) {
      if (values.get(keys[0]) === args[0]) {
        values.delete(keys[0]);
        return 1;
      }
      return 0;
    },
  };
};

const createPlayingRoom = async (rooms, track = "Example Song") => {
  const hostSocketId = "host-socket";
  const { snapshot: host, hostToken } = await rooms.create(hostSocketId);
  const player = await rooms.join({
    code: host.code,
    name: "Player One",
    socketId: "player-one-socket",
  });
  await rooms.startGame({
    code: host.code,
    hostSocketId,
  });
  await rooms.beginSong({
    code: host.code,
    hostSocketId,
    fromLang: "hi",
    toLang: "en",
  });
  await rooms.setSong(host.code, hostSocketId, {
    artist: "Example Artist",
    track,
    translated: "Translated lyrics",
  });

  return {
    code: host.code,
    hostSocketId,
    hostToken,
    playerId: player.playerId,
  };
};

test("requires a player before the host can start a room", async () => {
  const rooms = new GameRooms();
  const { snapshot: host } = await rooms.create("host-socket");

  await assert.rejects(
    () =>
      rooms.startGame({
        code: host.code,
        hostSocketId: "host-socket",
      }),
    /At least one player/
  );
});

test("a wrong guess releases the buzzer and a correct guess ends the round", async () => {
  const rooms = new GameRooms();
  const { code, playerId } = await createPlayingRoom(rooms);

  await rooms.buzz({ code, playerId, socketId: "player-one-socket" });
  const wrongGuess = await rooms.submitGuess({
    code,
    playerId,
    socketId: "player-one-socket",
    guess: "Not the song",
  });

  assert.equal(wrongGuess.correct, false);
  assert.equal(wrongGuess.snapshot.round.status, "ready");

  await rooms.buzz({ code, playerId, socketId: "player-one-socket" });
  const correctGuess = await rooms.submitGuess({
    code,
    playerId,
    socketId: "player-one-socket",
    guess: "Example Artist - Example Song",
  });

  assert.equal(correctGuess.correct, true);
  assert.equal(correctGuess.snapshot.round.status, "solved");
  assert.equal(correctGuess.snapshot.players[0].score, 1);
});

test("a small spelling mistake is corrected and earns the point", async () => {
  const rooms = new GameRooms();
  const { code, playerId } = await createPlayingRoom(rooms);

  await rooms.buzz({ code, playerId, socketId: "player-one-socket" });
  const result = await rooms.submitGuess({
    code,
    playerId,
    socketId: "player-one-socket",
    guess: "Exampl Song",
  });

  assert.equal(result.correct, true);
  assert.equal(result.correctedAnswer, "Example Song");
  assert.equal(result.snapshot.players[0].score, 1);
});

test("a typo in a very short title is not accepted", async () => {
  const rooms = new GameRooms();
  const { code, playerId } = await createPlayingRoom(rooms, "Cat");

  await rooms.buzz({ code, playerId, socketId: "player-one-socket" });
  const result = await rooms.submitGuess({
    code,
    playerId,
    socketId: "player-one-socket",
    guess: "Cot",
  });

  assert.equal(result.correct, false);
  assert.equal(result.snapshot.players[0].score, 0);
});

test("an adjacent letter swap is treated as a spelling mistake", async () => {
  const rooms = new GameRooms();
  const { code, playerId } = await createPlayingRoom(rooms, "Song");

  await rooms.buzz({ code, playerId, socketId: "player-one-socket" });
  const result = await rooms.submitGuess({
    code,
    playerId,
    socketId: "player-one-socket",
    guess: "Snog",
  });

  assert.equal(result.correct, true);
  assert.equal(result.correctedAnswer, "Song");
});

test("the public room snapshot does not contain the answer or lyrics", async () => {
  const rooms = new GameRooms();
  const { code } = await createPlayingRoom(rooms);
  const snapshot = await rooms.snapshot(code);

  assert.equal("artist" in snapshot.round, false);
  assert.equal("track" in snapshot.round, false);
  assert.equal("translated" in snapshot.round, false);
});

test("only one player can claim a ready buzzer", async () => {
  const rooms = new GameRooms();
  const { snapshot: host } = await rooms.create("host-socket");
  const firstPlayer = await rooms.join({
    code: host.code,
    name: "First",
    socketId: "first-socket",
  });
  const secondPlayer = await rooms.join({
    code: host.code,
    name: "Second",
    socketId: "second-socket",
  });
  await rooms.startGame({
    code: host.code,
    hostSocketId: "host-socket",
  });
  await rooms.beginSong({
    code: host.code,
    hostSocketId: "host-socket",
    fromLang: "hi",
    toLang: "en",
  });
  await rooms.setSong(host.code, "host-socket", {
    artist: "Example Artist",
    track: "Example Song",
    translated: "Translated lyrics",
  });

  await rooms.buzz({
    code: host.code,
    playerId: firstPlayer.playerId,
    socketId: "first-socket",
  });
  await assert.rejects(
    () =>
      rooms.buzz({
        code: host.code,
        playerId: secondPlayer.playerId,
        socketId: "second-socket",
      }),
    /not available/
  );
});

test("host can choose new languages for each song", async () => {
  const rooms = new GameRooms();
  const { code, hostSocketId, playerId } = await createPlayingRoom(rooms);
  const firstSongLanguages = await rooms.snapshot(code);
  assert.equal(firstSongLanguages.fromLang, "hi");
  assert.equal(firstSongLanguages.toLang, "en");

  await rooms.buzz({ code, playerId, socketId: "player-one-socket" });
  await rooms.submitGuess({
    code,
    playerId,
    socketId: "player-one-socket",
    guess: "Example Song",
  });
  assert.deepEqual(
    await rooms.beginSong({
      code,
      hostSocketId,
      fromLang: "es",
      toLang: "fr",
    }),
    {
      fromLang: "es",
      toLang: "fr",
    }
  );
  const changedLanguages = await rooms.snapshot(code);
  assert.equal(changedLanguages.fromLang, "es");
  assert.equal(changedLanguages.toLang, "fr");
});

test("room state is shared between GameRooms instances using Redis", async () => {
  const redis = createRedisStore();
  const hostRooms = new GameRooms({ redis });
  const playerRooms = new GameRooms({ redis });
  const { snapshot: host } = await hostRooms.create("host-socket");
  const joined = await playerRooms.join({
    code: host.code,
    name: "Player Two",
    socketId: "player-two-socket",
  });

  assert.equal(joined.snapshot.players[0].name, "Player Two");
  assert.equal((await hostRooms.snapshot(host.code)).players.length, 1);
});

test("Redis room locking allows only one player to claim the buzzer", async () => {
  const redis = createRedisStore();
  const firstRooms = new GameRooms({ redis });
  const secondRooms = new GameRooms({ redis });
  const hostSocketId = "host-socket";
  const { snapshot: host } = await firstRooms.create(hostSocketId);
  const firstPlayer = await firstRooms.join({
    code: host.code,
    name: "First",
    socketId: "first-socket",
  });
  const secondPlayer = await secondRooms.join({
    code: host.code,
    name: "Second",
    socketId: "second-socket",
  });
  await firstRooms.startGame({ code: host.code, hostSocketId });
  await firstRooms.beginSong({
    code: host.code,
    hostSocketId,
    fromLang: "hi",
    toLang: "en",
  });
  await firstRooms.setSong(host.code, hostSocketId, {
    artist: "Example Artist",
    track: "Example Song",
    translated: "Translated lyrics",
  });

  const results = await Promise.allSettled([
    firstRooms.buzz({
      code: host.code,
      playerId: firstPlayer.playerId,
      socketId: "first-socket",
    }),
    secondRooms.buzz({
      code: host.code,
      playerId: secondPlayer.playerId,
      socketId: "second-socket",
    }),
  ]);

  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  assert.equal(results.filter((result) => result.status === "rejected").length, 1);
});

test("host can restore a room after a socket disconnect", async () => {
  const rooms = new GameRooms();
  const { code, hostSocketId, hostToken } = await createPlayingRoom(rooms);

  await rooms.disconnect({
    code,
    socketId: hostSocketId,
    role: "host",
  });
  const restored = await rooms.rejoinHost({
    code,
    hostToken,
    socketId: "reconnected-host",
  });

  assert.equal(restored.snapshot.code, code);
  assert.equal(restored.song.track, "Example Song");
  assert.equal(restored.snapshot.round.status, "ready");
});
