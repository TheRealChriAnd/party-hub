/*
 * Everlands soundscape, generated with Web Audio (no files to download):
 * - music: calm, modal "world" pieces in the spirit of strategy-game scores: a string pad, a harp,
 *   a wooden flute, bass and frame drums. Pieces are separated by quiet gaps, and the arrangement grows
 *   with the game's "era" (how close the leader is to winning).
 * - ambience: sea swells with foaming surf, and birds (songbirds, trills and gulls). It follows the board:
 *   the sea is louder the more open water is visible, and birds sing more as land comes out of the fog
 *   (gulls over open sea, songbirds over land). Nature sounds fade down on the winner screen.
 *
 * To be light on a Chromecast, each music piece and a seamless sea loop are rendered ahead of time on the
 * browser's background audio thread (OfflineAudioContext). Live playback is then one buffer per layer;
 * only the short bird calls are synthesised live.
 */

export interface SoundLevels {
  music: number;
  ambience: number;
}
/** What the board shows, 0–1 each: open (unfogged) sea and land, and whether nature should step back. */
export interface Scene {
  sea: number;
  land: number;
  quiet: boolean;
}
/** Levels go from 0 (off) to SOUND_MAX. */
export const SOUND_MAX = 4;

const MUSIC_GAIN = [0, 0.2, 0.4, 0.6, 0.8];
const AMBIENCE_GAIN = [0, 0.2, 0.4, 0.6, 0.8];
/** Pre-rendered audio is mostly below 8 kHz, so a low rate halves the work and memory. */
const RATE = 22050;
const SEA_LOOP = 40;

const clamp01 = (n: number) => (Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0);
const midiHz = (m: number) => 440 * 2 ** ((m - 69) / 12);
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T>(xs: readonly T[]): T => xs[Math.floor(Math.random() * xs.length)];
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const MODES: readonly (readonly number[])[] = [
  [0, 2, 3, 5, 7, 9, 10], // dorian
  [0, 2, 3, 5, 7, 8, 10], // aeolian
  [0, 2, 4, 5, 7, 9, 10], // mixolydian
  [0, 2, 4, 5, 7, 9, 11], // ionian
  [0, 1, 4, 5, 7, 8, 10], // hijaz (old-world colour)
];
/** Chord progressions as scale degrees, one chord per two bars. */
const PROGRESSIONS = [[0, 5, 3, 4], [0, 6, 5, 6], [0, 3, 0, 4], [0, 2, 3, 0], [0, 6, 3, 4], [0, 3, 6, 0]];
/** Melody rhythms in beats; each fills two 4/4 bars. */
const RHYTHMS = [[2, 1, 1, 2, 2], [1, 1, 2, 1, 1, 2], [3, 1, 2, 2], [1.5, 0.5, 2, 1, 1, 2], [2, 2, 4], [1, 1, 1, 1, 4]];

interface Piece {
  root: number;
  mode: readonly number[];
  prog: number[];
  bpm: number;
  bars: number;
  bar: number;
  melody: number;
}

/** Live mixer on the TV: volume per layer, the sea loop, birds, and pre-rendered music pieces. */
export class Soundscape {
  readonly c: AudioContext;
  private readonly music: GainNode;
  private readonly ambience: GainNode;
  private readonly sea: GainNode;
  private readonly birdsOut: GainNode;
  private scene: Scene = { sea: 0.5, land: 0.5, quiet: false };
  private readonly playing = new Set<AudioBufferSourceNode>();
  private levels: SoundLevels = { music: 0, ambience: 0 };
  private era = 0;
  private nextBird: number;
  private timer: ReturnType<typeof setInterval> | null = null;
  private stopped = false;

  constructor(c: AudioContext) {
    this.c = c;
    // Keeps the two layers together from ever clipping.
    const limiter = c.createDynamicsCompressor();
    limiter.threshold.value = -8;
    limiter.knee.value = 6;
    limiter.ratio.value = 8;
    limiter.connect(c.destination);
    this.music = c.createGain();
    this.ambience = c.createGain();
    this.music.gain.value = 0;
    this.ambience.gain.value = 0;
    this.music.connect(limiter);
    this.ambience.connect(limiter);
    this.sea = c.createGain();
    this.birdsOut = c.createGain();
    this.sea.connect(this.ambience);
    this.birdsOut.connect(this.ambience);
    this.applyScene(0);
    this.nextBird = c.currentTime + rand(2, 5);
  }

