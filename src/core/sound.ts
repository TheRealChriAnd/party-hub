// All sound effects are synthesized with the Web Audio API — no audio files to download.
export type SoundName = 'join' | 'select' | 'start' | 'correct' | 'skip' | 'tick' | 'end' | 'win' | 'dice' | 'build' | 'coins' | 'turn' | 'trade' | 'threat' | 'fanfare' | 'laugh' | 'star' | 'card' | 'whoosh' | 'crash' | 'gunshot' | 'boing' | 'splat' | 'wipeout' | 'rattle' | 'rocket' | 'quack' | 'pop' | 'zoom' | 'react'
  | 'explode' | 'crunch' | 'scream' | 'saw' | 'honk' | 'flush' | 'beep' | 'cannon' | 'sizzle';

let ctx: AudioContext | null = null;

/** The shared audio context (created on first use), or null where Web Audio is missing. */
export function audio(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
  }
  return ctx;
}

export function unlockAudio(): void {
  const c = audio();
  if (c && c.state === 'suspended') void c.resume();
}

export function isAudioBlocked(): boolean {
  const c = audio();
  return !!c && c.state !== 'running';
}

function tone(
  c: AudioContext,
  freq: number,
  start: number,
  duration: number,
  { type = 'sine' as OscillatorType, volume = 0.25, slideTo }: { type?: OscillatorType; volume?: number; slideTo?: number } = {},
): void {
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + duration);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain).connect(c.destination);
  osc.start(start);
  osc.stop(start + duration + 0.05);
}

let noiseBuf: AudioBuffer | null = null;

/** A burst of filtered white noise whose filter sweeps from `from` to `to` Hz (wind, impacts). */
function noise(c: AudioContext, start: number, duration: number, from: number, to: number, volume: number, q = 1.2): void {
  if (!noiseBuf) {
    noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const filter = c.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.value = q;
  filter.frequency.setValueAtTime(from, start);
  filter.frequency.exponentialRampToValueAtTime(to, start + duration);
  const gain = c.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + duration * 0.35);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  src.connect(filter).connect(gain).connect(c.destination);
  src.start(start);
  src.stop(start + duration + 0.05);
}

