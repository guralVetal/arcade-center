/**
 * Tennis Breakout AudioManager.
 *
 * Every sound effect and the background music are synthesised with the Web Audio API, so the
 * game ships no audio files (and no third-party licences). Real recordings can be plugged in
 * later through `SOUND_FILES`: a listed file is fetched and decoded once the audio is unlocked
 * and then replaces the synthesised version of that sound.
 *
 * Browsers block audio until the user interacts with the page, so the AudioContext is created
 * on the first gesture (`unlock`) and nothing plays before that. Effects and music have their
 * own gain nodes (on/off + volume each); music is scheduled ahead in small steps and never
 * interrupts effects. `dispose` stops everything and closes the context.
 */
import type { TbBonus, TbFx } from "@pkg/shared";

export interface SoundSettings {
  sfxOn: boolean;
  musicOn: boolean;
  /** 0..1 */
  sfxVolume: number;
  musicVolume: number;
}

export const DEFAULT_SOUND: SoundSettings = { sfxOn: true, musicOn: true, sfxVolume: 0.7, musicVolume: 0.45 };

/** Every distinct sound the game makes. */
export type SoundId =
  | "racketHit" | "wallHit" | "brickHit" | "brickBreak" | "strongBreak" | "steelHit" | "explosion"
  | "bonusCollect" | "bonusActivate" | "bonusHarmful" | "bonusExpire" | "lifeLost" | "extraLife" | "launch"
  | "levelComplete" | "gameOver" | "victory" | "newRecord" | "combo" | "laser" | "shieldSave" | "mystery";

/**
 * Optional recorded sounds (URLs relative to the site root), e.g. `racketHit: "/sounds/tb/hit.ogg"`.
 * Only add files whose licence allows it; anything not listed is synthesised.
 */
export const SOUND_FILES: Partial<Record<SoundId, string>> = {};

type Ctor = typeof AudioContext;

const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

/** Upbeat I–vi–IV–V loop in C major (match-day feel), 8th-note steps. */
const CHORDS = [[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]];
const BPM = 124;

const HARMFUL: ReadonlySet<TbBonus> = new Set(["small", "fast"]);

export class TennisAudio {
  private ctx: AudioContext | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private samples = new Map<SoundId, AudioBuffer>();
  private settings: SoundSettings = DEFAULT_SOUND;
  private musicTimer: ReturnType<typeof setInterval> | null = null;
  private step = 0;
  private nextNote = 0;
  private lastPlayed = new Map<string, number>();

  get unlocked(): boolean {
    return this.ctx !== null;
  }

  /** Call from a user gesture (click / key / touch). Safe to call repeatedly. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume();
      return;
    }
    const AC: Ctor | undefined = window.AudioContext ?? (window as unknown as { webkitAudioContext?: Ctor }).webkitAudioContext;
    if (!AC) return;
    try {
      const ctx = new AC();
      this.ctx = ctx;
      this.sfxGain = ctx.createGain();
      this.sfxGain.connect(ctx.destination);
      this.musicGain = ctx.createGain();
      this.musicGain.connect(ctx.destination);
      const len = ctx.sampleRate;
      this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.apply();
      void this.loadSamples();
    } catch {
      this.ctx = null;
    }
  }

  setSettings(s: SoundSettings) {
    this.settings = s;
    this.apply();
    if (!s.musicOn) this.stopMusic();
  }

  private apply() {
    if (!this.ctx || !this.sfxGain || !this.musicGain) return;
    const t = this.ctx.currentTime;
    this.sfxGain.gain.setTargetAtTime(this.settings.sfxOn ? this.settings.sfxVolume * 0.7 : 0, t, 0.03);
    this.musicGain.gain.setTargetAtTime(this.settings.musicOn ? this.settings.musicVolume * 0.3 : 0, t, 0.15);
  }

  private async loadSamples() {
    const ctx = this.ctx;
    if (!ctx) return;
    await Promise.all((Object.entries(SOUND_FILES) as [SoundId, string][]).map(async ([id, url]) => {
      try {
        const res = await fetch(url);
        if (!res.ok) return;
        this.samples.set(id, await ctx.decodeAudioData(await res.arrayBuffer()));
      } catch {
        // Missing or undecodable file: the synthesised sound stays.
      }
    }));
  }

  /** Plays the sounds for a batch of engine effects (rate-limited per kind). */
  play(fx: readonly TbFx[]) {
    if (!this.ctx || !this.settings.sfxOn) return;
    for (const f of fx) {
      switch (f.type) {
        case "racketHit": this.throttle("racketHit", 40, () => this.sound("racketHit", f.power)); break;
        case "wallHit": this.throttle("wallHit", 50, () => this.sound("wallHit")); break;
        case "brickHit": this.throttle("brickHit", 30, () => this.sound("brickHit")); break;
        case "steelHit": this.throttle("steelHit", 60, () => this.sound("steelHit")); break;
        case "brickBreak": this.throttle(f.strong ? "strongBreak" : "brickBreak", 35, () => this.sound(f.strong ? "strongBreak" : "brickBreak")); break;
        case "explosion": this.throttle("explosion", 70, () => this.sound("explosion")); break;
        case "combo": this.sound("combo", f.multiplier); break;
        case "bonusCollect": this.sound("bonusCollect"); break;
        case "bonusActivate":
          if (f.kind === "life") break; // "extraLife" has its own jingle
          this.sound(HARMFUL.has(f.kind) ? "bonusHarmful" : "bonusActivate");
          break;
        case "bonusExpire": this.throttle("bonusExpire", 120, () => this.sound("bonusExpire")); break;
        case "extraLife": this.sound("extraLife"); break;
        case "lifeLost": this.sound("lifeLost"); break;
        case "launch": this.throttle("launch", 100, () => this.sound("launch")); break;
        case "laser": this.throttle("laser", 60, () => this.sound("laser")); break;
        case "shieldSave": this.sound("shieldSave"); break;
        case "mystery": this.sound("mystery"); break;
        case "levelComplete": this.sound("levelComplete"); break;
        case "victory": this.sound("victory"); break;
        case "gameOver": this.sound("gameOver"); break;
        default: break;
      }
    }
  }