  start(): this {
    void renderSea().then((buf) => {
      if (this.stopped) return;
      const src = this.c.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(this.sea);
      src.start();
      this.playing.add(src);
    });
    void this.playMusic();
    this.timer = setInterval(() => this.birds(this.c.currentTime + 2.5), 500);
    return this;
  }

  setLevels(levels: SoundLevels): void {
    const t = this.c.currentTime;
    this.levels = levels;
    this.music.gain.setTargetAtTime(MUSIC_GAIN[levels.music] ?? 0, t, 0.4);
    this.ambience.gain.setTargetAtTime(AMBIENCE_GAIN[levels.ambience] ?? 0, t, 0.4);
  }

  /** Fades the sea and birds towards what the board shows now. */
  setScene(scene: Scene): void {
    this.scene = { sea: clamp01(scene.sea), land: clamp01(scene.land), quiet: scene.quiet };
    this.applyScene(2);
  }

  private applyScene(fade: number): void {
    const { sea, land, quiet } = this.scene;
    const t = this.c.currentTime;
    const step = quiet ? 0.35 : 1;
    // Some surf is always heard (the board is framed by sea); open water makes it swell.
    this.sea.gain.setTargetAtTime((0.4 + 0.6 * sea) * step, t, fade || 0.01);
    this.birdsOut.gain.setTargetAtTime((0.3 + 0.7 * Math.max(land, sea * 0.6)) * step, t, fade || 0.01);
  }

  /** 0 (quiet start) … 3 (end game): more instruments join as the game heats up. */
  setEra(era: number): void {
    this.era = Math.max(0, Math.min(3, era));
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    const t = this.c.currentTime;
    this.music.gain.setTargetAtTime(0, t, 0.5);
    this.ambience.gain.setTargetAtTime(0, t, 0.5);
    this.playing.forEach((s) => s.stop(t + 3));
    setTimeout(() => {
      this.music.disconnect();
      this.ambience.disconnect();
    }, 3500);
  }

  /** Renders the next piece well before it's due, then a quiet gap, like in big strategy games. */
  private async playMusic(): Promise<void> {
    const c = this.c;
    let at = 0;
    while (!this.stopped) {
      // Nothing to do while the music is off or the browser hasn't allowed sound yet.
      if (this.levels.music === 0 || c.state !== 'running') {
        await sleep(1000);
        continue;
      }
      const buf = await renderPiece(this.era);
      if (this.stopped) return;
      const src = c.createBufferSource();
      src.buffer = buf;
      src.connect(this.music);
      const start = Math.max(at, c.currentTime + 1);
      src.start(start);
      this.playing.add(src);
      src.onended = () => this.playing.delete(src);
      at = start + buf.duration + rand(12, 30);
      // Start rendering the next one about 40 s before it's needed.
      while (!this.stopped && c.currentTime < at - 40) await sleep(1000);
    }
  }