export function playSound(name: SoundName): void {
  const c = audio();
  if (!c) return;
  if (c.state === 'suspended') void c.resume();
  const t = c.currentTime + 0.01;
  switch (name) {
    case 'join':
      tone(c, 660, t, 0.12, { type: 'triangle' });
      tone(c, 990, t + 0.1, 0.18, { type: 'triangle' });
      break;
    case 'select':
      tone(c, 520, t, 0.08, { type: 'square', volume: 0.08 });
      break;
    case 'start':
      [523, 659, 784, 1047].forEach((f, i) => tone(c, f, t + i * 0.09, 0.2, { type: 'triangle' }));
      break;
    case 'correct':
      tone(c, 880, t, 0.1, { type: 'sine', volume: 0.3 });
      tone(c, 1320, t + 0.08, 0.25, { type: 'sine', volume: 0.3 });
      break;
    case 'skip':
      tone(c, 300, t, 0.25, { type: 'sawtooth', volume: 0.12, slideTo: 150 });
      break;
    case 'tick':
      tone(c, 1200, t, 0.05, { type: 'square', volume: 0.08 });
      break;
    case 'end':
      tone(c, 220, t, 0.6, { type: 'sawtooth', volume: 0.18 });
      tone(c, 165, t, 0.8, { type: 'square', volume: 0.1 });
      break;
    case 'dice':
      for (let i = 0; i < 6; i++) tone(c, 900 + ((i * 397) % 500), t + i * 0.045 + (i % 2) * 0.01, 0.04, { type: 'square', volume: 0.06 });
      break;
    case 'build':
      // Wooden thunk, a knock, then a bright chime.
      tone(c, 170, t, 0.2, { type: 'triangle', volume: 0.45, slideTo: 85 });
      tone(c, 420, t + 0.01, 0.06, { type: 'square', volume: 0.07 });
      tone(c, 1047, t + 0.14, 0.25, { type: 'triangle', volume: 0.18 });
      tone(c, 1568, t + 0.22, 0.4, { type: 'triangle', volume: 0.16 });
      break;
    case 'coins':
      // Cash register "ka-ching".
      tone(c, 2200, t, 0.05, { type: 'square', volume: 0.05 });
      tone(c, 1760, t + 0.05, 0.05, { type: 'square', volume: 0.05 });
      [1319, 1976, 2637].forEach((f, i) => tone(c, f, t + 0.12 + i * 0.06, 0.5 - i * 0.1, { type: 'triangle', volume: 0.22 }));
      tone(c, 3951, t + 0.26, 0.35, { type: 'sine', volume: 0.08 });
      break;
    case 'turn':
      // Soft two-note chime: your turn.
      tone(c, 784, t, 0.18, { type: 'sine', volume: 0.18 });
      tone(c, 1175, t + 0.12, 0.35, { type: 'sine', volume: 0.16 });
      break;
    case 'trade':
      // Two quick swooshes passing each other, then a soft confirm.
      tone(c, 420, t, 0.22, { type: 'triangle', volume: 0.16, slideTo: 980 });
      tone(c, 980, t + 0.05, 0.22, { type: 'triangle', volume: 0.12, slideTo: 420 });
      tone(c, 1175, t + 0.3, 0.12, { type: 'sine', volume: 0.18 });
      tone(c, 1568, t + 0.4, 0.3, { type: 'sine', volume: 0.16 });
      break;
    case 'threat':
      // Ominous low minor fall with a growl underneath.
      tone(c, 311, t, 0.28, { type: 'sawtooth', volume: 0.1 });
      tone(c, 233, t + 0.22, 0.32, { type: 'sawtooth', volume: 0.1 });
      tone(c, 185, t + 0.46, 0.7, { type: 'sawtooth', volume: 0.12, slideTo: 140 });
      tone(c, 92, t, 1.1, { type: 'square', volume: 0.06, slideTo: 70 });
      break;
    case 'fanfare':
      // Short brass-like call: two pickups and a held major chord.
      [392, 523].forEach((f, i) => tone(c, f, t + i * 0.11, 0.1, { type: 'sawtooth', volume: 0.08 }));
      [523, 659, 784].forEach((f) => tone(c, f, t + 0.24, 0.75, { type: 'sawtooth', volume: 0.06 }));
      [1047, 1319].forEach((f) => tone(c, f, t + 0.24, 0.8, { type: 'triangle', volume: 0.12 }));
      break;
    case 'laugh':
      // Mocking "ha-ha-ha-haa": falling, voice-like pulses.
      [0, 1, 2, 3].forEach((i) => {
        const f = 330 - i * 22;
        const len = i === 3 ? 0.3 : 0.12;
        tone(c, f * 1.25, t + i * 0.17, len, { type: 'sawtooth', volume: 0.09, slideTo: f });
        tone(c, f / 2, t + i * 0.17, len, { type: 'square', volume: 0.05, slideTo: f / 2.4 });
        tone(c, f * 3, t + i * 0.17, len * 0.7, { type: 'sine', volume: 0.04, slideTo: f * 2.2 });
      });
      break;
    case 'star':
      // Sparkly rising glint, clearly different from the coin "ka-ching".
      [1568, 2093, 2637, 3136].forEach((f, i) => tone(c, f, t + i * 0.05, 0.4, { type: 'sine', volume: 0.1 }));
      tone(c, 784, t, 0.5, { type: 'triangle', volume: 0.12, slideTo: 1568 });
      break;
    case 'card':
      // Card flick off the deck, then a soft mystic shimmer.
      tone(c, 1800, t, 0.07, { type: 'square', volume: 0.04, slideTo: 600 });
      [659, 831, 988, 1319].forEach((f, i) => tone(c, f, t + 0.12 + i * 0.07, 0.45, { type: 'triangle', volume: 0.1 }));
      break;
    case 'whoosh':
      // Air rushing past during a flip.
      noise(c, t, 0.45, 400, 2400, 0.5, 0.9);
      tone(c, 260, t, 0.35, { type: 'sine', volume: 0.05, slideTo: 520 });
      break;
    case 'crash':
      // Thud into the snow, then scattering debris.
      tone(c, 140, t, 0.35, { type: 'sine', volume: 0.5, slideTo: 45 });
      noise(c, t, 0.6, 1800, 220, 0.7, 0.7);
      tone(c, 90, t + 0.05, 0.4, { type: 'square', volume: 0.06, slideTo: 50 });
      break;
    case 'gunshot':
      // Hammer cocked, a beat of silence, then the shot (lands 1.3 s in, in sync with the TV animation).
      tone(c, 2400, t + 0.75, 0.03, { type: 'square', volume: 0.08, slideTo: 1200 });
      tone(c, 1600, t + 0.83, 0.04, { type: 'square', volume: 0.1, slideTo: 700 });
      noise(c, t + 1.3, 0.09, 5000, 1500, 1, 0.5);
      tone(c, 160, t + 1.3, 0.45, { type: 'sine', volume: 0.7, slideTo: 38 });
      noise(c, t + 1.33, 0.9, 1400, 120, 0.45, 0.6);
      break;
    case 'boing':
      // Trampoline spring.
      tone(c, 180, t, 0.45, { type: 'sine', volume: 0.35, slideTo: 720 });
      tone(c, 90, t, 0.3, { type: 'triangle', volume: 0.15, slideTo: 360 });
      [0, 1, 2, 3, 4].forEach((i) => tone(c, 420 + (i % 2) * 90, t + 0.05 + i * 0.05, 0.05, { type: 'sine', volume: 0.06 }));
      break;
    case 'splat':
      // Wet cartoon splat.
      noise(c, t, 0.22, 900, 140, 0.8, 0.6);
      tone(c, 220, t, 0.15, { type: 'sine', volume: 0.35, slideTo: 60 });
      break;
    case 'wipeout':
      // Slide whistle down, a splat, then a sad trombone.
      tone(c, 1500, t, 0.6, { type: 'sine', volume: 0.22, slideTo: 260 });
      noise(c, t + 0.6, 0.25, 900, 140, 0.8, 0.6);
      tone(c, 200, t + 0.6, 0.18, { type: 'sine', volume: 0.35, slideTo: 55 });
      [311, 294, 277].forEach((f, i) => tone(c, f, t + 0.95 + i * 0.32, 0.3, { type: 'sawtooth', volume: 0.08, slideTo: f * 0.97 }));
      tone(c, 262, t + 1.91, 0.9, { type: 'sawtooth', volume: 0.09, slideTo: 233 });
      break;
    case 'rattle':
      // Shopping cart wheels on a bump.
      for (let i = 0; i < 6; i++) tone(c, 700 + ((i * 263) % 400), t + i * 0.035, 0.03, { type: 'square', volume: 0.035 });
      break;
    case 'rocket':
      // Rocket ignition hiss.
      noise(c, t, 0.9, 3000, 700, 0.35, 0.5);
      tone(c, 70, t, 0.8, { type: 'sawtooth', volume: 0.05, slideTo: 110 });
      break;
    case 'quack':
      tone(c, 620, t, 0.09, { type: 'sawtooth', volume: 0.07, slideTo: 420 });
      tone(c, 580, t + 0.11, 0.12, { type: 'sawtooth', volume: 0.07, slideTo: 380 });
      break;
    case 'pop':
      // Bowling pins / snowmen scattering.
      tone(c, 900, t, 0.06, { type: 'square', volume: 0.08, slideTo: 300 });
      [0, 1, 2].forEach((i) => tone(c, 1300 + i * 400, t + 0.04 + i * 0.04, 0.05, { type: 'triangle', volume: 0.1 }));
      noise(c, t, 0.2, 2500, 800, 0.3, 1);
      break;
    case 'zoom':
      // Boost pad.
      tone(c, 300, t, 0.35, { type: 'sawtooth', volume: 0.1, slideTo: 1400 });
      noise(c, t, 0.35, 800, 4000, 0.3, 1);
      break;
    case 'react':
      tone(c, 1046, t, 0.08, { type: 'triangle', volume: 0.12 });
      tone(c, 1568, t + 0.05, 0.12, { type: 'triangle', volume: 0.1 });
      break;
    case 'explode':
      // Deep boom with a long rumbling tail.
      noise(c, t, 1.2, 1800, 60, 1, 0.5);
      tone(c, 110, t, 0.8, { type: 'sine', volume: 0.7, slideTo: 30 });
      tone(c, 60, t, 0.5, { type: 'square', volume: 0.12, slideTo: 25 });
      break;
    case 'crunch':
      // Bones snapping.
      [0, 1, 2].forEach((i) => noise(c, t + i * 0.03, 0.05, 3000 - i * 600, 900, 0.6, 2));
      tone(c, 180, t, 0.12, { type: 'square', volume: 0.08, slideTo: 70 });
      break;
    case 'scream':
      // A falling cartoon 'aaaah'.
      tone(c, 880, t, 0.9, { type: 'sawtooth', volume: 0.07, slideTo: 330 });
      tone(c, 886, t, 0.9, { type: 'square', volume: 0.03, slideTo: 334 });
      break;
    case 'saw':
      // Blade biting.
      tone(c, 1400, t, 0.35, { type: 'sawtooth', volume: 0.06, slideTo: 900 });
      noise(c, t, 0.3, 5000, 2500, 0.35, 3);
      break;
    case 'honk':
      // Clown horn.
      tone(c, 392, t, 0.18, { type: 'square', volume: 0.12 });
      tone(c, 523, t + 0.2, 0.25, { type: 'square', volume: 0.12 });
      break;
    case 'flush':
      noise(c, t, 1.1, 600, 2600, 0.55, 0.7);
      noise(c, t + 0.3, 0.8, 2000, 300, 0.4, 0.8);
      break;
    case 'beep':
      tone(c, 1760, t, 0.06, { type: 'square', volume: 0.07 });
      tone(c, 1760, t + 0.12, 0.06, { type: 'square', volume: 0.07 });
      break;
    case 'cannon':
      noise(c, t, 0.4, 2500, 200, 0.8, 0.6);
      tone(c, 90, t, 0.4, { type: 'sine', volume: 0.5, slideTo: 40 });
      break;
    case 'sizzle':
      noise(c, t, 0.9, 6000, 3000, 0.3, 0.8);
      break;
    case 'win':
      [523, 659, 784, 659, 784, 1047].forEach((f, i) =>
        tone(c, f, t + i * 0.13, i === 5 ? 0.6 : 0.16, { type: 'triangle', volume: 0.3 }),
      );
      break;
  }
}
