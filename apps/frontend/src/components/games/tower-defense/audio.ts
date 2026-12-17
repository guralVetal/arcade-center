/**
 * Tower Defense audio. Every effect and the background music are synthesised with the Web Audio
 * API (no audio files, no licences). The AudioContext is created on the first user gesture
 * (`unlock`), because browsers block autoplay. Effects and music have separate on/off + volume
 * (the same `SoundSettings` as the other Arcade games). Frequent sounds (arrows, beams) are
 * rate-limited so a big battle doesn't turn into noise.
 */
import type { TdFx } from "@pkg/shared";
import { DEFAULT_SOUND, type SoundSettings } from "../pinball/audio.js";

export { DEFAULT_SOUND, type SoundSettings };

export type TdSoundId =
  | "build" | "upgrade" | "sell" | "arrow" | "cannon" | "laser" | "tesla" | "frost" | "venom" | "explosion"
  | "kill" | "bossSpawn" | "bossKill" | "waveStart" | "waveClear" | "gold" | "baseHit" | "victory" | "defeat"
  | "ability" | "click" | "error";

/** Minimum gap between two plays of the same sound (ms). */
const MIN_GAP: Partial<Record<TdSoundId, number>> = {
  arrow: 70, laser: 90, tesla: 90, frost: 90, venom: 90, cannon: 90, explosion: 80, kill: 45, gold: 120,
};

type Ctor = typeof AudioContext;