  private birds(horizon: number): void {
    while (this.nextBird < horizon) {
      if (this.levels.ambience > 0 && this.nextBird > this.c.currentTime) this.bird(this.nextBird);
      // More visible land (and to a lesser degree sea, for gulls) means more birds.
      const { sea, land, quiet } = this.scene;
      const busy = (0.25 + 1.1 * land + 0.35 * sea) * (quiet ? 0.4 : 1);
      this.nextBird = Math.max(this.nextBird, this.c.currentTime) + rand(3, 11) / busy;
    }
  }
  private bird(t: number): void {
    const c = this.c;
    const pan = c.createStereoPanner();
    pan.pan.value = rand(-0.9, 0.9);
    const out = c.createGain();
    out.gain.value = rand(0.5, 1);
    out.connect(pan).connect(this.birdsOut);
    // Gulls over open sea, songbirds and trills over land.
    const gull = 0.15 + (0.7 * this.scene.sea) / (this.scene.sea + this.scene.land + 0.01);
    const kind = Math.random() < gull ? 1 : Math.random() * 0.75;
    if (kind < 0.5) {
      // Songbird: a few quick chirps.
      const base = rand(2600, 4200);
      const up = Math.random() < 0.5;
      let at = t;
      for (let i = 0, n = 2 + Math.floor(rand(0, 5)); i < n; i++) {
        const len = rand(0.05, 0.11);
        const f = base * rand(0.9, 1.1);
        this.chirp(at, len, f, up ? f * 1.35 : f * 0.7, 0.05, out);
        at += len + rand(0.05, 0.16);
      }
    } else if (kind < 0.75) {
      // Trill: one warbling whistle.
      const len = rand(0.5, 1.1);
      const o = c.createOscillator();
      const f = rand(3000, 3900);
      o.frequency.setValueAtTime(f, t);
      o.frequency.linearRampToValueAtTime(f * 0.85, t + len);
      const am = c.createGain();
      am.gain.value = 0.5;
      const lfo = c.createOscillator();
      lfo.frequency.value = rand(22, 34);
      const depth = c.createGain();
      depth.gain.value = 0.5;
      lfo.connect(depth).connect(am.gain);
      const env = this.env(t, 0.03, len, 0.035);
      o.connect(am).connect(env).connect(out);
      o.start(t);
      o.stop(t + len + 0.1);
      lfo.start(t);
      lfo.stop(t + len + 0.1);
    } else {
      // Gulls over the sea: "kee-ow".
      let at = t;
      for (let i = 0, n = 2 + Math.floor(rand(0, 3)); i < n; i++) {
        const len = rand(0.28, 0.42);
        const o = c.createOscillator();
        o.type = 'sawtooth';
        const f = rand(850, 1100);
        o.frequency.setValueAtTime(f, at);
        o.frequency.linearRampToValueAtTime(f * 1.45, at + len * 0.3);
        o.frequency.linearRampToValueAtTime(f * 0.8, at + len);
        const band = c.createBiquadFilter();
        band.type = 'bandpass';
        band.frequency.value = 1600;
        band.Q.value = 2.5;
        o.connect(band).connect(this.env(at, 0.04, len, 0.05)).connect(out);
        o.start(at);
        o.stop(at + len + 0.1);
        at += len + rand(0.12, 0.3);
      }
    }
  }

  private chirp(t: number, len: number, from: number, to: number, vol: number, out: AudioNode): void {
    const o = this.c.createOscillator();
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + len);
    o.connect(this.env(t, 0.008, len, vol)).connect(out);
    o.start(t);
    o.stop(t + len + 0.05);
  }

  /** A gain node with a simple attack / release envelope. */
  private env(t: number, attack: number, len: number, vol: number): GainNode {
    const g = this.c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.setValueAtTime(vol, t + Math.max(attack, len - 0.04));
    g.gain.linearRampToValueAtTime(0, t + len + 0.04);
    return g;
  }
}

/** Plays a piece's bars into an (offline) audio context. */
class Composer {
  private readonly white: AudioBuffer;

