/**
 * Space Shooter sound: every effect and the background music are synthesised with the Web Audio
 * API (no audio files to download or lose). The audio context is created only after the first
 * user gesture (browsers block autoplay anyway), and nothing plays until then.
 */
import type { SpaceFx } from "@pkg/shared";

export interface SoundSettings {
  muted: boolean;
  /** 0..1 */
  music: number;
  sfx: number;
}

export const DEFAULT_SOUND: SoundSettings = { muted: false, music: 0.5, sfx: 0.7 };

type Ctor = typeof AudioContext;

/** A minor-ish progression (Am – F – C – G) for the ambient pad and arpeggio. */
const CHORDS = [
  [57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62],
];
const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

export class SpaceAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private settings: SoundSettings = DEFAULT_SOUND;
  private musicTimer: ReturnType<typeof setInterval> | null = null;
  private pad: { oscs: OscillatorNode[]; gain: GainNode } | null = null;
  private step = 0;
  private nextNote = 0;
  private lastPlayed = new Map<string, number>();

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
      this.master = ctx.createGain();
      this.master.connect(ctx.destination);
      this.sfxGain = ctx.createGain();
      this.sfxGain.connect(this.master);
      this.musicGain = ctx.createGain();
      this.musicGain.connect(this.master);
      const len = ctx.sampleRate;
      this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.apply();
    } catch {
      this.ctx = null;
    }
  }

  setSettings(s: SoundSettings) {
    this.settings = s;
    this.apply();
  }

  private apply() {
    if (!this.ctx || !this.master || !this.sfxGain || !this.musicGain) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.settings.muted ? 0 : 0.9, t, 0.05);
    this.sfxGain.gain.setTargetAtTime(this.settings.sfx * 0.6, t, 0.05);
    this.musicGain.gain.setTargetAtTime(this.settings.music * 0.35, t, 0.2);
  }

  /** Plays the sounds for a batch of engine effects (rate-limited per kind). */
  play(fx: readonly SpaceFx[]) {
    if (!this.ctx || this.settings.muted) return;
    for (const f of fx) {
      switch (f.type) {
        case "shot": this.throttle(`shot-${f.weapon}`, 70, () => this.shot(f.weapon)); break;
        case "enemyShot": this.throttle("enemyShot", 140, () => this.tone("triangle", 520, 260, 0.08, 0.08)); break;
        case "explosion": this.throttle("explosion", 45, () => this.boom(f.size > 25 ? 0.45 : 0.25, f.size > 25 ? 600 : 1400, 0.5)); break;
        case "playerHit": this.boom(0.3, 400, 0.8); this.tone("sawtooth", 160, 60, 0.25, 0.35); break;
        case "shieldHit": this.throttle("shield", 80, () => this.tone("sine", 900, 1400, 0.12, 0.2)); break;
        case "lifeLost": this.boom(0.8, 300, 1); this.tone("sawtooth", 300, 50, 0.7, 0.4); break;
        case "pickup": this.arp([72, 76, 79, 84], 0.06, "square", 0.18); break;
        case "bomb": this.boom(1.2, 250, 1.4); this.tone("sine", 80, 30, 1, 0.8); break;
        case "bossWarning": this.siren(); break;
        case "bossSpawn": this.tone("sawtooth", 55, 110, 1.2, 0.35); break;
        case "bossDefeated": this.boom(1.2, 500, 1.2); this.arp([60, 64, 67, 72, 76, 79, 84], 0.09, "triangle", 0.3); break;
        case "waveComplete": this.arp([67, 72, 76], 0.08, "triangle", 0.22); break;
        case "levelUp": this.arp([60, 67, 72, 79], 0.1, "square", 0.18); break;
        case "gameOver": this.boom(1.4, 300, 1.2); this.arp([64, 60, 57, 52, 45], 0.18, "triangle", 0.3); break;
        default: break;
      }
    }
  }

  startMusic() {
    if (!this.ctx || !this.musicGain || this.musicTimer) return;
    this.nextNote = this.ctx.currentTime + 0.05;
    this.musicTimer = setInterval(() => this.scheduleMusic(), 100);
    this.scheduleMusic();
  }

  stopMusic() {
    if (this.musicTimer) clearInterval(this.musicTimer);
    this.musicTimer = null;
    if (this.pad && this.ctx) {
      const t = this.ctx.currentTime;
      this.pad.gain.gain.setTargetAtTime(0, t, 0.3);
      const oscs = this.pad.oscs;
      setTimeout(() => oscs.forEach((o) => { try { o.stop(); } catch { /* already stopped */ } }), 1500);
    }
    this.pad = null;
  }

  dispose() {
    this.stopMusic();
    void this.ctx?.close().catch(() => undefined);
    this.ctx = null;
  }

  // --- synthesis ---

  private throttle(key: string, ms: number, fn: () => void) {
    const now = performance.now();
    if (now - (this.lastPlayed.get(key) ?? 0) < ms) return;
    this.lastPlayed.set(key, now);
    fn();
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

  private shot(weapon: string) {
    const f: Record<string, [OscillatorType, number, number, number]> = {
      laser: ["square", 1400, 500, 0.07], double: ["square", 1200, 450, 0.07], triple: ["square", 1000, 380, 0.08],
      spread: ["sawtooth", 900, 300, 0.07], plasma: ["sawtooth", 300, 90, 0.22], missile: ["triangle", 220, 600, 0.18],
      beam: ["sawtooth", 180, 900, 0.35],
    };
    const [type, a, b, d] = f[weapon] ?? f.laser!;
    this.tone(type, a, b, d, 0.07);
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

  private siren() {
    for (let i = 0; i < 4; i++) this.tone("square", i % 2 ? 440 : 660, i % 2 ? 440 : 660, 0.28, 0.12, i * 0.3);
  }

  private scheduleMusic() {
    const ctx = this.ctx;
    if (!ctx || !this.musicGain) return;
    const stepDur = 0.25;
    while (this.nextNote < ctx.currentTime + 0.4) {
      const bar = Math.floor(this.step / 16) % CHORDS.length;
      const chord = CHORDS[bar]!;
      if (this.step % 16 === 0) this.padChord(chord, this.nextNote, stepDur * 16);
      // Arpeggio: chord tones over two octaves, softly.
      const pattern = [0, 1, 2, 1, 0, 2, 1, 2];
      const note = chord[pattern[this.step % 8]!]! + 12 + (this.step % 16 >= 8 ? 12 : 0);
      this.note(note, this.nextNote, stepDur * 0.9, this.step % 4 === 0 ? 0.07 : 0.04, "triangle");
      if (this.step % 4 === 0) this.note(chord[0]! - 12, this.nextNote, stepDur * 1.6, 0.1, "sine");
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
    g.gain.linearRampToValueAtTime(vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.musicGain!);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private padChord(chord: number[], t: number, dur: number) {
    const ctx = this.ctx!;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 700;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.06, t + 1);
    g.gain.setValueAtTime(0.06, t + dur - 1);
    g.gain.linearRampToValueAtTime(0, t + dur + 0.5);
    filter.connect(g).connect(this.musicGain!);
    const oscs = chord.flatMap((n) => [-6, 6].map((detune) => {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = midi(n);
      o.detune.value = detune;
      o.connect(filter);
      o.start(t);
      o.stop(t + dur + 0.6);
      return o;
    }));
    this.pad = { oscs, gain: g };
  }
}
