let audioContext: AudioContext | null = null;

const getAudioContext = () => {
  if (typeof window === "undefined" || typeof window.AudioContext === "undefined") {
    return null;
  }

  audioContext ??= new window.AudioContext();
  return audioContext;
};

export const unlockBuzzerAudio = () => {
  const context = getAudioContext();
  if (context?.state === "suspended") {
    void context
      .resume()
      .catch((error: unknown) =>
        console.warn("Could not enable buzzer audio:", error)
      );
  }
};

export const playBuzzerSound = () => {
  const context = getAudioContext();
  if (!context) return;

  const playTone = () => {
    const startTime = context.currentTime;
    const oscillator = context.createOscillator();
    const volume = context.createGain();

    oscillator.type = "square";
    oscillator.frequency.setValueAtTime(240, startTime);
    oscillator.frequency.exponentialRampToValueAtTime(95, startTime + 0.24);
    volume.gain.setValueAtTime(0.0001, startTime);
    volume.gain.exponentialRampToValueAtTime(0.22, startTime + 0.015);
    volume.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.3);
    oscillator.connect(volume);
    volume.connect(context.destination);
    oscillator.onended = () => {
      oscillator.disconnect();
      volume.disconnect();
    };
    oscillator.start(startTime);
    oscillator.stop(startTime + 0.31);
  };

  if (context.state === "suspended") {
    void context
      .resume()
      .then(playTone)
      .catch((error: unknown) =>
        console.warn("Could not play buzzer audio:", error)
      );
    return;
  }

  playTone();
};