  constructor(
    private readonly c: BaseAudioContext,
    private readonly music: AudioNode,
    private readonly era: number,
  ) {
    this.white = noise(c, 2, false);
  }
  bar(t: number, p: Piece): void {
    const beat = 60 / p.bpm;
    const barLen = 4 * beat;
    const last = p.bar >= p.bars - 2;
    const chord = last ? 0 : p.prog[Math.floor(p.bar / 2) % p.prog.length];
    const tones = [chord, chord + 2, chord + 4];
    const era = this.era;
    if (p.bar % 2 === 0) {
      const len = last ? 3 * barLen : 2 * barLen;
      // Strings: root and fifth low, third and fifth above.
      this.pad(t, note(p, chord - 7), len, 0.03);
      this.pad(t, note(p, chord + 4 - 7), len, 0.026);
      this.pad(t, note(p, chord + 2), len, 0.024);
      if (era >= 1 || Math.random() < 0.4) this.pad(t, note(p, chord + 4), len, 0.02);
      if (era >= 1) this.bass(t, note(p, chord - 14), len);
      if (era >= 3) {
        this.horn(t, note(p, chord), 2 * beat);
        this.horn(t + 2 * beat, note(p, chord + 4), 1.5 * beat);
      }
    }
    if (last) {
      if (p.bar === p.bars - 2) this.pluck(t, note(p, 0), 0.11);
      return;
    }
    // Harp: rolling eighth notes over the chord (sparser at the start of the game).
    if (p.bar >= 1 && (era >= 1 || Math.random() < 0.65)) {
      const shape = pick([[0, 1, 2, 3, 2, 1, 2, 1], [0, 2, 1, 3, 2, 4, 3, 1], [0, 1, 2, 1, 3, 2, 1, 2]]);
      shape.forEach((step, i) => {
        if (era === 0 && i % 2 === 1 && Math.random() < 0.5) return;
        const deg = tones[step % 3] + 7 * Math.floor(step / 3);
        this.pluck(t + i * beat * 0.5, note(p, deg), i === 0 ? 0.12 : 0.085);
      });
    }
    // Flute: a two-bar phrase on some even bars.
    if (p.bar % 2 === 0 && p.bar >= 4 && Math.random() < (era >= 1 ? 0.75 : 0.45)) {
      let at = t;
      const rhythm = pick(RHYTHMS);
      rhythm.forEach((beats, i) => {
        if (i === rhythm.length - 1) {
          // Land on a chord tone.
          const near = [...tones, ...tones.map((d) => d + 7)].filter((d) => d <= 11).reduce((a, b) => (Math.abs(b - p.melody) < Math.abs(a - p.melody) ? b : a));
          p.melody = near;
        } else if (i > 0) {
          p.melody = Math.max(0, Math.min(10, p.melody + pick([-2, -1, -1, 0, 1, 1, 2])));
        }
        this.flute(at, note(p, p.melody + 14), beats * beat * 0.95, 0.075);
        at += beats * beat;
      });
    }
    // Frame drums once the game is under way.
    if (era >= 2 && p.bar >= 2) {
      this.drum(t, 0.38, true);
      this.drum(t + 1.5 * beat, 0.12, false);
      this.drum(t + 2 * beat, 0.24, true);
      this.drum(t + 3.5 * beat, 0.14, false);
      if (era >= 3) this.drum(t + 3 * beat, 0.1, false);
    }
  }