export class TdAudio {
  private ctx: AudioContext | null = null;
  private sfx: GainNode | null = null;
  private music: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private settings: SoundSettings = DEFAULT_SOUND;
  private last = new Map<TdSoundId, number>();
  private musicTimer: ReturnType<typeof setInterval> | null = null;
  private step = 0;
  private nextNote = 0;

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
      this.sfx = ctx.createGain();
      this.sfx.connect(ctx.destination);
      this.music = ctx.createGain();
      this.music.connect(ctx.destination);
      this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      this.apply();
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
    if (!this.ctx || !this.sfx || !this.music) return;
    this.sfx.gain.value = this.settings.sfxOn ? this.settings.sfxVolume : 0;
    this.music.gain.value = this.settings.musicOn ? this.settings.musicVolume * 0.35 : 0;
  }

  dispose() {
    this.stopMusic();
    void this.ctx?.close().catch(() => undefined);
    this.ctx = null;
  }

  /** Sounds for a batch of engine effects. */
  play(fx: readonly TdFx[]) {
    for (const f of fx) {
      switch (f.kind) {
        case "shot":
          this.sound(f.attack === "arrow" ? "arrow" : f.attack === "shell" ? "cannon" : f.attack === "venom" ? "venom" : "arrow");
          break;
        case "beam": this.sound("laser"); break;
        case "chain": this.sound("tesla"); break;
        case "frost": this.sound("frost"); break;
        case "impact": if (f.attack === "shell") this.sound("explosion"); break;
        case "kill": this.sound(f.boss ? "bossKill" : "kill"); if (f.gold >= 15) this.sound("gold"); break;
        case "leak": this.sound("baseHit"); break;
        case "build": this.sound("build"); break;
        case "upgrade": this.sound("upgrade"); break;
        case "sell": this.sound("sell"); break;
        case "waveStart": this.sound("waveStart"); break;
        case "waveClear": this.sound("waveClear"); break;
        case "bossSpawn": this.sound("bossSpawn"); break;
        case "ability": this.sound(f.ability === "goldBonus" ? "gold" : f.ability === "freeze" ? "frost" : "explosion"); this.sound("ability"); break;
        case "victory": this.sound("victory"); break;
        case "defeat": this.sound("defeat"); break;
        default: break;
      }
    }
  }

  sound(id: TdSoundId) {
    const ctx = this.ctx;
    if (!ctx || !this.sfx || !this.settings.sfxOn) return;
    const nowMs = performance.now();
    const gap = MIN_GAP[id] ?? 0;
    if (gap && nowMs - (this.last.get(id) ?? -1e9) < gap) return;
    this.last.set(id, nowMs);
    const t = ctx.currentTime;
    switch (id) {
      case "arrow": this.tone("triangle", 900, 500, t, 0.06, 0.12); this.hiss(t, 0.05, 0.08, 3000); break;
      case "cannon": this.tone("sine", 140, 50, t, 0.25, 0.5); this.hiss(t, 0.15, 0.25, 600); break;
      case "explosion": this.hiss(t, 0.35, 0.4, 400); this.tone("sine", 90, 35, t, 0.3, 0.35); break;
      case "laser": this.tone("sawtooth", 1400, 900, t, 0.08, 0.07); break;
      case "tesla": this.hiss(t, 0.12, 0.2, 5000); this.tone("square", 220, 880, t, 0.1, 0.06); break;
      case "frost": this.tone("sine", 1800, 2400, t, 0.12, 0.08); this.tone("sine", 2700, 2200, t + 0.03, 0.1, 0.05); break;
      case "venom": this.tone("sine", 300, 180, t, 0.15, 0.12); break;
      case "kill": this.tone("square", 520, 260, t, 0.08, 0.08); break;
      case "gold": this.tone("triangle", 1320, 1320, t, 0.06, 0.1); this.tone("triangle", 1760, 1760, t + 0.06, 0.1, 0.1); break;
      case "build": this.tone("square", 260, 260, t, 0.06, 0.12); this.tone("square", 390, 390, t + 0.07, 0.08, 0.12); break;
      case "upgrade": [523, 659, 784, 1047].forEach((f, i) => this.tone("triangle", f, f, t + i * 0.06, 0.1, 0.13)); break;
      case "sell": this.tone("triangle", 880, 440, t, 0.15, 0.12); break;
      case "waveStart": this.tone("sawtooth", 220, 330, t, 0.35, 0.1); this.tone("sawtooth", 330, 440, t + 0.18, 0.35, 0.1); break;
      case "waveClear": [659, 784, 988].forEach((f, i) => this.tone("triangle", f, f, t + i * 0.09, 0.18, 0.14)); break;
      case "bossSpawn": this.tone("sawtooth", 110, 55, t, 0.9, 0.22); this.tone("square", 116, 58, t, 0.9, 0.12); break;
      case "bossKill": this.hiss(t, 0.6, 0.4, 500); [392, 523, 659, 784].forEach((f, i) => this.tone("triangle", f, f, t + 0.1 + i * 0.1, 0.25, 0.16)); break;
      case "baseHit": this.tone("square", 180, 90, t, 0.25, 0.22); break;
      case "ability": this.tone("sine", 600, 1200, t, 0.2, 0.08); break;
      case "victory": [523, 659, 784, 1047, 784, 1047].forEach((f, i) => this.tone("triangle", f, f, t + i * 0.13, 0.3, 0.16)); break;
      case "defeat": [392, 349, 311, 262].forEach((f, i) => this.tone("sawtooth", f, f * 0.98, t + i * 0.22, 0.35, 0.12)); break;
      case "click": this.tone("triangle", 700, 700, t, 0.03, 0.06); break;
      case "error": this.tone("square", 160, 140, t, 0.12, 0.1); break;
    }
  }

  private tone(type: OscillatorType, from: number, to: number, at: number, dur: number, vol: number, dest: AudioNode | null = this.sfx) {
    const ctx = this.ctx;
    if (!ctx || !dest) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), at + dur);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    osc.connect(g).connect(dest);
    osc.start(at);
    osc.stop(at + dur + 0.05);
  }

  private hiss(at: number, dur: number, vol: number, cutoff: number) {
    const ctx = this.ctx;
    if (!ctx || !this.sfx || !this.noise) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = cutoff;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    src.connect(filter).connect(g).connect(this.sfx);
    src.start(at);
    src.stop(at + dur + 0.05);
  }

  // --- Music: a calm medieval-ish loop (D dorian), scheduled a little ahead ----------------------

  startMusic() {
    if (!this.ctx || !this.music || this.musicTimer || !this.settings.musicOn) return;
    this.nextNote = this.ctx.currentTime + 0.1;
    this.musicTimer = setInterval(() => this.schedule(), 100);
  }

  stopMusic() {
    if (this.musicTimer) clearInterval(this.musicTimer);
    this.musicTimer = null;
  }

  private schedule() {
    const ctx = this.ctx;
    if (!ctx || !this.music) return;
    const beat = 60 / 96 / 2;
    const chords = [[50, 57, 62], [48, 55, 60], [46, 53, 58], [45, 52, 57]];
    const melody = [62, -1, 65, 64, 62, -1, 60, 62, 64, -1, 62, 60, 57, -1, 60, -1];
    const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);
    while (this.nextNote < ctx.currentTime + 0.3) {
      const s = this.step % 64;
      const chord = chords[Math.floor(s / 16)]!;
      if (s % 8 === 0) for (const n of chord) this.tone("sine", midi(n), midi(n), this.nextNote, beat * 7.5, 0.05, this.music);
      if (s % 4 === 0) this.tone("triangle", midi(chord[0]! - 12), midi(chord[0]! - 12), this.nextNote, beat * 3, 0.09, this.music);
      const m = melody[s % 16]!;
      if (m > 0 && Math.floor(s / 16) % 2 === 1) this.tone("triangle", midi(m), midi(m), this.nextNote, beat * 1.6, 0.05, this.music);
      this.nextNote += beat;
      this.step++;
    }
  }
}
