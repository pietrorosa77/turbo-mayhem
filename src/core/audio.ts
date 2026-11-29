export type Sfx =
  | 'gun' | 'laser' | 'missile' | 'bomb' | 'mine'
  | 'explosion' | 'bigExplosion' | 'hit' | 'bump' | 'wall'
  | 'cash' | 'ammo' | 'repair' | 'beep' | 'go' | 'lap' | 'finish' | 'wreck' | 'spin'
  | 'move' | 'select' | 'buy' | 'error';

export interface PlayOptions {
  volume?: number;
  pan?: number;
}

/** Minimum gap between two plays of the same effect (seconds) so crowded races stay readable. */
const MIN_GAP: Partial<Record<Sfx, number>> = {
  gun: 0.045, hit: 0.05, bump: 0.08, wall: 0.1, explosion: 0.06, laser: 0.08, spin: 0.3, cash: 0.05,
};

const mtof = (n: number): number => 440 * Math.pow(2, (n - 69) / 12);

type MusicKind = 'menu' | 'race';

interface Chord {
  root: number;
  tones: number[];
}

const RACE_CHORDS: Chord[] = [
  { root: 45, tones: [0, 3, 7, 12] },
  { root: 41, tones: [0, 4, 7, 12] },
  { root: 48, tones: [0, 4, 7, 12] },
  { root: 43, tones: [0, 4, 7, 12] },
];
const MENU_CHORDS: Chord[] = [
  { root: 45, tones: [0, 3, 7, 12] },
  { root: 48, tones: [0, 4, 7, 12] },
  { root: 41, tones: [0, 4, 7, 12] },
  { root: 43, tones: [0, 4, 7, 12] },
];

export class AudioEngine {
  sound = true;
  music = true;

  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfxBus!: GainNode;
  private musicBus!: GainNode;
  private noise!: AudioBuffer;
  private lastPlayed = new Map<Sfx, number>();

  private engine: { o1: OscillatorNode; o2: OscillatorNode; filter: BiquadFilterNode; gain: GainNode } | null = null;
  private skid: { gain: GainNode } | null = null;

  private musicKind: MusicKind | null = null;
  private musicTimer: number | null = null;
  private nextStep = 0;
  private stepIndex = 0;

  /** Create or resume the audio context. Must be called from a user gesture at least once. */
  ensure(): void {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 6;
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.8;
      this.sfxBus = this.ctx.createGain();
      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = 0.16;
      this.sfxBus.connect(this.master);
      this.musicBus.connect(this.master);
      this.master.connect(comp);
      comp.connect(this.ctx.destination);

      const len = this.ctx.sampleRate;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    this.resume();
  }

  /** Stop all sound while the tab is hidden. */
  suspend(): void {
    if (this.ctx && this.ctx.state === 'running') void this.ctx.suspend();
  }

  /** Counterpart of suspend(). Never creates the context, which needs a user gesture. */
  resume(): void {
    if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume();
  }

  setSound(on: boolean): void {
    this.sound = on;
    if (!on) this.setEngine(0, 0, false);
  }

  setMusic(on: boolean): void {
    this.music = on;
    if (!on) this.stopMusicTimer();
    else if (this.musicKind) this.startMusic(this.musicKind);
  }

  /* ---------------------------------------------------------------- synthesis */

