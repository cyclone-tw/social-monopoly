let AC: AudioContext | null = null;

function beep(freq: number, dur = 0.09, type: OscillatorType = 'sine', vol = 0.15) {
  try {
    AC = AC || new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    const o = AC.createOscillator();
    const g = AC.createGain();
    o.type = type;
    o.frequency.value = freq;
    o.connect(g);
    g.connect(AC.destination);
    g.gain.setValueAtTime(vol, AC.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, AC.currentTime + dur);
    o.start();
    o.stop(AC.currentTime + dur);
  } catch {
    /* 瀏覽器不支援 Web Audio */
  }
}

export const SFX = {
  roll: () => [420, 500, 600].forEach((f, i) => setTimeout(() => beep(f, 0.05, 'square', 0.08), i * 70)),
  step: () => beep(680, 0.045, 'triangle', 0.07),
  card: () => {
    beep(520, 0.08);
    setTimeout(() => beep(780, 0.12), 80);
  },
  good: () => [523, 659, 784].forEach((f, i) => setTimeout(() => beep(f, 0.13, 'sine', 0.14), i * 95)),
  ok: () => [523, 659].forEach((f, i) => setTimeout(() => beep(f, 0.11, 'sine', 0.12), i * 95)),
  soft: () => beep(392, 0.14, 'sine', 0.1),
  win: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => beep(f, 0.2, 'sine', 0.16), i * 140)),
};

export function playSfx(name: keyof typeof SFX, soundOn: boolean) {
  if (soundOn) SFX[name]();
}
