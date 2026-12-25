const speechLocales: Record<string, string> = {
  en: "en-US",
  hi: "hi-IN",
  es: "es-ES",
  fr: "fr-FR",
  ta: "ta-IN",
  ko: "ko-KR",
};

export const cancelSpeech = () => {
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
};

export const createLyricsUtterance = (
  text: string,
  language: string
): SpeechSynthesisUtterance => {
  const locale = speechLocales[language] || language;
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = locale;
  const voices = window.speechSynthesis.getVoices();

  const voice =
    voices.find(
      (candidate) => candidate.lang.toLowerCase() === locale.toLowerCase()
    ) ||
    voices.find(
      (candidate) =>
        candidate.lang.toLowerCase().split("-")[0] === language.toLowerCase()
    );

  if (voice) utterance.voice = voice;
  return utterance;
};
