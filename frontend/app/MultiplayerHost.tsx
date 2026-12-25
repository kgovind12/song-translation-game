"use client";

import { useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { getApiBaseUrl } from "./api";
import { playBuzzerSound, unlockBuzzerAudio } from "./buzzerAudio";
import DeveloperNotes from "./DeveloperNotes";
import { cancelSpeech, createLyricsUtterance } from "./speech";
import type {
  RoomSnapshot,
  SocketReply,
  SongData,
} from "./multiplayerTypes";

const languages = [
  { code: "en", name: "English" },
  { code: "hi", name: "Hindi" },
  { code: "es", name: "Spanish" },
  { code: "fr", name: "French" },
  { code: "ta", name: "Tamil" },
  { code: "ko", name: "Korean" },
];

interface MultiplayerHostProps {
  onBack: () => void;
}

const HOST_SESSION_KEY = "strofi:host-session";

export default function MultiplayerHost({ onBack }: MultiplayerHostProps) {
  const socketRef = useRef<Socket | null>(null);
  const lastBuzzedPlayerIdRef = useRef<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [song, setSong] = useState<SongData | null>(null);
  const [visibleStanzas, setVisibleStanzas] = useState(1);
  const [fromLang, setFromLang] = useState("hi");
  const [toLang, setToLang] = useState("en");
  const [loadingSong, setLoadingSong] = useState(false);
  const [message, setMessage] = useState("");
  const [copied, setCopied] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speechError, setSpeechError] = useState("");

  useEffect(() => {
    const socket = io(getApiBaseUrl(), {
      path: "/api/socket-io/socket.io",
      transports: ["websocket"],
    });
    socketRef.current = socket;
    socket.on("connect", () => {
      setConnected(true);
      setMessage("");
      const savedSession = window.localStorage.getItem(HOST_SESSION_KEY);
      if (!savedSession) return;

      try {
        const session = JSON.parse(savedSession) as {
          code?: string;
          hostToken?: string;
        };
        if (!session.code || !session.hostToken) {
          window.localStorage.removeItem(HOST_SESSION_KEY);
          return;
        }
        socket.emit(
          "host:rejoin",
          session,
          (reply: SocketReply) => {
            if (!reply.ok || !reply.snapshot) {
              window.localStorage.removeItem(HOST_SESSION_KEY);
              setMessage(reply.error || "Could not restore the host session.");
              return;
            }
            setRoom(reply.snapshot);
            setSong(reply.song || null);
            setVisibleStanzas(1);
          }
        );
      } catch {
        window.localStorage.removeItem(HOST_SESSION_KEY);
        setMessage("The saved host session could not be read.");
      }
    });
    socket.on("disconnect", () => setConnected(false));
    socket.on("connect_error", () => {
      setConnected(false);
      setMessage(
        "Cannot reach the multiplayer backend. Restart it with the updated app code and try again."
      );
    });
    socket.on("room:update", (snapshot: RoomSnapshot) => {
      if (snapshot.round.status === "buzzed") {
        const buzzedPlayerId = snapshot.round.buzzedPlayerId;
        if (
          buzzedPlayerId &&
          lastBuzzedPlayerIdRef.current !== buzzedPlayerId
        ) {
          playBuzzerSound();
          lastBuzzedPlayerIdRef.current = buzzedPlayerId;
        }
      } else {
        lastBuzzedPlayerIdRef.current = null;
      }
      setRoom(snapshot);
    });
    socket.on("host:song", (loadedSong: SongData) => {
      setSong(loadedSong);
      setVisibleStanzas(1);
      setLoadingSong(false);
      setMessage("");
    });
    socket.on("host:song-error", ({ message: errorMessage }: { message: string }) => {
      setLoadingSong(false);
      setMessage(errorMessage);
    });
    socket.on("room:closed", ({ message: errorMessage }: { message: string }) => {
      setRoom(null);
      setSong(null);
      window.localStorage.removeItem(HOST_SESSION_KEY);
      setMessage(errorMessage);
    });

    return () => {
      cancelSpeech();
      socket.disconnect();
      socketRef.current = null;
    };
  }, []);

  const createRoom = () => {
    unlockBuzzerAudio();
    socketRef.current?.emit("room:create", (reply: SocketReply) => {
      if (!reply.ok || !reply.snapshot) {
        setMessage(reply.error || "Could not create a room.");
        return;
      }
      if (!reply.hostToken) {
        setMessage("The server did not create a secure host session.");
        return;
      }
      window.localStorage.setItem(
        HOST_SESSION_KEY,
        JSON.stringify({ code: reply.snapshot.code, hostToken: reply.hostToken })
      );
      setRoom(reply.snapshot);
      setMessage("");
    });
  };

  const leaveGame = () => {
    window.localStorage.removeItem(HOST_SESSION_KEY);
    const socket = socketRef.current;
    if (room && socket?.connected) {
      socket.emit("host:leave", onBack);
    } else {
      onBack();
    }
  };

  const startGame = () => {
    unlockBuzzerAudio();
    socketRef.current?.emit(
      "host:start-game",
      (reply: SocketReply) => {
        if (!reply.ok || !reply.snapshot) {
          setMessage(reply.error || "Could not start the game.");
          return;
        }
        setRoom(reply.snapshot);
        setMessage("");
      }
    );
  };

  const getSong = () => {
    cancelSpeech();
    setIsSpeaking(false);
    setSpeechError("");
    setSong(null);
    setVisibleStanzas(1);
    setLoadingSong(true);
    setMessage("");
    socketRef.current?.emit(
      "host:get-song",
      { fromLang, toLang },
      (reply: SocketReply) => {
        if (!reply.ok) {
          setLoadingSong(false);
          setMessage(reply.error || "Could not load a song.");
        }
      }
    );
  };

  const speakParagraph = (paragraph: string) => {
    if (
      typeof window.speechSynthesis === "undefined" ||
      typeof SpeechSynthesisUtterance === "undefined"
    ) {
      setSpeechError("Read aloud is not supported by this browser.");
      return;
    }

    cancelSpeech();
    setSpeechError("");
    const utterance = createLyricsUtterance(
      paragraph,
      room?.toLang || toLang
    );
    utterance.onstart = () => setIsSpeaking(true);
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = (event) => {
      setIsSpeaking(false);
      if (event.error !== "canceled" && event.error !== "interrupted") {
        setSpeechError("Could not read the lyrics aloud. Please try again.");
      }
    };
    window.speechSynthesis.speak(utterance);
  };

  const toggleReadAloud = () => {
    if (!song) return;

    if (isSpeaking) {
      cancelSpeech();
      setIsSpeaking(false);
      return;
    }

    const currentParagraph = translatedStanzas?.[visibleStanzas - 1];
    if (currentParagraph) speakParagraph(currentParagraph);
  };

  const showMoreStanzas = () => {
    const nextParagraph = translatedStanzas?.[visibleStanzas];
    if (!nextParagraph) return;

    setVisibleStanzas((previous) => previous + 1);
    speakParagraph(nextParagraph);
  };

  const copyInviteLink = async () => {
    if (!room || typeof window === "undefined") return;
    if (["localhost", "127.0.0.1", "::1"].includes(window.location.hostname)) {
      setMessage(
        "Open this site on the host computer using its Wi-Fi IP address before copying a phone invite link."
      );
      return;
    }

    const inviteLink = `${window.location.origin}/?room=${room.code}`;
    try {
      await navigator.clipboard.writeText(inviteLink);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setMessage(`Invite link: ${inviteLink}`);
    }
  };

  const translatedStanzas = song?.translated
    .split("\n")
    .filter((line) => line.trim())
    .reduce<string[]>((stanzas, line, index) => {
      const stanzaIndex = Math.floor(index / 4);
      stanzas[stanzaIndex] = stanzas[stanzaIndex]
        ? `${stanzas[stanzaIndex]}\n${line}`
        : line;
      return stanzas;
    }, []);

  return (
    <main className="min-h-screen bg-[#0f0f0f] px-4 py-10 text-white">
      <div className="fixed right-4 top-4 z-40">
        <DeveloperNotes />
      </div>
      <div className="mx-auto max-w-3xl">
        <button
          onClick={leaveGame}
          className="mb-6 text-sm text-gray-400 hover:text-white"
        >
          ← Game modes
        </button>
        <header className="mb-8 text-center">
          <h1 className="mb-2 text-4xl font-bold">Strofi 🎵</h1>
          <p className="text-gray-400">
            Host a room, share its code, and let players buzz in from their
            phones.
          </p>
        </header>

        <section className="mb-6 rounded-2xl border border-gray-800 bg-[#1a1a1a] p-6">
          <div className="mb-5 flex items-center justify-between gap-4">
            <h2 className="text-xl font-semibold">
              {room ? `Room ${room.code}` : "Create a room"}
            </h2>
            <span className={connected ? "text-sm text-green-400" : "text-sm text-yellow-400"}>
              {connected ? "Connected" : "Connecting to game server…"}
            </span>
          </div>

          {!room ? (
            <button
              onClick={createRoom}
              disabled={!connected}
              className="mt-5 w-full rounded-lg bg-[#D75910] py-3 font-semibold hover:bg-[#D66C25] disabled:cursor-not-allowed disabled:opacity-50"
            >
              Create room
            </button>
          ) : (
            <>
              <div className="rounded-xl border border-gray-700 bg-[#101010] p-5 text-center">
                <p className="text-sm text-gray-400">Room code</p>
                <p className="my-2 text-5xl font-black tracking-[0.3em]">
                  {room.code}
                </p>
                <button
                  onClick={copyInviteLink}
                  className="mt-2 text-sm font-medium text-[#FF9858] underline"
                >
                  {copied ? "Invite link copied" : "Copy phone invite link"}
                </button>
              </div>
              <div className="mt-5 flex items-center justify-between">
                <h3 className="font-semibold">Players ({room.players.length})</h3>
                <span className="text-sm text-gray-400">
                  {room.players.filter((player) => player.online).length} online
                </span>
              </div>
              {room.players.length ? (
                <ul className="mt-3 space-y-2">
                  {room.players.map((player) => (
                    <li
                      key={player.id}
                      className="flex justify-between rounded-lg bg-[#101010] px-4 py-3"
                    >
                      <span>
                        {player.name}
                        {!player.online && (
                          <span className="ml-2 text-xs text-gray-500">offline</span>
                        )}
                      </span>
                      <span className="text-gray-400">{player.score} pts</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-sm text-gray-400">
                  Waiting for players to join on their phones…
                </p>
              )}
              {room.status === "lobby" && (
                <button
                  onClick={startGame}
                  disabled={!room.players.some((player) => player.online)}
                  className="mt-5 w-full rounded-lg bg-[#D75910] py-3 font-semibold hover:bg-[#D66C25] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Start game
                </button>
              )}
            </>
          )}
          {message && (
            <p className="mt-4 rounded-lg border border-red-800 bg-red-950/40 p-3 text-sm text-red-300">
              {message}
            </p>
          )}
        </section>

        {room?.status === "playing" && (
          <>
            <section className="mb-6 rounded-2xl border border-gray-800 bg-[#1a1a1a] p-6">
              <div className="mb-5 grid gap-4 sm:grid-cols-2">
                <label className="text-sm text-gray-400">
                  Lyrics language
                  <select
                    value={fromLang}
                    onChange={(event) => setFromLang(event.target.value)}
                    className="mt-2 w-full rounded-lg border border-gray-700 bg-[#0f0f0f] p-3 text-white"
                  >
                    {languages.map((language) => (
                      <option key={language.code} value={language.code}>
                        {language.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-sm text-gray-400">
                  Translation language
                  <select
                    value={toLang}
                    onChange={(event) => setToLang(event.target.value)}
                    className="mt-2 w-full rounded-lg border border-gray-700 bg-[#0f0f0f] p-3 text-white"
                  >
                    {languages.map((language) => (
                      <option
                        key={language.code}
                        value={language.code}
                        disabled={language.code === fromLang}
                      >
                        {language.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <p className="mb-4 text-xs text-gray-500">
                These languages will be used when you get the next song.
              </p>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-semibold">Current song</h2>
                  <p className="mt-1 text-sm text-gray-400">
                    {room.round.status === "ready" &&
                      "Players can buzz in now."}
                    {room.round.status === "buzzed" &&
                      `${room.round.buzzedPlayerName} is guessing…`}
                    {room.round.status === "solved" &&
                      `${room.round.solvedByName} got it!`}
                    {room.round.status === "idle" &&
                      "Load a song when everyone is ready."}
                    {room.round.status === "loading" && "Finding a song…"}
                    {room.round.status === "error" &&
                      "Song loading failed. You can try again."}
                  </p>
                </div>
                <button
                  onClick={getSong}
                  disabled={
                    loadingSong ||
                    !["idle", "solved", "error"].includes(room.round.status)
                  }
                  className="rounded-lg bg-[#D75910] px-5 py-3 font-semibold hover:bg-[#D66C25] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {loadingSong
                    ? "Loading…"
                    : room.round.status === "solved"
                      ? "Next song"
                      : "Get song"}
                </button>
                <button
                  onClick={toggleReadAloud}
                  disabled={!song}
                  title={isSpeaking ? "Stop reading lyrics aloud" : "Read lyrics aloud"}
                  aria-label={isSpeaking ? "Stop reading lyrics aloud" : "Read lyrics aloud"}
                  className="rounded-lg border border-gray-700 px-4 py-3 text-xl transition-colors hover:border-[#D75910] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {isSpeaking ? "🔊" : "🔈"}
                </button>
              </div>
              {song ? (
                <>
                  <div className="space-y-4 whitespace-pre-wrap leading-relaxed text-gray-200">
                    {translatedStanzas
                      ?.slice(0, visibleStanzas)
                      .map((stanza, index) => (
                        <p key={index}>{stanza}</p>
                      ))}
                  </div>
                  {translatedStanzas &&
                    visibleStanzas < translatedStanzas.length && (
                      <button
                        onClick={showMoreStanzas}
                        className="mt-4 text-sm font-medium text-[#FF9858] transition-colors hover:text-white"
                      >
                        Show more ↓
                      </button>
                    )}
                  {translatedStanzas &&
                    visibleStanzas >= translatedStanzas.length && (
                      <p className="mt-4 text-sm italic text-gray-500">
                        Full song revealed
                      </p>
                    )}
                  {room.round.status === "solved" && (
                    <p className="mt-5 border-t border-gray-700 pt-4 font-semibold text-green-400">
                      Answer: {song.artist} — {song.track}
                    </p>
                  )}
                </>
              ) : (
                <p className="text-gray-500">
                  Translated lyrics will appear here for the host.
                </p>
              )}
              {speechError && (
                <p className="mt-3 text-sm text-red-300" role="status">
                  {speechError}
                </p>
              )}
            </section>

            <section className="rounded-2xl border border-gray-800 bg-[#1a1a1a] p-6">
              <h2 className="mb-3 text-lg font-semibold">Scoreboard</h2>
              <ol className="space-y-2">
                {[...room.players]
                  .sort((first, second) => second.score - first.score)
                  .map((player, index) => (
                    <li
                      key={player.id}
                      className="flex justify-between border-b border-gray-800 py-2 last:border-0"
                    >
                      <span>
                        {index + 1}. {player.name}
                      </span>
                      <span>{player.score}</span>
                    </li>
                  ))}
              </ol>
            </section>
          </>
        )}
      </div>
    </main>
  );
}
