"use client";

import { useEffect, useState } from "react";

const notes = [
  "This game uses real song lyrics from popular playlists across different languages.",
  "The name Strofi comes from the word 'strophe', which is used in many languages to mean 'stanza' or 'verse'.",
  "The translation is powered by Google Cloud Translation API, so the lyrics may sound funny sometimes.",
  "Playlists and lyrics are fetched using the Spotify API, Lyrics.ovh, and LRCLIB. All these services have rate limits, which might slow down the site a bit. If you see any issues, feel free to submit your feedback.",
  "Don't see your language? Let me know or share some song suggestions through the feedback form.",
  "This is a passion project I built in my free time to combine my love for music, languages, and coding. I hope you enjoy playing it as much as I enjoyed building it!",
  "If you liked this game, please support me by sharing it with your friends and following me using the links below!",
];

const links = [
  { label: "LinkedIn", url: "https://linkedin.com/in/krithikagovind" },
  { label: "GitHub", url: "https://github.com/kgovind12" },
  { label: "Personal Website", url: "https://krithikagovind.me" },
];

export default function DeveloperNotes() {
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    if (!isOpen) return;

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsOpen(false);
    };

    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [isOpen]);

  return (
    <>
      <button
        onClick={() => setIsOpen(true)}
        aria-haspopup="dialog"
        className="text-sm font-medium text-gray-400 transition-colors hover:text-white"
      >
        Developer Notes
      </button>
      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setIsOpen(false)}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="developer-notes-title"
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-gray-800 bg-[#1a1a1a] p-6 sm:p-8"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-6 flex items-center justify-between gap-4">
              <h2 id="developer-notes-title" className="text-2xl font-bold sm:text-3xl">
                Developer Notes
              </h2>
              <button
                onClick={() => setIsOpen(false)}
                aria-label="Close Developer Notes"
                className="text-2xl text-gray-400 transition-colors hover:text-white"
              >
                ×
              </button>
            </div>
            <p className="mb-4 text-gray-300">
              Hi! My name is Krithika and I love creating games. A few notes
              about Strofi:
            </p>
            <ul className="mb-6 ml-5 list-outside list-disc space-y-2 text-gray-300">
              {notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
            <div className="border-t border-gray-700 pt-4">
              <p className="mb-3 text-sm text-gray-400">Connect with me:</p>
              <div className="flex flex-wrap gap-4">
                {links.map((link) => (
                  <a
                    key={link.label}
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm font-medium text-[#D75910] underline transition-colors hover:text-[#FF9858]"
                  >
                    {link.label}
                  </a>
                ))}
              </div>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
