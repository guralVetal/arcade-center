/**
 * DotHunter AudioManager.
 *
 * Every effect and both music loops are synthesised with the Web Audio API from original
 * patterns written for this game — no audio files, no third-party melodies. Recorded sounds can
 * still be plugged in through `SOUND_FILES` (only with a licence that allows it).
 *
 * Browsers block audio until the user interacts with the page, so the AudioContext is created on
 * the first gesture (`unlock`). Effects and music have separate gain nodes (on/off + volume each).
 * Rapid dot pickups are rate-limited and alternate between two soft blips, so a fast run never
 * stacks dozens of identical sounds. Music is scheduled a little ahead in small steps and loops
 * seamlessly; `setMusic` switches between the maze loop and the frightened loop.
 */
import type { DhFx } from "@pkg/shared";

export interface SoundSettings {
  sfxOn: boolean;
  musicOn: boolean;
  /** 0..1 */
  sfxVolume: number;
  musicVolume: number;
}

export const DEFAULT_SOUND: SoundSettings = { sfxOn: true, musicOn: true, sfxVolume: 0.7, musicVolume: 0.4 };

export type SoundId =
  | "dotA" | "dotB" | "pellet" | "ghostEaten" | "death" | "bonusSpawn" | "bonusEaten" | "bonusExpire"
  | "levelComplete" | "gameOver" | "newRecord" | "levelStart" | "start" | "extraLife" | "victory" | "frightEnd";

/** Optional recorded sounds, e.g. `pellet: "/sounds/dot-hunter/pellet.ogg"`. Anything not listed is synthesised. */
export const SOUND_FILES: Partial<Record<SoundId, string>> = {};

export type MusicTrack = "off" | "maze" | "fright";

type Ctor = typeof AudioContext;
const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

/** Maze loop: i–VI–III–VII in A minor, 16th-note steps (original pattern). */
const MAZE_CHORDS = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]];
const MAZE_BPM = 128;
/** Arpeggio order over the chord tones (−1 = rest), two bars per pass. */
const ARP = [0, 1, 2, 1, 0, 2, -1, 2, 1, 0, 2, 1, 0, -1, 2, 1];

export class DotHunterAudio {
  private ctx: AudioContext | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private samples = new Map<SoundId, AudioBuffer>();
  private settings: SoundSettings = DEFAULT_SOUND;
  private track: MusicTrack = "off";
  private musicTimer: ReturnType<typeof setInterval> | null = null;
  private step = 0;
  private nextNote = 0;
  private lastPlayed = new Map<string, number>();
  private dotFlip = false;

  get unlocked(): boolean {
    return this.ctx !== null;
  }

