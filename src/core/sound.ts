// All sound effects are synthesized with the Web Audio API — no audio files to download.
export type SoundName = 'join' | 'select' | 'start' | 'correct' | 'skip' | 'tick' | 'end' | 'win' | 'dice' | 'build';

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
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
      tone(c, 180, t, 0.12, { type: 'triangle', volume: 0.35, slideTo: 120 });
      tone(c, 360, t + 0.02, 0.08, { type: 'sine', volume: 0.12 });
      break;
    case 'win':
      [523, 659, 784, 659, 784, 1047].forEach((f, i) =>
        tone(c, f, t + i * 0.13, i === 5 ? 0.6 : 0.16, { type: 'triangle', volume: 0.3 }),
      );
      break;
  }
}