  private tone(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay = 0, pan = 0, bus?: AudioNode): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(Math.max(1, f0), t0);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g);
    this.route(g, pan, bus ?? this.sfxBus);
    o.start(t0);
    o.stop(t0 + dur + 0.03);
  }

  private burst(dur: number, vol: number, filter: BiquadFilterType, f0: number, f1: number, delay = 0, pan = 0, bus?: AudioNode): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = filter;
    f.frequency.setValueAtTime(Math.max(20, f0), t0);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f);
    f.connect(g);
    this.route(g, pan, bus ?? this.sfxBus);
    src.start(t0, Math.random() * 0.5);
    src.stop(t0 + dur + 0.03);
  }

  private route(node: AudioNode, pan: number, bus: AudioNode): void {
    const ctx = this.ctx!;
    if (pan !== 0 && typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      node.connect(p);
      p.connect(bus);
    } else {
      node.connect(bus);
    }
  }

  play(sfx: Sfx, opts: PlayOptions = {}): void {
    const ctx = this.ctx;
    if (!ctx || !this.sound) return;
    const now = ctx.currentTime;
    const gap = MIN_GAP[sfx] ?? 0;
    const last = this.lastPlayed.get(sfx) ?? -1;
    if (now - last < gap) return;
    this.lastPlayed.set(sfx, now);
    const v = opts.volume ?? 1;
    if (v < 0.03) return;
    const p = opts.pan ?? 0;

    switch (sfx) {
      case 'gun':
        this.burst(0.06, 0.22 * v, 'highpass', 2200, 900, 0, p);
        this.tone('square', 240, 90, 0.07, 0.12 * v, 0, p);
        break;
      case 'laser':
        this.tone('sawtooth', 2000, 280, 0.17, 0.16 * v, 0, p);
        this.tone('square', 1000, 160, 0.17, 0.07 * v, 0, p);
        break;
      case 'missile':
        this.burst(0.5, 0.2 * v, 'bandpass', 500, 2400, 0, p);
        this.tone('sawtooth', 110, 420, 0.45, 0.07 * v, 0, p);
        break;
      case 'bomb':
        this.tone('sine', 320, 70, 0.25, 0.25 * v, 0, p);
        this.burst(0.2, 0.14 * v, 'lowpass', 900, 200, 0, p);
        break;
      case 'mine':
        this.tone('square', 700, 520, 0.05, 0.1 * v, 0, p);
        this.tone('square', 500, 720, 0.07, 0.1 * v, 0.07, p);
        break;
      case 'explosion':
        this.burst(0.55, 0.45 * v, 'lowpass', 2600, 140, 0, p);
        this.tone('sine', 100, 32, 0.5, 0.45 * v, 0, p);
        break;
      case 'bigExplosion':
      case 'wreck':
        this.burst(1.0, 0.6 * v, 'lowpass', 3000, 90, 0, p);
        this.tone('sine', 90, 24, 0.9, 0.6 * v, 0, p);
        if (sfx === 'wreck') this.tone('sawtooth', 420, 60, 0.7, 0.1 * v, 0.05, p);
        break;
      case 'hit':
        this.burst(0.05, 0.18 * v, 'bandpass', 2600, 1400, 0, p);
        this.tone('square', 320, 120, 0.05, 0.07 * v, 0, p);
        break;
      case 'bump':
        this.burst(0.13, 0.32 * v, 'lowpass', 1300, 280, 0, p);
        this.tone('triangle', 150, 55, 0.13, 0.3 * v, 0, p);
        break;
      case 'wall':
        this.burst(0.16, 0.3 * v, 'lowpass', 900, 220, 0, p);
        this.tone('triangle', 110, 45, 0.15, 0.22 * v, 0, p);
        break;
      case 'cash':
        this.tone('square', 1046, 1046, 0.07, 0.12 * v, 0, p);
        this.tone('square', 1568, 1568, 0.14, 0.12 * v, 0.07, p);
        break;
      case 'ammo':
        this.tone('triangle', 440, 880, 0.12, 0.2 * v, 0, p);
        this.tone('triangle', 660, 1320, 0.12, 0.14 * v, 0.08, p);
        break;
      case 'repair':
        this.tone('sine', 523, 523, 0.1, 0.18 * v, 0, p);
        this.tone('sine', 659, 659, 0.1, 0.18 * v, 0.09, p);
        this.tone('sine', 784, 784, 0.16, 0.18 * v, 0.18, p);
        break;
      case 'beep':
        this.tone('square', 440, 440, 0.14, 0.22 * v);
        break;
      case 'go':
        this.tone('square', 880, 880, 0.5, 0.25 * v);
        this.tone('square', 1320, 1320, 0.5, 0.1 * v);
        break;
      case 'lap':
        this.tone('triangle', 660, 660, 0.12, 0.22 * v);
        this.tone('triangle', 990, 990, 0.25, 0.22 * v, 0.1);
        break;
      case 'finish':
        [523, 659, 784, 1046, 784, 1046].forEach((f, i) => this.tone('square', f, f, i === 5 ? 0.5 : 0.13, 0.16 * v, i * 0.13));
        break;
      case 'spin':
        this.tone('sawtooth', 520, 190, 0.55, 0.09 * v, 0, p);
        break;
      case 'move':
        this.tone('square', 620, 620, 0.04, 0.07 * v);
        break;
      case 'select':
        this.tone('square', 800, 1200, 0.09, 0.1 * v);
        break;
      case 'buy':
        this.tone('square', 784, 784, 0.07, 0.12 * v);
        this.tone('square', 1046, 1046, 0.07, 0.12 * v, 0.07);
        this.tone('square', 1568, 1568, 0.16, 0.12 * v, 0.14);
        break;
      case 'error':
        this.tone('square', 170, 150, 0.16, 0.14 * v);
        break;
    }
  }

  /* ------------------------------------------------------------ engine / skid */

  /** speed is 0..1 of top speed; throttle 0..1. Call every frame while racing. */
  setEngine(speed: number, throttle: number, active: boolean): void {
    const ctx = this.ctx;
    if (!ctx) return;
    if (!this.engine) {
      if (!active) return;
      const o1 = ctx.createOscillator();
      o1.type = 'sawtooth';
      const o2 = ctx.createOscillator();
      o2.type = 'square';
      o2.detune.value = 9;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.value = 2;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      o1.connect(filter);
      o2.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxBus);
      o1.start();
      o2.start();
      this.engine = { o1, o2, filter, gain };
    }
    const e = this.engine;
    const t = ctx.currentTime;
    const gears = 5;
    const ratio = Math.min(gears - 0.001, speed * gears * 1.05);
    const gear = Math.floor(ratio);
    const rpm = 0.28 + 0.72 * (ratio - gear);
    const freq = 34 + 120 * rpm + gear * 4;
    e.o1.frequency.setTargetAtTime(freq, t, 0.04);
    e.o2.frequency.setTargetAtTime(freq * 0.5, t, 0.04);
    e.filter.frequency.setTargetAtTime(420 + 2000 * rpm * (0.35 + 0.65 * throttle), t, 0.05);
    const on = active && this.sound;
    e.gain.gain.setTargetAtTime(on ? 0.035 + 0.05 * throttle : 0, t, 0.08);
  }

  setSkid(level: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    if (!this.skid) {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 1300;
      f.Q.value = 1.5;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(f);
      f.connect(gain);
      gain.connect(this.sfxBus);
      src.start();
      this.skid = { gain };
    }
    this.skid.gain.gain.setTargetAtTime(this.sound ? Math.min(1, level) * 0.07 : 0, ctx.currentTime, 0.05);
  }

  silenceLoops(): void {
    this.setEngine(0, 0, false);
    this.setSkid(0);
  }

  /* ------------------------------------------------------------------- music */

  startMusic(kind: MusicKind): void {
    this.musicKind = kind;
    if (!this.ctx || !this.music) return;
    this.stopMusicTimer();
    this.nextStep = this.ctx.currentTime + 0.1;
    this.stepIndex = 0;
    this.musicTimer = window.setInterval(() => this.pumpMusic(), 60);
  }

  stopMusic(): void {
    this.musicKind = null;
    this.stopMusicTimer();
  }

  private stopMusicTimer(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  private pumpMusic(): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicKind) return;
    const bpm = this.musicKind === 'race' ? 142 : 96;
    const stepDur = 60 / bpm / 4;
    while (this.nextStep < ctx.currentTime + 0.3) {
      this.playStep(this.stepIndex, this.nextStep - ctx.currentTime, this.musicKind);
      this.nextStep += stepDur;
      this.stepIndex++;
    }
  }

  private playStep(step: number, delay: number, kind: MusicKind): void {
    const chords = kind === 'race' ? RACE_CHORDS : MENU_CHORDS;
    const bar = Math.floor(step / 16) % chords.length;
    const s = step % 16;
    const chord = chords[bar]!;
    const bus = this.musicBus;
    const d = Math.max(0, delay);

    if (kind === 'race') {
      if (s % 4 === 0) {
        this.tone('sine', 150, 45, 0.16, 0.9, d, 0, bus);
      }
      if (s === 4 || s === 12) this.burst(0.1, 0.35, 'highpass', 2500, 1800, d, 0, bus);
      if (s % 2 === 0) this.burst(0.03, 0.09, 'highpass', 7000, 6000, d, 0, bus);
      if (s % 2 === 0) this.tone('sawtooth', mtof(chord.root - 12 + (s % 4 === 2 ? 12 : 0)), mtof(chord.root - 12 + (s % 4 === 2 ? 12 : 0)), 0.11, 0.35, d, 0, bus);
      const arp = [0, 1, 2, 3, 2, 1, 2, 3][s % 8]!;
      this.tone('square', mtof(chord.root + 12 + chord.tones[arp]!), mtof(chord.root + 12 + chord.tones[arp]!), 0.1, 0.16, d, 0, bus);
    } else {
      if (s % 8 === 0) this.tone('triangle', mtof(chord.root - 12), mtof(chord.root - 12), 0.6, 0.5, d, 0, bus);
      if (s % 4 === 0) {
        const arp = [0, 1, 2, 3][(s / 4) % 4]!;
        this.tone('square', mtof(chord.root + 12 + chord.tones[arp]!), mtof(chord.root + 12 + chord.tones[arp]!), 0.3, 0.12, d, 0, bus);
      }
      if (s === 8) this.burst(0.08, 0.15, 'highpass', 3000, 2000, d, 0, bus);
    }
  }
}