  /** A personal best was beaten (decided by the page, after the game). */
  newRecord() {
    if (this.ctx && this.settings.sfxOn) this.sound("newRecord");
  }

  startMusic() {
    if (!this.ctx || !this.musicGain || this.musicTimer || !this.settings.musicOn) return;
    this.nextNote = this.ctx.currentTime + 0.05;
    this.musicTimer = setInterval(() => this.scheduleMusic(), 100);
    this.scheduleMusic();
  }

  stopMusic() {
    if (this.musicTimer) clearInterval(this.musicTimer);
    this.musicTimer = null;
  }

  dispose() {
    this.stopMusic();
    void this.ctx?.close().catch(() => undefined);
    this.ctx = null;
    this.samples.clear();
  }

  // --- sound design ---

  private sound(id: SoundId, param = 0) {
    const sample = this.samples.get(id);
    if (sample) { this.sample(sample); return; }
    switch (id) {
      case "racketHit":
        // Hollow "thock" of the strings + a short felt scuff; harder (edge) hits sound higher.
        this.tone("triangle", 360 + param * 140, 140, 0.09, 0.5);
        this.noiseHit(0.05, 2200, "bandpass", 0.35);
        break;
      case "wallHit": this.tone("square", 760, 620, 0.035, 0.12); break;
      case "brickHit": this.tone("triangle", 1250, 1180, 0.09, 0.28); this.tone("sine", 2500, 2400, 0.05, 0.08); break;
      case "brickBreak": this.noiseHit(0.12, 3200, "highpass", 0.4); this.tone("square", 640, 320, 0.08, 0.12); break;
      case "strongBreak": this.noiseHit(0.22, 1400, "lowpass", 0.7); this.tone("sawtooth", 220, 80, 0.2, 0.22); break;
      case "steelHit":
        this.tone("square", 1820, 1790, 0.25, 0.07);
        this.tone("square", 2430, 2400, 0.2, 0.05);
        this.tone("triangle", 610, 600, 0.3, 0.12);
        break;
      case "explosion": this.boom(0.7, 900, 1.1); this.tone("sine", 90, 35, 0.5, 0.5); break;
      case "combo": this.tone("square", midi(72 + param * 2), midi(79 + param * 2), 0.12, 0.12); break;
      case "bonusCollect": this.arp([76, 81], 0.04, "sine", 0.35); break;
      case "bonusActivate": this.arp([72, 76, 79, 84], 0.06, "triangle", 0.3); break;
      case "bonusHarmful": this.arp([67, 63, 60], 0.08, "sawtooth", 0.18); break;
      case "bonusExpire": this.tone("sine", 700, 350, 0.18, 0.16); break;
      case "extraLife": this.arp([72, 76, 79, 84, 88], 0.07, "square", 0.18); break;
      case "lifeLost": this.tone("sawtooth", 420, 70, 0.7, 0.3); this.boom(0.4, 500, 0.5); break;
      case "launch": this.noiseSweep(0.18, 600, 3000, 0.3); this.tone("triangle", 220, 520, 0.12, 0.2); break;
      case "laser": this.tone("square", 1500, 280, 0.09, 0.08); break;
      case "shieldSave": this.tone("sine", 600, 1300, 0.2, 0.3); this.tone("sine", 900, 1950, 0.2, 0.12); break;
      case "mystery": for (let i = 0; i < 4; i++) this.tone("sine", 500 + i * 220, 900 + i * 220, 0.08, 0.15, i * 0.05); break;
      case "levelComplete": this.arp([67, 72, 76, 79, 84], 0.09, "triangle", 0.35); break;
      case "victory":
        this.arp([60, 64, 67, 72, 67, 72, 76, 84], 0.12, "square", 0.22);
        this.arp([48, 55, 60], 0.32, "triangle", 0.3);
        break;
      case "gameOver": this.arp([67, 63, 60, 55, 48], 0.2, "triangle", 0.35); this.boom(1, 300, 0.5); break;
      case "newRecord": this.arp([84, 88, 91, 96, 91, 96], 0.07, "sine", 0.3); break;
      default: break;
    }
  }

