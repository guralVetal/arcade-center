/**
 * Sudoku AudioManager — quiet, unobtrusive sounds for a game that needs concentration.
 *
 * Everything is synthesised with the Web Audio API (no audio files, nothing to license). Uses the
 * Arcade's shared sound settings shape (effects / music on-off + volume each, same panel as the
 * other games). The AudioContext is created on the first user gesture (`unlock`), as browsers
 * require. The optional background music is a slow, soft pad of four chords.
 */
import type { SoundSettings } from "../dot-hunter/audio.js";

export type { SoundSettings };
export const DEFAULT_SUDOKU_SOUND: SoundSettings = { sfxOn: true, musicOn: false, sfxVolume: 0.5, musicVolume: 0.25 };

export type SudokuSound =
  | "select" | "place" | "correct" | "error" | "erase" | "note" | "hint" | "undo" | "complete" | "record" | "levelUp" | "lost";

type Ctor = typeof AudioContext;
const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

/** Pad chords (Cmaj7 – Am7 – Fmaj7 – G6), one every 8 s. */
const PAD = [[48, 55, 59, 64], [45, 52, 55, 60], [41, 48, 52, 57], [43, 50, 55, 59]];
const PAD_SECONDS = 8;

export class SudokuAudio {
  private ctx: AudioContext | null = null;
  private sfx: GainNode | null = null;
  private music: GainNode | null = null;
  private settings: SoundSettings = DEFAULT_SUDOKU_SOUND;
  private musicTimer: ReturnType<typeof setInterval> | null = null;
  private padStep = 0;
  private nextPad = 0;
  private playing = false;
  private lastSelect = 0;

  /** Creates the AudioContext — call from a user gesture. */
  unlock(): void {
    if (this.ctx) { void this.ctx.resume?.(); return; }
    const AC: Ctor | undefined = typeof window === "undefined" ? undefined
      : window.AudioContext ?? (window as unknown as { webkitAudioContext?: Ctor }).webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
      this.sfx = this.ctx.createGain();
      this.music = this.ctx.createGain();
      this.sfx.connect(this.ctx.destination);
      this.music.connect(this.ctx.destination);
      this.applyVolumes();
      this.syncMusic();
    } catch {
      this.ctx = null;
    }
  }

  setSettings(s: SoundSettings): void {
    this.settings = s;
    this.applyVolumes();
    this.syncMusic();
  }

  /** Music plays only while a game is running (and music is on). */
  setPlaying(on: boolean): void {
    this.playing = on;
    this.syncMusic();
  }

  dispose(): void {
    if (this.musicTimer) clearInterval(this.musicTimer);
    this.musicTimer = null;
    void this.ctx?.close?.();
    this.ctx = null;
  }

  play(id: SudokuSound): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfx || !this.settings.sfxOn) return;
    const t = ctx.currentTime + 0.005;
    switch (id) {
      case "select": {
        // Very soft tick, rate-limited so arrow-key scrolling doesn't rattle.
        if (t - this.lastSelect < 0.06) return;
        this.lastSelect = t;
        this.tone(1320, t, 0.025, 0.05, "sine");
        return;
      }
      case "place": this.tone(660, t, 0.07, 0.12, "triangle"); return;
      case "note": this.tone(990, t, 0.04, 0.06, "sine"); return;
      case "correct": this.tone(660, t, 0.06, 0.1, "triangle"); this.tone(880, t + 0.06, 0.09, 0.1, "triangle"); return;
      case "error": this.tone(196, t, 0.18, 0.14, "sine", 165); return;
      case "erase": this.tone(520, t, 0.08, 0.08, "sine", 330); return;
      case "undo": this.tone(740, t, 0.07, 0.08, "sine", 560); return;
      case "hint": [784, 988, 1175].forEach((f, i) => this.tone(f, t + i * 0.07, 0.18, 0.09, "sine")); return;
      case "lost": [392, 330, 262].forEach((f, i) => this.tone(f, t + i * 0.16, 0.3, 0.1, "triangle")); return;
      case "complete": [60, 64, 67, 72, 76].forEach((n, i) => this.tone(midi(n), t + i * 0.11, 0.45, 0.12, "triangle")); return;
      case "record": [72, 76, 79, 84].forEach((n, i) => this.tone(midi(n), t + i * 0.09, 0.35, 0.11, "sine")); return;
      case "levelUp": [67, 71, 74, 79, 83].forEach((n, i) => this.tone(midi(n), t + i * 0.08, 0.3, 0.11, "square")); return;
    }
  }

  private applyVolumes(): void {
    if (!this.ctx || !this.sfx || !this.music) return;
    const now = this.ctx.currentTime;
    this.sfx.gain.setTargetAtTime(this.settings.sfxOn ? this.settings.sfxVolume : 0, now, 0.02);
    this.music.gain.setTargetAtTime(this.settings.musicOn ? this.settings.musicVolume * 0.5 : 0, now, 0.3);
  }

  private syncMusic(): void {
    const want = !!this.ctx && this.settings.musicOn && this.playing;
    if (want && !this.musicTimer) {
      this.nextPad = this.ctx!.currentTime + 0.1;
      this.musicTimer = setInterval(() => this.schedulePad(), 500);
      this.schedulePad();
    } else if (!want && this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  private schedulePad(): void {
    const ctx = this.ctx;
    if (!ctx || !this.music) return;
    while (this.nextPad < ctx.currentTime + 1) {
      const chord = PAD[this.padStep % PAD.length]!;
      for (const n of chord) this.pad(midi(n), this.nextPad, PAD_SECONDS + 1.5);
      this.padStep++;
      this.nextPad += PAD_SECONDS;
    }
  }

  private pad(freq: number, at: number, dur: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(0.06, at + 2.5);
    g.gain.linearRampToValueAtTime(0.0001, at + dur);
    osc.connect(g).connect(this.music!);
    osc.start(at);
    osc.stop(at + dur + 0.1);
  }

  private tone(freq: number, at: number, dur: number, vol: number, type: OscillatorType, slideTo?: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, at + dur);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    osc.connect(g).connect(this.sfx!);
    osc.start(at);
    osc.stop(at + dur + 0.05);
  }
}