  private pad(t: number, midi: number, len: number, vol: number): void {
    const c = this.c;
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(700, t);
    filter.frequency.linearRampToValueAtTime(1300, t + len * 0.5);
    filter.frequency.linearRampToValueAtTime(800, t + len);
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 1.4);
    g.gain.setValueAtTime(vol, t + len - 0.3);
    g.gain.linearRampToValueAtTime(0, t + len + 1.6);
    filter.connect(g).connect(this.music);
    for (const detune of [-8, 7]) {
      const o = c.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = midiHz(midi);
      o.detune.value = detune;
      o.connect(filter);
      o.start(t);
      o.stop(t + len + 1.7);
    }
  }

  private pluck(t: number, midi: number, vol: number): void {
    const c = this.c;
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(3500, t);
    filter.frequency.exponentialRampToValueAtTime(900, t + 0.6);
    filter.connect(g).connect(this.music);
    const body = c.createOscillator();
    body.type = 'triangle';
    body.frequency.value = midiHz(midi);
    const ring = c.createOscillator();
    ring.frequency.value = midiHz(midi) * 2;
    const ringGain = c.createGain();
    ringGain.gain.value = 0.3;
    body.connect(filter);
    ring.connect(ringGain).connect(filter);
    for (const o of [body, ring]) {
      o.start(t);
      o.stop(t + 1.7);
    }
  }

  private flute(t: number, midi: number, len: number, vol: number): void {
    const c = this.c;
    const f = midiHz(midi);
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.08);
    g.gain.linearRampToValueAtTime(vol * 0.8, t + len);
    g.gain.linearRampToValueAtTime(0, t + len + 0.2);
    g.connect(this.music);
    const o = c.createOscillator();
    o.frequency.value = f;
    const o2 = c.createOscillator();
    o2.type = 'triangle';
    o2.frequency.value = f;
    const o2Gain = c.createGain();
    o2Gain.gain.value = 0.25;
    // Vibrato that blooms after the attack.
    const lfo = c.createOscillator();
    lfo.frequency.value = 5.2;
    const depth = c.createGain();
    depth.gain.setValueAtTime(0, t);
    depth.gain.linearRampToValueAtTime(f * 0.007, t + Math.min(0.5, len));
    lfo.connect(depth);
    depth.connect(o.frequency);
    depth.connect(o2.frequency);
    o.connect(g);
    o2.connect(o2Gain).connect(g);
    // Breath.
    const air = c.createBufferSource();
    air.buffer = this.white;
    const band = c.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = f * 2;
    band.Q.value = 1.5;
    const airGain = c.createGain();
    airGain.gain.value = 0.12;
    air.connect(band).connect(airGain).connect(g);
    const end = t + len + 0.25;
    for (const s of [o, o2, lfo, air]) {
      s.start(t);
      s.stop(end);
    }
  }

  private bass(t: number, midi: number, len: number): void {
    const c = this.c;
    const o = c.createOscillator();
    o.type = 'triangle';
    o.frequency.value = midiHz(midi);
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.13, t + 0.3);
    g.gain.setValueAtTime(0.13, t + len - 0.4);
    g.gain.linearRampToValueAtTime(0, t + len + 0.6);
    o.connect(g).connect(this.music);
    o.start(t);
    o.stop(t + len + 0.7);
  }

  private horn(t: number, midi: number, len: number): void {
    const c = this.c;
    const o = c.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = midiHz(midi);
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(500, t);
    filter.frequency.linearRampToValueAtTime(1300, t + 0.35);
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.045, t + 0.3);
    g.gain.linearRampToValueAtTime(0, t + len + 0.5);
    o.connect(filter).connect(g).connect(this.music);
    o.start(t);
    o.stop(t + len + 0.6);
  }

  private drum(t: number, vol: number, low: boolean): void {
    const c = this.c;
    if (low) {
      const o = c.createOscillator();
      o.frequency.setValueAtTime(110, t);
      o.frequency.exponentialRampToValueAtTime(48, t + 0.3);
      const g = c.createGain();
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
      o.connect(g).connect(this.music);
      o.start(t);
      o.stop(t + 0.75);
    }
    // Skin slap.
    const s = c.createBufferSource();
    s.buffer = this.white;
    const band = c.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = low ? 700 : 1100;
    band.Q.value = 1.2;
    const g = c.createGain();
    g.gain.setValueAtTime(vol * 0.5, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    s.connect(band).connect(g).connect(this.music);
    s.start(t, rand(0, 1.5));
    s.stop(t + 0.15);
  }
}

/** One piece of music, rendered off the main thread. */
export async function renderPiece(era: number): Promise<AudioBuffer> {
  const p = newPiece();
  const barLen = (4 * 60) / p.bpm;
  const len = p.bars * barLen + 5;
  const c = new OfflineAudioContext(2, Math.ceil(len * RATE), RATE);
  // Hall reverb.
  const dry = c.createGain();
  const reverb = c.createConvolver();
  reverb.buffer = impulse(c, 2.4);
  const send = c.createGain();
  send.gain.value = 0.45;
  dry.connect(c.destination);
  dry.connect(send).connect(reverb).connect(c.destination);
  const composer = new Composer(c, dry, era);
  // Notes are added a few seconds ahead while rendering: far cheaper than building the whole piece up front.
  let bar = 0;
  const pump = (horizon: number) => {
    for (; bar < p.bars && bar * barLen < horizon; bar++) {
      p.bar = bar;
      composer.bar(bar * barLen, p);
    }
  };
  pump(3);
  for (let t = 1; t < len - 1; t += 1) {
    void c.suspend(t).then(() => {
      pump(t + 3);
      void c.resume();
    });
  }
  return c.startRendering();
}