  private throttle(key: string, ms: number, fn: () => void) {
    const now = performance.now();
    if (now - (this.lastPlayed.get(key) ?? -1e9) < ms) return;
    this.lastPlayed.set(key, now);
    fn();
  }

  private sample(buffer: AudioBuffer) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(this.sfxGain!);
    src.start();
  }

  private tone(type: OscillatorType, from: number, to: number, dur: number, vol: number, at = 0) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + at;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.sfxGain!);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private noiseHit(dur: number, freq: number, type: BiquadFilterType, vol: number) {
    const ctx = this.ctx!;
    if (!this.noise) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter).connect(g).connect(this.sfxGain!);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  private noiseSweep(dur: number, from: number, to: number, vol: number) {
    const ctx = this.ctx!;
    if (!this.noise) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.value = 4;
    filter.frequency.setValueAtTime(from, t);
    filter.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(vol, t + dur * 0.4);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter).connect(g).connect(this.sfxGain!);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  private boom(dur: number, cutoff: number, vol: number) {
    const ctx = this.ctx!;
    if (!this.noise) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(cutoff, t);
    filter.frequency.exponentialRampToValueAtTime(60, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol * 0.5, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter).connect(g).connect(this.sfxGain!);
    src.start(t);
    src.stop(t + dur + 0.05);
  }

  private arp(notes: number[], gap: number, type: OscillatorType, vol: number) {
    notes.forEach((n, i) => this.tone(type, midi(n), midi(n) * 1.01, gap * 1.8, vol * 0.5, i * gap));
  }

  // --- music ---

  private scheduleMusic() {
    const ctx = this.ctx;
    if (!ctx || !this.musicGain) return;
    const stepDur = 60 / BPM / 2;
    while (this.nextNote < ctx.currentTime + 0.4) {
      const t = this.nextNote;
      const bar = Math.floor(this.step / 8) % CHORDS.length;
      const chord = CHORDS[bar]!;
      const beat = this.step % 8;
      // Bass on the beats, walking up to the next chord on the last eighth.
      if (beat % 2 === 0) this.note(chord[0]! - 24 + (beat === 6 ? 7 : 0), t, stepDur * 1.6, 0.22, "triangle");
      // Off-beat chord stabs.
      if (beat % 2 === 1) for (const n of chord) this.note(n, t, stepDur * 0.7, 0.045, "square");
      // Lead: a bouncy two-bar motif over the chord tones.
      const motif = [0, -1, 2, 1, -1, 2, 1, 0];
      const pick = motif[(this.step + Math.floor(this.step / 16) * 3) % 8]!;
      if (pick >= 0) this.note(chord[pick]! + 12, t, stepDur * 0.9, 0.06, "triangle");
      // Hi-hat every eighth, louder on the off-beats; a "pock" (like a ball) every bar.
      this.hat(t, beat % 2 ? 0.06 : 0.03);
      if (beat === 0) this.note(84, t, 0.05, 0.05, "sine");
      this.nextNote += stepDur;
      this.step++;
    }
  }

  private note(n: number, t: number, dur: number, vol: number, type: OscillatorType) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(midi(n), t);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.musicGain!);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private hat(t: number, vol: number) {
    const ctx = this.ctx!;
    if (!this.noise) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.value = 7000;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
    src.connect(filter).connect(g).connect(this.musicGain!);
    src.start(t, Math.random() * 0.5);
    src.stop(t + 0.05);
  }
}
