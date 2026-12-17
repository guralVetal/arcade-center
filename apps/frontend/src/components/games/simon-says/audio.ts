/**
 * Simon Says AudioManager.
 *
 * Sound is half of this game: every button has its own tone (C–E–G–A for the classic four), and
 * the tone starts in the same frame its button lights up. Everything is synthesised with the Web
 * Audio API — no audio files, nothing to license.
 *
 * - The AudioContext is created on the first user gesture (`unlock`), as browsers require.
 * - Effects and music have separate gain nodes (on/off + volume each) — the Arcade's shared
 *   sound settings shape, so the same settings panel works here.
 * - Button tones are monophonic: a new tone cuts the previous one, so a fast sequence never
 *   smears into a chord and each signal stays distinct.
 * - The background music is a quiet bass pulse two octaves below the button tones, so it never
 *   masks them; it plays only while the game runs (silent in the menu and on pause).
 */
import { SIMON_BUTTONS } from "@pkg/shared";
import type { SoundSettings } from "../dot-hunter/audio.js";

export type { SoundSettings };
export const DEFAULT_SIMON_SOUND: SoundSettings = { sfxOn: true, musicOn: false, sfxVolume: 0.7, musicVolume: 0.3 };

export type SimonSound =
  | "start" | "roundComplete" | "wrong" | "combo" | "milestone" | "gameOver" | "timeUp" | "newRecord" | "levelUp";

type Ctor = typeof AudioContext;
const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

/** Bass line (C2 – G2 – A2 – F2), one note per beat. */
const BASS = [36, 43, 45, 41];
const BEAT_SECONDS = 1.2;

export class SimonAudio {
  private ctx: AudioContext | null = null;
  private sfx: GainNode | null = null;
  private music: GainNode | null = null;
  private settings: SoundSettings = DEFAULT_SIMON_SOUND;
  private musicTimer: ReturnType<typeof setInterval> | null = null;
  private beat = 0;
  private nextBeat = 0;
  private playing = false;
  /** The button tone that is sounding now (monophonic). */
  private voice: { osc: OscillatorNode[]; gain: GainNode } | null = null;

