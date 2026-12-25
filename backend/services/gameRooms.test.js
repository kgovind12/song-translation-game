import assert from "node:assert/strict";
import test from "node:test";
import { GameRooms } from "./gameRooms.js";

const createPlayingRoom = (rooms, track = "Example Song") => {
  const hostSocketId = "host-socket";
  const host = rooms.create(hostSocketId);
  const player = rooms.join({
    code: host.code,
    name: "Player One",
    socketId: "player-one-socket",
  });
  rooms.startGame({
    code: host.code,
    hostSocketId,
  });
  rooms.beginSong({
    code: host.code,
    hostSocketId,
    fromLang: "hi",
    toLang: "en",
  });
  rooms.setSong(host.code, hostSocketId, {
    artist: "Example Artist",
    track,
    translated: "Translated lyrics",
  });

  return { code: host.code, hostSocketId, playerId: player.playerId };
};

test("requires a player before the host can start a room", () => {
  const rooms = new GameRooms();
  const host = rooms.create("host-socket");

  assert.throws(
    () =>
      rooms.startGame({
        code: host.code,
        hostSocketId: "host-socket",
      }),
    /At least one player/
  );
});

test("a wrong guess releases the buzzer and a correct guess ends the round", () => {
  const rooms = new GameRooms();
  const { code, playerId } = createPlayingRoom(rooms);

  rooms.buzz({ code, playerId, socketId: "player-one-socket" });
  const wrongGuess = rooms.submitGuess({
    code,
    playerId,
    socketId: "player-one-socket",
    guess: "Not the song",
  });

  assert.equal(wrongGuess.correct, false);
  assert.equal(wrongGuess.snapshot.round.status, "ready");

  rooms.buzz({ code, playerId, socketId: "player-one-socket" });
  const correctGuess = rooms.submitGuess({
    code,
    playerId,
    socketId: "player-one-socket",
    guess: "Example Artist - Example Song",
  });

  assert.equal(correctGuess.correct, true);
  assert.equal(correctGuess.snapshot.round.status, "solved");
  assert.equal(correctGuess.snapshot.players[0].score, 1);
});

test("a small spelling mistake is corrected and earns the point", () => {
  const rooms = new GameRooms();
  const { code, playerId } = createPlayingRoom(rooms);

  rooms.buzz({ code, playerId, socketId: "player-one-socket" });
  const result = rooms.submitGuess({
    code,
    playerId,
    socketId: "player-one-socket",
    guess: "Exampl Song",
  });

  assert.equal(result.correct, true);
  assert.equal(result.correctedAnswer, "Example Song");
  assert.equal(result.snapshot.players[0].score, 1);
});

test("a typo in a very short title is not accepted", () => {
  const rooms = new GameRooms();
  const { code, playerId } = createPlayingRoom(rooms, "Cat");

  rooms.buzz({ code, playerId, socketId: "player-one-socket" });
  const result = rooms.submitGuess({
    code,
    playerId,
    socketId: "player-one-socket",
    guess: "Cot",
  });

  assert.equal(result.correct, false);
  assert.equal(result.snapshot.players[0].score, 0);
});

test("an adjacent letter swap is treated as a spelling mistake", () => {
  const rooms = new GameRooms();
  const { code, playerId } = createPlayingRoom(rooms, "Song");

  rooms.buzz({ code, playerId, socketId: "player-one-socket" });
  const result = rooms.submitGuess({
    code,
    playerId,
    socketId: "player-one-socket",
    guess: "Snog",
  });

  assert.equal(result.correct, true);
  assert.equal(result.correctedAnswer, "Song");
});

test("the public room snapshot does not contain the answer or lyrics", () => {
  const rooms = new GameRooms();
  const { code } = createPlayingRoom(rooms);
  const snapshot = rooms.snapshot(code);

  assert.equal("artist" in snapshot.round, false);
  assert.equal("track" in snapshot.round, false);
  assert.equal("translated" in snapshot.round, false);
});

test("only one player can claim a ready buzzer", () => {
  const rooms = new GameRooms();
  const host = rooms.create("host-socket");
  const firstPlayer = rooms.join({
    code: host.code,
    name: "First",
    socketId: "first-socket",
  });
  const secondPlayer = rooms.join({
    code: host.code,
    name: "Second",
    socketId: "second-socket",
  });
  rooms.startGame({
    code: host.code,
    hostSocketId: "host-socket",
  });
  rooms.beginSong({
    code: host.code,
    hostSocketId: "host-socket",
    fromLang: "hi",
    toLang: "en",
  });
  rooms.setSong(host.code, "host-socket", {
    artist: "Example Artist",
    track: "Example Song",
    translated: "Translated lyrics",
  });

  rooms.buzz({
    code: host.code,
    playerId: firstPlayer.playerId,
    socketId: "first-socket",
  });
  assert.throws(
    () =>
      rooms.buzz({
        code: host.code,
        playerId: secondPlayer.playerId,
        socketId: "second-socket",
      }),
    /not available/
  );
});

test("host can choose new languages for each song", () => {
  const rooms = new GameRooms();
  const { code, hostSocketId, playerId } = createPlayingRoom(rooms);
  const firstSongLanguages = rooms.snapshot(code);
  assert.equal(firstSongLanguages.fromLang, "hi");
  assert.equal(firstSongLanguages.toLang, "en");

  rooms.buzz({ code, playerId, socketId: "player-one-socket" });
  rooms.submitGuess({
    code,
    playerId,
    socketId: "player-one-socket",
    guess: "Example Song",
  });
  assert.deepEqual(
    rooms.beginSong({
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
  assert.equal(rooms.snapshot(code).fromLang, "es");
  assert.equal(rooms.snapshot(code).toLang, "fr");
});
