"use client";

import { useEffect, useState } from "react";
import MultiplayerHost from "./MultiplayerHost";
import MultiplayerPlayer from "./MultiplayerPlayer";
import { getApiBaseUrl } from "./api";
import { cancelSpeech, createLyricsUtterance } from "./speech";

interface SongData {
  artist: string;
  track: string;
  translated: string;
}

// Developer Notes content
const DEVELOPER_NOTES = {
  name: "Krithika",
  intro: "Hi! My name is Krithika and I love creating games. A few notes about Strofi:",
  notes: [
    "This game uses real song lyrics from popular playlists across different languages.",
    "The name Strofi comes from the word 'strophe', which is used in many languages to mean 'stanza' or 'verse'.",
    "The translation is powered by Google Cloud Translation API, so the lyrics may sound funny sometimes.",
    "Playlists and lyrics are fetched using the Spotify API, Lyrics.ovh, and LRCLIB. All these services have rate limits, which might slow down the site a bit. If you see any issues, feel free to submit your feedback.",
    "Don't see your language? Let me know or share some song suggestions through the feedback form.",
    "This is a passion project I built in my free time to combine my love for music, languages, and coding. I hope you enjoy playing it as much as I enjoyed building it!",
    "If you liked this game, please support me by sharing it with your friends and following me using the links below!"
  ],
  links: [
    { label: "LinkedIn", url: "https://linkedin.com/in/krithikagovind" },
    { label: "GitHub", url: "https://github.com/kgovind12" },
    { label: "Personal Website", url: "https://krithikagovind.me" }
  ]
};

