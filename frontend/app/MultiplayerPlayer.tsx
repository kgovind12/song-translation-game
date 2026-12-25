"use client";

import { useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { getApiBaseUrl } from "./api";
import { playBuzzerSound, unlockBuzzerAudio } from "./buzzerAudio";
import DeveloperNotes from "./DeveloperNotes";
import type { RoomSnapshot, SocketReply } from "./multiplayerTypes";

interface MultiplayerPlayerProps {
  initialRoomCode: string;
  onBack: () => void;
}

const PLAYER_SESSION_KEY = "strofi:player-session";

export default function MultiplayerPlayer({
  initialRoomCode,
  onBack,
}: MultiplayerPlayerProps) {
  const socketRef = useRef<Socket | null>(null);
  const playerIdRef = useRef<string | null>(null);
  const lastBuzzedPlayerIdRef = useRef<string | null>(null);
  const roomCodeRef = useRef(initialRoomCode);
  const nameRef = useRef("");
  const [connected, setConnected] = useState(false);
  const [roomCode, setRoomCode] = useState(initialRoomCode);
  const [name, setName] = useState("");
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [guess, setGuess] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    roomCodeRef.current = initialRoomCode;
    nameRef.current = "";
    playerIdRef.current = null;
    const savedSession = window.localStorage.getItem(PLAYER_SESSION_KEY);
    if (savedSession) {
      try {
        const session = JSON.parse(savedSession) as {
          code?: string;
          name?: string;
          playerId?: string;
        };
        if (
          session.code &&
          session.name &&
          session.playerId &&
          (!initialRoomCode || session.code === initialRoomCode)
        ) {
          roomCodeRef.current = session.code;
          nameRef.current = session.name;
          playerIdRef.current = session.playerId;
        } else {
          window.localStorage.removeItem(PLAYER_SESSION_KEY);
        }
      } catch {
        window.localStorage.removeItem(PLAYER_SESSION_KEY);
      }
    }

    const socket = io(getApiBaseUrl(), {
      path: "/api/socket-io/socket.io",
      transports: ["websocket"],
    });
    socketRef.current = socket;

    socket.on("connect", () => {
      setConnected(true);
      setMessage("");
      const savedPlayerId = playerIdRef.current;
      if (savedPlayerId) {
        socket.emit(
          "room:join",
          {
            code: roomCodeRef.current,
            name: nameRef.current,
            playerId: savedPlayerId,
          },
          (reply: SocketReply) => {
            if (reply.ok && reply.snapshot) {
              setRoom(reply.snapshot);
              setPlayerId(savedPlayerId);
              setName(nameRef.current);
            } else if (reply.error) {
              window.localStorage.removeItem(PLAYER_SESSION_KEY);
              playerIdRef.current = null;
              setPlayerId(null);
              setRoom(null);
              setMessage(reply.error);
            }
          }
        );
      }
    });
    socket.on("disconnect", () => setConnected(false));
    socket.on("connect_error", () => {
      setConnected(false);
      setMessage(
        "Cannot reach the multiplayer backend. Ask the host to restart it and try again."
      );
    });
    socket.on("room:update", (snapshot: RoomSnapshot) => {
      if (snapshot.round.status === "buzzed") {
        const buzzedPlayerId = snapshot.round.buzzedPlayerId;
        if (
          buzzedPlayerId &&
          lastBuzzedPlayerIdRef.current !== buzzedPlayerId
        ) {
          if (buzzedPlayerId !== playerIdRef.current) {
            playBuzzerSound();
          }
          lastBuzzedPlayerIdRef.current = buzzedPlayerId;
        }
      } else {
        lastBuzzedPlayerIdRef.current = null;
      }
      setRoom(snapshot);
      if (snapshot.round.status === "solved") {
        const isWinner =
          snapshot.round.solvedByPlayerId === playerIdRef.current;
        setMessage(
          isWinner
            ? "Correct! You got the point!"
            : `${snapshot.round.solvedByName || "Another player"} got it!`
        );
      } else if (snapshot.round.status === "loading") {
        setMessage("");
      }
    });
    socket.on("room:closed", ({ message: roomMessage }: { message: string }) => {
      setRoom(null);
      setPlayerId(null);
      playerIdRef.current = null;
      window.localStorage.removeItem(PLAYER_SESSION_KEY);
      setMessage(roomMessage);
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [initialRoomCode]);

  const joinRoom = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    unlockBuzzerAudio();
    setMessage("");
    socketRef.current?.emit(
      "room:join",
      { code: roomCode, name },
      (reply: SocketReply) => {
        if (!reply.ok || !reply.snapshot || !reply.playerId) {
          setMessage(reply.error || "Could not join that room.");
          return;
        }
        setRoom(reply.snapshot);
        setPlayerId(reply.playerId);
        playerIdRef.current = reply.playerId;
        window.localStorage.setItem(
          PLAYER_SESSION_KEY,
          JSON.stringify({ code: roomCode, name, playerId: reply.playerId })
        );
      }
    );
  };

  const buzz = () => {
    unlockBuzzerAudio();
    socketRef.current?.emit("player:buzz", (reply: SocketReply) => {
      if (!reply.ok) {
        setMessage(reply.error || "The buzzer is unavailable.");
      } else {
        setMessage("");
        playBuzzerSound();
      }
    });
  };

  const submitGuess = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);
    socketRef.current?.emit(
      "player:submit-guess",
      { guess },
      (reply: SocketReply) => {
        setSubmitting(false);
        setGuess("");
        if (!reply.ok) {
          setMessage(reply.error || "Could not submit that answer.");
        } else if (reply.correct) {
          setMessage(
            reply.correctedAnswer
              ? `Correct! We corrected it to "${reply.correctedAnswer}"—you got the point!`
              : "Correct! You got the point!"
          );
        } else {
          setMessage("Not quite. The buzzer is open again!");
        }
      }
    );
  };

  const player = room?.players.find((item) => item.id === playerId);
  const isBuzzedPlayer =
    !!playerId &&
    room?.round.status === "buzzed" &&
    room.round.buzzedPlayerId === playerId;
  const canBuzz = room?.status === "playing" && room.round.status === "ready";

  return (
    <main className="min-h-[100svh] bg-[#0f0f0f] px-4 py-6 text-white">
      <div className="fixed right-4 top-4 z-40">
        <DeveloperNotes />
      </div>
      <div className="mx-auto flex min-h-[calc(100svh-3rem)] max-w-lg flex-col">
        <button
          onClick={onBack}
          className="self-start text-sm text-gray-400 hover:text-white"
        >
          ← Game modes
        </button>

        {!room ? (
          <section className="my-auto rounded-2xl border border-gray-800 bg-[#1a1a1a] p-6">
            <h1 className="mb-2 text-3xl font-bold">Strofi 🎵</h1>
            <p className="mb-6 text-gray-400">
              Enter the room code and your name to join the game.
            </p>
            <form onSubmit={joinRoom} className="space-y-4">
              <label className="block text-sm text-gray-400">
                Room code
                <input
                  autoCapitalize="characters"
                  autoComplete="off"
                  maxLength={6}
                  required
                  value={roomCode}
                  onChange={(event) => {
                    const value = event.target.value.toUpperCase();
                    setRoomCode(value);
                    roomCodeRef.current = value;
                  }}
                  className="mt-2 w-full rounded-lg border border-gray-700 bg-[#0f0f0f] p-4 text-center text-2xl font-bold tracking-[0.25em] text-white"
                />
              </label>
              <label className="block text-sm text-gray-400">
                Your name
                <input
                  autoComplete="nickname"
                  maxLength={24}
                  required
                  value={name}
                  onChange={(event) => {
                    setName(event.target.value);
                    nameRef.current = event.target.value;
                  }}
                  className="mt-2 w-full rounded-lg border border-gray-700 bg-[#0f0f0f] p-4 text-lg text-white"
                  placeholder="Name shown to the host"
                />
              </label>
              <button
                type="submit"
                disabled={!connected || roomCode.trim().length !== 6 || !name.trim()}
                className="w-full rounded-lg bg-[#D75910] py-4 text-lg font-bold disabled:cursor-not-allowed disabled:opacity-50"
              >
                {connected ? "Join game" : "Connecting…"}
              </button>
            </form>
            {message && (
              <p className="mt-4 text-sm text-red-300" role="status">
                {message}
              </p>
            )}
          </section>
        ) : (
          <section className="my-auto">
            <div className="mb-5 text-center">
              <p className="text-sm font-semibold text-gray-400">Strofi 🎵</p>
              <p className="text-sm text-gray-400">Room {room.code}</p>
              <h1 className="mt-1 text-3xl font-bold">
                {player?.name || name}
              </h1>
              <p className="mt-1 text-gray-400">
                Score: {player?.score ?? 0}
              </p>
            </div>

            {room.status === "lobby" && (
              <div className="rounded-2xl border border-gray-800 bg-[#1a1a1a] p-8 text-center">
                <div className="mb-5 text-6xl" aria-hidden="true">
                  🎵
                </div>
                <p className="text-xl font-semibold">You’re in!</p>
                <p className="mt-2 text-gray-400">
                  Waiting for the host to start the game.
                </p>
              </div>
            )}

            {room.status === "playing" && (
              <div className="rounded-2xl border border-gray-800 bg-[#1a1a1a] p-5 text-center">
                {canBuzz && (
                  <>
                    <p className="mb-5 text-gray-300">
                      Think you know the song? Buzz in!
                    </p>
                    <button
                      onClick={buzz}
                      className="mx-auto flex aspect-square w-full max-w-[19rem] items-center justify-center rounded-full border-[10px] border-red-300 bg-red-600 text-4xl font-black uppercase tracking-wider shadow-[0_0_45px_rgba(239,68,68,0.4)] transition-transform active:scale-95"
                    >
                      Buzz!
                    </button>
                    <p className="mt-5 text-sm text-gray-500">
                      No timer—take your time listening and thinking.
                    </p>
                  </>
                )}

                {isBuzzedPlayer && (
                  <form onSubmit={submitGuess} className="space-y-4">
                    <p className="text-xl font-bold text-[#FF9858]">
                      You buzzed first! Type your answer.
                    </p>
                    <input
                      autoFocus
                      autoComplete="off"
                      value={guess}
                      onChange={(event) => setGuess(event.target.value)}
                      className="w-full rounded-lg border border-gray-700 bg-[#0f0f0f] p-4 text-lg text-white"
                      placeholder="Song title or artist + title"
                    />
                    <button
                      type="submit"
                      disabled={!guess.trim() || submitting}
                      className="w-full rounded-lg bg-[#D75910] py-4 text-lg font-bold disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {submitting ? "Checking…" : "Submit answer"}
                    </button>
                  </form>
                )}

                {room.round.status === "buzzed" && !isBuzzedPlayer && (
                  <div className="py-12">
                    <div className="mb-4 text-5xl" aria-hidden="true">
                      🔔
                    </div>
                    <p className="text-xl font-semibold">
                      {room.round.buzzedPlayerName} is guessing…
                    </p>
                    <p className="mt-2 text-gray-400">
                      Get ready—the buzzer will reopen if they’re wrong.
                    </p>
                  </div>
                )}

                {room.round.status === "loading" && (
                  <p className="py-12 text-lg text-gray-300">
                    The host is loading a song…
                  </p>
                )}
                {room.round.status === "idle" && (
                  <p className="py-12 text-lg text-gray-300">
                    Waiting for the host to load a song…
                  </p>
                )}
                {room.round.status === "error" && (
                  <p className="py-12 text-lg text-gray-300">
                    The host will try loading another song.
                  </p>
                )}
                {room.round.status === "solved" && (
                  <div className="py-12">
                    <div className="mb-4 text-5xl" aria-hidden="true">
                      🎉
                    </div>
                    <p className="text-xl font-bold text-green-400">
                      {room.round.solvedByName} got it!
                    </p>
                    <p className="mt-2 text-gray-400">
                      Waiting for the host to load the next song.
                    </p>
                  </div>
                )}
              </div>
            )}

            {message && (
              <p
                className={`mt-4 rounded-lg p-3 text-center font-medium ${
                  message.startsWith("Correct")
                    || message.endsWith("got it!")
                    ? "bg-green-950/50 text-green-300"
                    : message.startsWith("Not quite")
                      ? "bg-yellow-950/50 text-yellow-200"
                      : "bg-red-950/50 text-red-300"
                }`}
                role="status"
              >
                {message}
              </p>
            )}
          </section>
        )}
      </div>
    </main>
  );
}