/** A seamless loop of sea swells and breaking surf. */
export async function renderSea(): Promise<AudioBuffer> {
  const fade = 4;
  const c = new OfflineAudioContext(2, (SEA_LOOP + fade) * RATE, RATE);
  const white = noise(c, 2, false);
  const brown = noise(c, 6, true);
  [-0.65, 0.65].forEach((pan, i) => {
    const panner = c.createStereoPanner();
    panner.pan.value = pan;
    panner.connect(c.destination);
    const src = c.createBufferSource();
    src.buffer = brown;
    src.loop = true;
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    const gain = c.createGain();
    src.connect(filter).connect(gain).connect(panner);
    src.start(0, i * 2.7);
    // Surf: the hiss when a wave breaks.
    const hiss = c.createBufferSource();
    hiss.buffer = white;
    hiss.loop = true;
    const band = c.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 2600;
    band.Q.value = 0.5;
    const foam = c.createGain();
    foam.gain.value = 0;
    hiss.connect(band).connect(foam).connect(panner);
    hiss.start(0, i * 0.9);
    gain.gain.setValueAtTime(0.08, 0);
    filter.frequency.setValueAtTime(320, 0);
    for (let t = i * 3.4; t < SEA_LOOP + fade; ) {
      const len = rand(5.5, 9.5);
      const rise = len * rand(0.35, 0.5);
      const peak = rand(0.3, 0.55);
      gain.gain.setValueAtTime(0.08, t);
      gain.gain.linearRampToValueAtTime(peak, t + rise);
      gain.gain.linearRampToValueAtTime(0.08, t + len);
      filter.frequency.setValueAtTime(320, t);
      filter.frequency.exponentialRampToValueAtTime(rand(800, 1400), t + rise);
      filter.frequency.exponentialRampToValueAtTime(320, t + len);
      foam.gain.setValueAtTime(0, t + rise * 0.8);
      foam.gain.linearRampToValueAtTime(peak * 0.09, t + rise + 0.25);
      foam.gain.linearRampToValueAtTime(0, t + rise + rand(1.8, 3));
      t += len;
    }
  });
  const rendered = await c.startRendering();
  // Blend the extra tail over the start so the loop point can't be heard.
  const n = SEA_LOOP * RATE;
  const f = fade * RATE;
  const out = new AudioBuffer({ length: n, numberOfChannels: 2, sampleRate: RATE });
  for (let ch = 0; ch < 2; ch++) {
    const src = rendered.getChannelData(ch);
    const dst = out.getChannelData(ch);
    dst.set(src.subarray(0, n));
    for (let i = 0; i < f; i++) {
      const w = i / f;
      dst[i] = src[i] * w + src[n + i] * (1 - w);
    }
  }
  return out;
}
function newPiece(): Piece {
  return {
    root: pick([48, 50, 52, 55, 57]),
    mode: pick(MODES),
    prog: [...pick(PROGRESSIONS), ...pick(PROGRESSIONS)],
    bpm: rand(64, 78),
    bars: pick([18, 20, 22]),
    bar: 0,
    melody: pick([2, 4, 7]),
  };
}

/** MIDI note of a scale degree (degree 0 = the piece's root; 7 = an octave up). */
function note(p: Piece, degree: number): number {
  const octave = Math.floor(degree / 7);
  return p.root + 12 * octave + p.mode[degree - 7 * octave];
}

function noise(c: BaseAudioContext, seconds: number, brown: boolean): AudioBuffer {
  const buf = c.createBuffer(2, Math.floor(c.sampleRate * seconds), c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      if (brown) {
        last = (last + 0.02 * white) / 1.02;
        data[i] = last * 3.5;
      } else {
        data[i] = white;
      }
    }
    if (brown) {
      // Tilt the end back to the start so the loop doesn't click.
      const drift = data[data.length - 1] - data[0];
      for (let i = 0; i < data.length; i++) data[i] -= (drift * i) / (data.length - 1);
    }
  }
  return buf;
}

function impulse(c: BaseAudioContext, seconds: number): AudioBuffer {
  const len = Math.floor(c.sampleRate * seconds);
  const buf = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
  }
  return buf;
}