export default function Home() {
  const [screen, setScreen] = useState<"home" | "host" | "player" | "solo">(
    "home"
  );
  const [joinCode, setJoinCode] = useState("");
  const [fromLang, setFromLang] = useState("hi");
  const [toLang, setToLang] = useState("en");
  const [guess, setGuess] = useState("");
  const [songData, setSongData] = useState<SongData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [visibleStanzas, setVisibleStanzas] = useState(1);
  const [showDevNotes, setShowDevNotes] = useState(false);
  const [showFeedback, setShowFeedback] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState("");
  const [feedbackSubmitted, setFeedbackSubmitted] = useState(false);
  const [feedbackLoading, setFeedbackLoading] = useState(false);
  const [isShaking, setIsShaking] = useState(false);
  const [guessResult, setGuessResult] = useState<"correct" | "wrong" | null>(null);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [songTargetLang, setSongTargetLang] = useState("en");
  const [speechError, setSpeechError] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const roomCode = params.get("room");
    if (roomCode) {
      setJoinCode(roomCode.toUpperCase());
      setScreen("player");
    }
  }, []);

  const languages = [
    { code: "en", name: "English" },
    { code: "hi", name: "Hindi" },
    { code: "es", name: "Spanish" },
    { code: "fr", name: "French" },
    { code: "ta", name: "Tamil" },
    { code: "ko", name: "Korean" },
  ];

  const handleSwap = () => {
    setFromLang(toLang);
    setToLang(fromLang);
  };

  const handleFeedbackSubmit = async () => {
    if (!feedbackMessage.trim()) return;
    
    setFeedbackLoading(true);
    const apiUrl = getApiBaseUrl();
    
    try {
      const response = await fetch(`${apiUrl}/api/feedback`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ message: feedbackMessage }),
      });
      
      if (!response.ok) {
        throw new Error('Failed to send feedback');
      }
      
      setFeedbackSubmitted(true);
      setFeedbackMessage("");
      setTimeout(() => {
        setShowFeedback(false);
        setFeedbackSubmitted(false);
      }, 3000);
    } catch {
      alert('Failed to send feedback. Please try again.');
    } finally {
      setFeedbackLoading(false);
    }
  };

  const getSong = async () => {
    if (fromLang === toLang) {
      setError("Please select different languages for translation.");
      return;
    }
    
    setLoading(true);
    setError("");
    setSongData(null);
    setGuess("");
    setSpeechError("");
    cancelSpeech();
    setIsSpeaking(false);
    setVisibleStanzas(1); // Reset to show only first stanza

    const apiUrl = getApiBaseUrl();

    try {
      const response = await fetch(
        `${apiUrl}/api/song?lang=${fromLang}&target=${toLang}`
      );

      if (!response.ok) {
        throw new Error("Oops, something went wrong. Submit feedback");
      }

      const data = await response.json();
      setSongData(data);
      setSongTargetLang(toLang);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  };

  // Split lyrics into sections of 4 lines each
  const getStanzas = (lyrics: string) => {
    const lines = lyrics.split('\n').filter(line => line.trim());
    const sections: string[] = [];
    
    for (let i = 0; i < lines.length; i += 4) {
      const section = lines.slice(i, i + 4).join('\n');
      sections.push(section);
    }
    
    return sections;
  };

  const handleSubmitGuess = () => {
    if (!songData) return;

    const correctAnswer = `${songData.artist} - ${songData.track}`.toLowerCase();
    const userGuess = guess.toLowerCase().trim();

    if (
      userGuess === correctAnswer ||
      userGuess === songData.track.toLowerCase()
    ) {
      // Correct answer
      setGuessResult("correct");
      
      // Reset everything after a short delay
      setTimeout(() => {
        setSongData(null);
        setGuess("");
        setVisibleStanzas(1);
        setError("");
        setGuessResult(null);
      }, 2000);
    } else {
      // Wrong answer
      setGuessResult("wrong");
      setGuess(""); // Clear the input
      setIsShaking(true);
      
      // Remove shake animation after it completes
      setTimeout(() => {
        setIsShaking(false);
      }, 500);
      
      // Clear the wrong message after a delay
      setTimeout(() => {
        setGuessResult(null);
      }, 2000);
    }
  };

  const handleSpeakLyrics = (paragraph?: string) => {
    if (!songData) return;

    if (isSpeaking && !paragraph) {
      cancelSpeech();
      setIsSpeaking(false);
      return;
    }

    if (
      typeof window.speechSynthesis === "undefined" ||
      typeof SpeechSynthesisUtterance === "undefined"
    ) {
      setSpeechError("Read aloud is not supported by this browser.");
      return;
    }

    const currentParagraph =
      paragraph ||
      getStanzas(songData.translated)[visibleStanzas - 1];
    if (!currentParagraph) return;

    cancelSpeech();
    setSpeechError("");
    const utterance = createLyricsUtterance(currentParagraph, songTargetLang);
    utterance.onstart = () => setIsSpeaking(true);
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = (event) => {
      setIsSpeaking(false);
      if (event.error !== "canceled" && event.error !== "interrupted") {
        setSpeechError("Could not read the lyrics aloud. Please try again.");
      }
    };

    // Speak
    window.speechSynthesis.speak(utterance);
  };

  const showMoreStanzas = () => {
    if (!songData) return;
    const nextParagraph = getStanzas(songData.translated)[visibleStanzas];
    if (!nextParagraph) return;

    setVisibleStanzas((previous) => previous + 1);
    handleSpeakLyrics(nextParagraph);
  };

  const returnToModes = () => {
    setScreen("home");
    setJoinCode("");
    window.history.replaceState(null, "", window.location.pathname);
  };

  if (screen === "host") {
    return <MultiplayerHost onBack={returnToModes} />;
  }

  if (screen === "player") {
    return (
      <MultiplayerPlayer
        initialRoomCode={joinCode}
        onBack={returnToModes}
      />
    );
  }

  if (screen === "home") {
    return (
      <main className="flex min-h-screen items-center bg-[#0f0f0f] px-4 py-10 text-white">
        <div className="mx-auto w-full max-w-2xl text-center">
          <h1 className="mb-3 text-4xl font-bold md:text-5xl">
            Welcome to Strofi 🎵
          </h1>
          <p className="mb-8 text-lg text-gray-400">
            Guess the original song from its translated lyrics. Play solo or
            compete with friends in a room.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <button
              onClick={() => setScreen("host")}
              className="rounded-2xl border border-[#D75910] bg-[#D75910] p-6 text-left transition-colors hover:bg-[#D66C25]"
            >
              <span className="block text-xl font-bold">Host a game</span>
              <span className="mt-2 block text-sm text-white/80">
                Create a room and show lyrics on this screen.
              </span>
            </button>
            <button
              onClick={() => setScreen("player")}
              className="rounded-2xl border border-gray-700 bg-[#1a1a1a] p-6 text-left transition-colors hover:border-gray-500"
            >
              <span className="block text-xl font-bold">Join a game</span>
              <span className="mt-2 block text-sm text-gray-400">
                Enter a room code and use your phone as a buzzer.
              </span>
            </button>
          </div>
          <button
            onClick={() => setScreen("solo")}
            className="mt-6 text-sm font-medium text-[#FF9858] underline"
          >
            Play solo instead
          </button>
        </div>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-[#0f0f0f] text-white px-4 py-10">
      {/* Top Right Buttons */}
      <div className="fixed top-4 right-4 flex gap-4 z-10">
        <button
          onClick={returnToModes}
          className="text-gray-400 hover:text-white text-sm font-medium transition-colors cursor-pointer"
        >
          Game modes
        </button>
        <button
          onClick={() => setShowFeedback(true)}
          className="text-gray-400 hover:text-white text-sm font-medium transition-colors cursor-pointer"
        >
          Feedback
        </button>
        <button
          onClick={() => setShowDevNotes(true)}
          className="text-gray-400 hover:text-white text-sm font-medium transition-colors cursor-pointer"
        >
          Developer Notes
        </button>
      </div>

      <div className="max-w-3xl mx-auto">

        {/* Header */}
        <div className="text-center mb-8">
          <h1 className="text-4xl md:text-5xl font-bold mb-3">
           Welcome to Strofi 🎵
          </h1>
          <p className="text-gray-400 text-lg">
            Guess the original song based on its translated lyrics. Pick
            languages and test your music knowledge across cultures.
          </p>
        </div>

        {/* Controls Card */}
        <div className="bg-[#1a1a1a] rounded-2xl shadow-lg p-6 border border-gray-800 mb-8">
          <div className="flex flex-col md:flex-row items-end gap-4">
            {/* From */}
            <div className="w-full md:w-1/2">
              <label className="block mb-2 text-sm text-gray-400">From:</label>
              <select
                value={fromLang}
                onChange={(e) => setFromLang(e.target.value)}
                className="w-full p-3 rounded-lg bg-[#0f0f0f] border border-gray-700 focus:outline-none focus:ring-2 focus:ring-[#D75910]"
              >
                {languages.map((lang) => (
                  <option key={lang.code} value={lang.code} disabled={lang.code === toLang}>
                    {lang.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Swap Button */}
            <div className="flex items-end justify-center">
              <button
                onClick={handleSwap}
                className="bg-[#D75910] hover:bg-[#D66C25] transition-colors text-white font-semibold px-4 py-3 rounded-lg mt-6 md:mt-0 cursor-pointer"
              >
                ⇄
              </button>
            </div>

            {/* To */}
            <div className="w-full md:w-1/2">
              <label className="block mb-2 text-sm text-gray-400">To:</label>
              <select
                value={toLang}
                onChange={(e) => setToLang(e.target.value)}
                className="w-full p-3 rounded-lg bg-[#0f0f0f] border border-gray-700 focus:outline-none focus:ring-2 focus:ring-[#D75910]"
              >
                {languages.map((lang) => (
                  <option key={lang.code} value={lang.code} disabled={lang.code === fromLang}>
                    {lang.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Get Song Button */}
          <button 
            onClick={getSong}
            disabled={loading}
            className="w-full mt-6 bg-[#D75910] hover:bg-[#D66C25] transition-colors text-white font-semibold py-3 rounded-lg cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? "Loading..." : "Get Song"}
          </button>
        </div>

        {/* Error Message */}
        {error && (
          <div className="bg-red-900/20 border border-red-500 rounded-2xl p-4 mb-8 text-red-300">
            Oops, something went wrong.{" "}
            <button
              onClick={() => setShowFeedback(true)}
              className="text-[#D75910] hover:text-[#FF9858] underline cursor-pointer font-medium"
            >
              Submit feedback?
            </button>
          </div>
        )}

        {/* Lyrics Display */}
        <div className="bg-[#1a1a1a] rounded-2xl p-6 border border-gray-800 mb-8 min-h-[200px] relative">
          {songData && (
            <button
              onClick={() => handleSpeakLyrics()}
              className="absolute top-4 right-4 text-gray-400 hover:text-[#D75910] transition-colors cursor-pointer text-xl"
              title={isSpeaking ? "Stop speaking" : "Read lyrics aloud"}
            >
              {isSpeaking ? "🔊" : "🔈"}
            </button>
          )}
          {songData ? (
            <>
              <div className="whitespace-pre-wrap text-gray-200 leading-relaxed">
                {getStanzas(songData.translated)
                  .slice(0, visibleStanzas)
                  .map((stanza, index) => (
                    <div key={index} className="mb-4 last:mb-0">
                      {stanza}
                    </div>
                  ))}
              </div>
              
              {visibleStanzas < getStanzas(songData.translated).length && (
                <button
                  onClick={showMoreStanzas}
                  className="mt-4 flex items-center gap-1 text-sm font-medium text-[#D75910] transition-colors hover:text-[#FF9858]"
                >
                  Show more ↓
                </button>
              )}
              
              {visibleStanzas >= getStanzas(songData.translated).length && (
                <p className="mt-4 text-gray-500 text-sm italic">
                  Full song revealed
                </p>
              )}
            </>
          ) : (
            <p className="text-gray-400">
              Translated lyrics will appear here...
            </p>
          )}
          {speechError && (
            <p className="mt-3 text-sm text-red-300" role="status">
              {speechError}
            </p>
          )}
        </div>

        {/* Guess Form */}
        <div className="bg-[#1a1a1a] rounded-2xl p-6 border border-gray-800">
          <label className="block mb-2 text-sm text-gray-400">
            Guess the song:
          </label>
          <div className="flex gap-3">
            <input
              type="text"
              value={guess}
              onChange={(e) => setGuess(e.target.value)}
              onKeyPress={(e) => e.key === "Enter" && handleSubmitGuess()}
              placeholder="Enter song name..."
              disabled={!songData}
              className={`flex-1 p-3 rounded-lg bg-[#0f0f0f] border border-gray-700 focus:outline-none focus:ring-2 focus:ring-[#D75910] disabled:opacity-50 transition-all ${
                isShaking ? "animate-shake" : ""
              }`}
            />
            <button 
              onClick={handleSubmitGuess}
              disabled={!songData || !guess.trim()}
              className="bg-[#D75910] hover:bg-[#D66C25] transition-colors text-white font-semibold px-5 rounded-lg cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Submit
            </button>
          </div>
          
          {/* Result Message */}
          {guessResult && (
            <div
              className={`mt-4 text-center font-semibold text-lg ${
                guessResult === "correct"
                  ? "text-green-400"
                  : "text-red-400"
              }`}
            >
              {guessResult === "correct" ? (
                <>🎉 Correct! Well done!</>
              ) : (
                <>❌ Wrong! Try again!</>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Developer Notes Modal */}
      {showDevNotes && (
        <div 
          className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-50 p-4"
          onClick={() => setShowDevNotes(false)}
        >
          <div 
            className="bg-[#1a1a1a] rounded-2xl p-8 border border-gray-800 max-w-2xl w-full"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-3xl font-bold">Developer Notes</h2>
              <button
                onClick={() => setShowDevNotes(false)}
                className="text-gray-400 hover:text-white text-2xl cursor-pointer"
              >
                ×
              </button>
            </div>
            
            <p className="text-gray-300 mb-4">
              {DEVELOPER_NOTES.intro}
            </p>
            
            <ul className="list-disc list-outside ml-5 space-y-2 text-gray-300 mb-6">
              {DEVELOPER_NOTES.notes.map((note, index) => (
                <li key={index}>{note}</li>
              ))}
            </ul>

            <div className="border-t border-gray-700 pt-4">
              <p className="text-gray-400 text-sm mb-3">Connect with me:</p>
              <div className="flex flex-wrap gap-4">
                {DEVELOPER_NOTES.links.map((link, index) => (
                  <a
                    key={index}
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#D75910] hover:text-[#FF9858] text-sm font-medium transition-colors cursor-pointer underline"
                  >
                    {link.label}
                  </a>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Feedback Modal */}
      {showFeedback && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
          <div className="bg-[#1a1a1a] rounded-2xl shadow-xl p-8 max-w-lg w-full border border-gray-800 relative">
            <button
              onClick={() => {
                setShowFeedback(false);
                setFeedbackSubmitted(false);
                setFeedbackMessage("");
              }}
              className="absolute top-4 right-4 text-gray-400 hover:text-white text-2xl cursor-pointer"
            >
              ×
            </button>
            
            <h2 className="text-2xl font-bold mb-4">
              How can I make this better?
            </h2>
            
            {feedbackSubmitted ? (
              <div className="text-center py-8">
                <p className="text-green-400 text-lg mb-2">✓ Thank you for helping me improve the game!</p>
                <p className="text-gray-400 text-sm">Your feedback means a lot to me.</p>
              </div>
            ) : (
              <>
                <p className="text-gray-300 mb-4">
                  I&apos;d love to hear your thoughts, suggestions, or bug reports. Your feedback helps me make Strofi better for everyone!
                </p>
                
                <textarea
                  value={feedbackMessage}
                  onChange={(e) => setFeedbackMessage(e.target.value)}
                  placeholder="Share your feedback here..."
                  className="w-full p-3 rounded-lg bg-[#0f0f0f] border border-gray-700 focus:outline-none focus:ring-2 focus:ring-[#D75910] text-white resize-none mb-4"
                  rows={6}
                  disabled={feedbackLoading}
                />
                
                <button
                  onClick={handleFeedbackSubmit}
                  disabled={!feedbackMessage.trim() || feedbackLoading}
                  className="w-full bg-[#D75910] hover:bg-[#D66C25] transition-colors text-white font-semibold py-3 rounded-lg cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {feedbackLoading ? "Sending..." : "Submit Feedback"}
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