  get currentTrack(): MusicTrack {
    return this.track;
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
    if (!s.musicOn) this.setMusic("off");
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

  /** Plays the sounds for a batch of engine effects. */
  play(fx: readonly DhFx[]) {
    if (!this.ctx || !this.settings.sfxOn) return;
    for (const f of fx) {
      switch (f.type) {
        case "dot":
          this.throttle("dot", 65, () => {
            this.dotFlip = !this.dotFlip;
            this.sound(this.dotFlip ? "dotA" : "dotB");
          });
          break;
        case "pellet": this.sound("pellet"); break;
        case "ghostEaten": this.sound("ghostEaten", f.chain); break;
        case "death": this.sound("death"); break;
        case "bonusSpawn": this.sound("bonusSpawn"); break;
        case "bonusEaten": this.sound("bonusEaten"); break;
        case "bonusExpire": this.sound("bonusExpire"); break;
        case "frightEnd": this.throttle("frightEnd", 300, () => this.sound("frightEnd")); break;
        case "extraLife": this.sound("extraLife"); break;
        case "start": this.sound("start"); break;
        case "levelStart": this.sound("levelStart"); break;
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

  /** Switches the background loop; the same track keeps playing without a restart. */
  setMusic(track: MusicTrack) {
    const next: MusicTrack = this.settings.musicOn && this.ctx ? track : "off";
    if (next === this.track) return;
    this.track = next;
    if (next === "off") {
      if (this.musicTimer) clearInterval(this.musicTimer);
      this.musicTimer = null;
      return;
    }
    this.step = 0;
    if (!this.musicTimer && this.ctx) {
      this.nextNote = this.ctx.currentTime + 0.05;
      this.musicTimer = setInterval(() => this.scheduleMusic(), 100);
      this.scheduleMusic();
    }
  }

  dispose() {
    this.setMusic("off");
    void this.ctx?.close().catch(() => undefined);
    this.ctx = null;
    this.track = "off";
    this.samples.clear();
  }

  // --- sound design ---

  private sound(id: SoundId, param = 0) {
    const sample = this.samples.get(id);
    if (sample) { this.sample(sample); return; }
    switch (id) {
      case "dotA": this.tone("triangle", 520, 760, 0.05, 0.22); break;
      case "dotB": this.tone("triangle", 760, 520, 0.05, 0.22); break;
      case "pellet":
        this.tone("square", 180, 900, 0.25, 0.18);
        this.tone("sine", 360, 1800, 0.25, 0.15);
        break;
      case "ghostEaten":
        // Higher with every ghost in the chain.
        this.arp([72 + param * 3, 79 + param * 3, 84 + param * 3], 0.045, "square", 0.3);
        this.tone("sine", 1400, 300, 0.25, 0.15, 0.12);
        break;
      case "death":
        for (let i = 0; i < 6; i++) this.tone("square", 700 - i * 90, 500 - i * 80, 0.14, 0.18, i * 0.13);
        this.boom(0.6, 400, 0.4, 0.8);
        break;
      case "bonusSpawn": this.arp([84, 91, 96], 0.06, "sine", 0.3); break;
      case "bonusEaten": this.arp([79, 83, 86, 91, 95], 0.04, "triangle", 0.35); break;
      case "bonusExpire": this.tone("sine", 900, 300, 0.3, 0.15); break;
      case "frightEnd": this.tone("triangle", 600, 300, 0.2, 0.15); break;
      case "extraLife": this.arp([72, 76, 79, 84, 88, 91], 0.07, "square", 0.2); break;
      case "start":
        // Original intro jingle.
        this.arp([69, 72, 76, 81, 79, 76, 72, 74, 76, 69], 0.1, "square", 0.22);
        this.arp([45, 52, 45, 52, 43, 50], 0.17, "triangle", 0.35);
        break;
      case "levelStart": this.arp([64, 69, 72, 76], 0.08, "triangle", 0.3); break;
      case "levelComplete": this.arp([72, 76, 79, 84, 79, 84, 88], 0.08, "square", 0.22); break;
      case "victory":
        this.arp([60, 64, 67, 72, 76, 79, 84, 88], 0.11, "square", 0.22);
        this.arp([48, 55, 60, 67], 0.25, "triangle", 0.35);
        break;
      case "gameOver": this.arp([69, 65, 62, 57, 53, 45], 0.2, "triangle", 0.4); this.boom(1, 260, 0.4); break;
      case "newRecord": this.arp([84, 88, 91, 96, 91, 96, 100], 0.07, "sine", 0.3); break;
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
    const src = this.ctx!.createBufferSource();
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

  private boom(dur: number, cutoff: number, vol: number, at = 0) {
    const ctx = this.ctx!;
    if (!this.noise) return;
    const t = ctx.currentTime + at;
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
    if (!ctx || !this.musicGain || this.track === "off") return;
    const fright = this.track === "fright";
    const stepDur = 60 / (fright ? 150 : MAZE_BPM) / 4;
    while (this.nextNote < ctx.currentTime + 0.4) {
      const t = this.nextNote;
      if (fright) this.frightStep(t, stepDur);
      else this.mazeStep(t, stepDur);
      this.nextNote += stepDur;
      this.step++;
    }
  }

  /** Driving bass, chord arpeggio and hats; four bars per loop. */
  private mazeStep(t: number, stepDur: number) {
    const s = this.step % 64;
    const chord = MAZE_CHORDS[Math.floor(s / 16)]!;
    const beat = s % 16;
    if (beat % 4 === 0) this.note(chord[0]! - 24, t, stepDur * 3, 0.25, "triangle");
    if (beat % 4 === 2) this.note(chord[0]! - 12, t, stepDur * 1.5, 0.12, "triangle");
    const pick = ARP[beat]!;
    if (pick >= 0) this.note(chord[pick]! + 12, t, stepDur * 0.9, 0.05, "square");
    // A short counter-melody on the second half of every other bar.
    if (Math.floor(s / 16) % 2 === 1 && beat >= 8 && beat % 2 === 0) this.note(chord[(beat / 2) % 3]! + 24, t, stepDur * 1.6, 0.04, "triangle");
    this.hat(t, beat % 4 === 2 ? 0.05 : 0.025);
  }

  /** Nervous warble for frightened mode: a fast up-down sweep over a pulsing low note. */
  private frightStep(t: number, stepDur: number) {
    const s = this.step % 16;
    const up = s < 8 ? s : 16 - s;
    this.note(76 + up * 2, t, stepDur * 0.9, 0.06, "square");
    if (s % 4 === 0) this.note(45, t, stepDur * 2, 0.18, "triangle");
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
    filter.frequency.value = 7500;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.035);
    src.connect(filter).connect(g).connect(this.musicGain!);
    src.start(t, Math.random() * 0.5);
    src.stop(t + 0.05);
  }
}