  get unlocked(): boolean {
    return this.ctx !== null;
  }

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
    if (!s.sfxOn) this.stopTone();
  }

  /** Music plays only while a game is running; pausing also cuts the sounding button tone. */
  setPlaying(on: boolean): void {
    this.playing = on;
    if (!on) this.stopTone();
    this.syncMusic();
  }

  /** Stops the music and releases the audio resources. */
  dispose(): void {
    if (this.musicTimer) clearInterval(this.musicTimer);
    this.musicTimer = null;
    this.stopTone();
    void this.ctx?.close?.();
    this.ctx = null;
    this.sfx = null;
    this.music = null;
  }

  /**
   * The tone of a button. `demo` = the game is showing the sequence (a pure tone as long as the
   * light); otherwise the player pressed it (shorter, brighter — an audible "accepted").
   */
  buttonTone(button: number, durationMs: number, demo: boolean): void {
    const ctx = this.ctx;
    const info = SIMON_BUTTONS[button];
    if (!ctx || !this.sfx || !this.settings.sfxOn || !info) return;
    this.stopTone();
    const at = ctx.currentTime + 0.005;
    const dur = Math.max(0.08, durationMs / 1000);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.22, at + 0.015);
    gain.gain.setValueAtTime(0.22, at + Math.max(0.02, dur - 0.04));
    gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    gain.connect(this.sfx);
    const osc = [this.oscillator(info.frequency, demo ? "sine" : "triangle", at, dur, gain)];
    // A quiet octave on top gives the tone body (and, for presses, a brighter colour).
    const overtone = ctx.createGain();
    overtone.gain.value = demo ? 0.18 : 0.35;
    overtone.connect(gain);
    osc.push(this.oscillator(info.frequency * 2, "sine", at, dur, overtone));
    this.voice = { osc, gain };
  }

  play(id: SimonSound): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfx || !this.settings.sfxOn) return;
    const t = ctx.currentTime + 0.005;
    switch (id) {
      case "start": [60, 64, 67, 72].forEach((n, i) => this.tone(midi(n), t + i * 0.09, 0.16, 0.13, "triangle")); return;
      // The jingles after a round start once the last button's own tone has been heard.
      case "roundComplete": this.tone(midi(79), t + 0.2, 0.09, 0.1, "sine"); this.tone(midi(84), t + 0.29, 0.16, 0.1, "sine"); return;
      case "combo": [76, 79, 83, 88].forEach((n, i) => this.tone(midi(n), t + 0.46 + i * 0.06, 0.14, 0.08, "square")); return;
      case "milestone": [72, 76, 79, 84, 88].forEach((n, i) => this.tone(midi(n), t + 0.46 + i * 0.07, 0.26, 0.09, "triangle")); return;
      case "wrong": this.stopTone(); this.tone(110, t, 0.45, 0.2, "sawtooth", 82); this.tone(116, t, 0.45, 0.12, "square", 87); return;
      case "gameOver": [67, 64, 60, 55].forEach((n, i) => this.tone(midi(n), t + 0.5 + i * 0.18, 0.32, 0.12, "triangle")); return;
      case "timeUp": [84, 84, 84].forEach((n, i) => this.tone(midi(n), t + i * 0.16, 0.1, 0.12, "square")); this.tone(midi(72), t + 0.5, 0.5, 0.12, "triangle", midi(60)); return;
      case "newRecord": [72, 76, 79, 84, 88, 91].forEach((n, i) => this.tone(midi(n), t + i * 0.09, 0.35, 0.11, "sine")); return;
      case "levelUp": [67, 71, 74, 79, 83].forEach((n, i) => this.tone(midi(n), t + i * 0.08, 0.3, 0.1, "square")); return;
    }
  }

  // --- internals ----------------------------------------------------------------------

  private stopTone(): void {
    const v = this.voice;
    if (!v || !this.ctx) return;
    this.voice = null;
    const now = this.ctx.currentTime;
    try {
      v.gain.gain.cancelScheduledValues(now);
      v.gain.gain.setTargetAtTime(0.0001, now, 0.008);
      for (const o of v.osc) o.stop(now + 0.05);
    } catch {
      // Already stopped.
    }
  }

  private oscillator(freq: number, type: OscillatorType, at: number, dur: number, out: AudioNode): OscillatorNode {
    const osc = this.ctx!.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at);
    osc.connect(out);
    osc.start(at);
    osc.stop(at + dur + 0.05);
    return osc;
  }

  private applyVolumes(): void {
    if (!this.ctx || !this.sfx || !this.music) return;
    const now = this.ctx.currentTime;
    this.sfx.gain.setTargetAtTime(this.settings.sfxOn ? this.settings.sfxVolume : 0, now, 0.02);
    this.music.gain.setTargetAtTime(this.settings.musicOn ? this.settings.musicVolume * 0.5 : 0, now, 0.2);
  }

  private syncMusic(): void {
    const want = !!this.ctx && this.settings.musicOn && this.playing;
    if (want && !this.musicTimer) {
      this.nextBeat = this.ctx!.currentTime + 0.1;
      this.musicTimer = setInterval(() => this.scheduleBeats(), 300);
      this.scheduleBeats();
    } else if (!want && this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  /** Schedules the bass a little ahead so it stays steady whatever the frame rate. */
  private scheduleBeats(): void {
    const ctx = this.ctx;
    if (!ctx || !this.music) return;
    while (this.nextBeat < ctx.currentTime + 0.8) {
      const note = BASS[Math.floor(this.beat / 4) % BASS.length]!;
      const accent = this.beat % 4 === 0;
      this.bass(midi(note), this.nextBeat, BEAT_SECONDS * 0.9, accent ? 0.5 : 0.28);
      this.beat++;
      this.nextBeat += BEAT_SECONDS;
    }
  }

  private bass(freq: number, at: number, dur: number, vol: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    osc.connect(g).connect(this.music!);
    osc.start(at);
    osc.stop(at + dur + 0.05);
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
