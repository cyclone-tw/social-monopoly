// 用 Web Audio 即時合成音效，不需要音檔。第一次點擊後才能發聲（瀏覽器規定）。
const KEY = 'social-monopoly.sound';
let context: AudioContext | null = null;
let enabled = (() => { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } })();

export const soundEnabled = () => enabled;
export function setSoundEnabled(value: boolean) {
  enabled = value;
  try { localStorage.setItem(KEY, value ? 'on' : 'off'); } catch { /* 只影響這一頁 */ }
  if (value) unlockSound();
}

export function unlockSound() {
  if (!enabled) return;
  try {
    context ??= new AudioContext();
    if (context.state === 'suspended') void context.resume();
  } catch { context = null; }
}

function audio() {
  if (!enabled) return null;
  unlockSound();
  return context && context.state === 'running' ? context : null;
}

function tone(ctx: AudioContext, { freq, start, length, type = 'sine', gain = 0.18, slide }: {
  freq: number; start: number; length: number; type?: OscillatorType; gain?: number; slide?: number;
}) {
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  const t = ctx.currentTime + start;
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slide) osc.frequency.exponentialRampToValueAtTime(slide, t + length);
  amp.gain.setValueAtTime(0.0001, t);
  amp.gain.exponentialRampToValueAtTime(gain, t + 0.015);
  amp.gain.exponentialRampToValueAtTime(0.0001, t + length);
  osc.connect(amp).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + length + 0.02);
}

function noise(ctx: AudioContext, start: number, length: number, gain = 0.12) {
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * length), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const source = ctx.createBufferSource();
  const filter = ctx.createBiquadFilter();
  const amp = ctx.createGain();
  filter.type = 'bandpass';
  filter.frequency.value = 2400;
  amp.gain.value = gain;
  source.buffer = buffer;
  source.connect(filter).connect(amp).connect(ctx.destination);
  source.start(ctx.currentTime + start);
}

export const sfx = {
  /** 答對：上行琶音加閃亮尾音 */
  correct() {
    const ctx = audio(); if (!ctx) return;
    [523, 659, 784, 1047].forEach((freq, i) => tone(ctx, { freq, start: i * 0.09, length: 0.32, type: 'triangle', gain: 0.2 }));
    [1568, 2093, 2637].forEach((freq, i) => tone(ctx, { freq, start: 0.4 + i * 0.06, length: 0.25, gain: 0.07 }));
  },
  /** 得到新印章：小號角 */
  stamp() {
    const ctx = audio(); if (!ctx) return;
    [[392, 0], [523, 0.12], [659, 0.24], [784, 0.36]].forEach(([freq, start]) =>
      tone(ctx, { freq, start: start + 0.55, length: 0.22, type: 'square', gain: 0.06 }));
    tone(ctx, { freq: 1047, start: 1.0, length: 0.6, type: 'triangle', gain: 0.14 });
  },
  /** 答錯：溫和的下滑「噗噗」，不刺耳 */
  wrong() {
    const ctx = audio(); if (!ctx) return;
    tone(ctx, { freq: 330, slide: 220, start: 0, length: 0.22, type: 'sawtooth', gain: 0.07 });
    tone(ctx, { freq: 262, slide: 165, start: 0.2, length: 0.34, type: 'sawtooth', gain: 0.07 });
  },
  /** 公布答案：思考中的兩聲 */
  reveal() {
    const ctx = audio(); if (!ctx) return;
    tone(ctx, { freq: 440, start: 0, length: 0.2, type: 'triangle', gain: 0.12 });
    tone(ctx, { freq: 587, start: 0.18, length: 0.35, type: 'triangle', gain: 0.12 });
  },
  /** 自評完成：輕快的叮咚 */
  practice() {
    const ctx = audio(); if (!ctx) return;
    tone(ctx, { freq: 784, start: 0, length: 0.25, type: 'triangle', gain: 0.16 });
    tone(ctx, { freq: 1047, start: 0.14, length: 0.4, type: 'triangle', gain: 0.16 });
  },
  /** 擲骰：碰撞聲 */
  dice() {
    const ctx = audio(); if (!ctx) return;
    [0, 0.12, 0.27, 0.45, 0.62, 0.78].forEach((start, i) => noise(ctx, start, 0.06, 0.16 - i * 0.02));
  },
  /** 棋子跳一格 */
  step() {
    const ctx = audio(); if (!ctx) return;
    tone(ctx, { freq: 620, slide: 920, start: 0, length: 0.09, type: 'sine', gain: 0.08 });
  },
  /** 抽到題卡 */
  card() {
    const ctx = audio(); if (!ctx) return;
    tone(ctx, { freq: 880, slide: 1320, start: 0, length: 0.16, type: 'triangle', gain: 0.1 });
  },
};
