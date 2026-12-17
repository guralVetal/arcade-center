/**
 * Pinball AudioManager.
 *
 * Every sound effect and the background music are synthesised with the Web Audio API, so the
 * game ships no audio files (and no third-party licences). Recorded sounds can be plugged in
 * later through `SOUND_FILES`: a listed file is fetched and decoded once audio is unlocked and
 * then replaces the synthesised version.
 *
 * Browsers block audio until the user interacts with the page, so the AudioContext is created on
 * the first gesture (`unlock`). Effects and music have their own gain nodes (on/off + volume
 * each). Music is scheduled a little ahead in small steps, is kept quieter than the effects (it
 * never masks collisions) and follows the table's style.
 */
import type { PbFx, PbMusicStyle } from "@pkg/shared";

export interface SoundSettings {
  sfxOn: boolean;
  musicOn: boolean;
  /** 0..1 */
  sfxVolume: number;
  musicVolume: number;
}

export const DEFAULT_SOUND: SoundSettings = { sfxOn: true, musicOn: true, sfxVolume: 0.75, musicVolume: 0.4 };

/** Every distinct sound the game makes. */
export type SoundId =
  | "launch" | "plunger" | "wall" | "flipperUp" | "flipperDown" | "flipperHit" | "bumper" | "superBumper" | "multiplier"
  | "explosion" | "movingBumper" | "sling" | "target" | "dropTarget" | "special" | "rollover" | "group" | "rampEnter"
  | "rampComplete" | "rampFail" | "points" | "combo" | "bonusX" | "extraBall" | "ballSave" | "ballLost" | "mission"
  | "frenzy" | "levelUp" | "timeBonus" | "nudge" | "newRecord" | "gameOver" | "victory";

/**
 * Optional recorded sounds (URLs relative to the site root), e.g. `bumper: "/sounds/pinball/bumper.ogg"`.
 * Only add files whose licence allows it; anything not listed is synthesised.
 */
export const SOUND_FILES: Partial<Record<SoundId, string>> = {};

type Ctor = typeof AudioContext;

const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

interface MusicStyle {
  bpm: number;
  /** Chord roots + tones (MIDI), one per bar. */
  chords: number[][];
  bass: OscillatorType;
  pad: OscillatorType;
  lead: OscillatorType;
  /** Lead motif (indexes into the chord, −1 = rest) per 8th note. */
  motif: number[];
  swing?: boolean;
}

const STYLES: Record<PbMusicStyle, MusicStyle> = {
  // Neon City: driving synthwave in A minor.
  synthwave: { bpm: 112, chords: [[57, 60, 64], [53, 57, 60], [55, 59, 62], [52, 56, 59]], bass: "sawtooth", pad: "square", lead: "triangle", motif: [0, 2, 1, 2, -1, 2, 1, 0] },
  // Space Adventure: slow, airy, suspended chords.
  space: { bpm: 90, chords: [[50, 57, 62], [48, 55, 62], [46, 53, 60], [48, 55, 60]], bass: "sine", pad: "sine", lead: "sine", motif: [2, -1, 1, -1, 0, -1, 1, -1] },
  // Wild West: shuffling major progression.
  western: { bpm: 124, chords: [[55, 59, 62], [60, 64, 67], [55, 59, 62], [62, 66, 69]], bass: "triangle", pad: "triangle", lead: "square", motif: [0, 1, 2, 1, 0, -1, 2, -1], swing: true },
  // Cyber Arena: fast, minor, square leads.
  cyber: { bpm: 136, chords: [[52, 55, 59], [52, 55, 60], [50, 53, 57], [47, 50, 54]], bass: "square", pad: "sawtooth", lead: "square", motif: [0, 0, 2, 0, 1, 0, 2, 1] },
  // Treasure Island: bouncy calypso feel.
  island: { bpm: 118, chords: [[60, 64, 67], [65, 69, 72], [67, 71, 74], [60, 64, 67]], bass: "triangle", pad: "sine", lead: "triangle", motif: [0, -1, 2, 1, -1, 2, 0, 1], swing: true },
};

export class PinballAudio {
  private ctx: AudioContext | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private samples = new Map<SoundId, AudioBuffer>();
  private settings: SoundSettings = DEFAULT_SOUND;
  private style: MusicStyle = STYLES.synthwave;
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
      const n = ctx.sampleRate;
      this.noise = ctx.createBuffer(1, n, ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < n; i++) data[i] = Math.random() * 2 - 1;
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

  /** Music style of the chosen table. */
  setStyle(style: PbMusicStyle) {
    this.style = STYLES[style] ?? STYLES.synthwave;
  }

  private apply() {
    if (!this.ctx || !this.sfxGain || !this.musicGain) return;
    const t = this.ctx.currentTime;
    this.sfxGain.gain.setTargetAtTime(this.settings.sfxOn ? this.settings.sfxVolume * 0.7 : 0, t, 0.03);
    // Music sits well below the effects so collisions always cut through.
    this.musicGain.gain.setTargetAtTime(this.settings.musicOn ? this.settings.musicVolume * 0.22 : 0, t, 0.15);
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
  play(fx: readonly PbFx[]) {
    if (!this.ctx || !this.settings.sfxOn) return;
    for (const f of fx) {
      switch (f.type) {
        case "launch": this.sound("launch", f.power); break;
        case "plunger": this.sound("plunger"); break;
        case "wallHit": this.throttle("wall", 45, () => this.sound("wall", Math.min(1, f.speed / 1500))); break;
        case "flipper": this.throttle(`flip-${f.side}-${f.up}`, 30, () => this.sound(f.up ? "flipperUp" : "flipperDown")); break;
        case "flipperHit": this.throttle("flipperHit", 40, () => this.sound("flipperHit", Math.min(1, f.speed / 1500))); break;
        case "bumper":
          this.throttle(`bumper-${f.kind}`, 35, () => this.sound(
            f.kind === "super" ? "superBumper" : f.kind === "multiplier" ? "multiplier" : f.kind === "moving" ? "movingBumper" : "bumper",
            f.scored ? 1 : 0.4,
          ));
          break;
        case "explosion": this.sound("explosion"); break;
        case "sling": this.throttle("sling", 40, () => this.sound("sling")); break;
        case "target":
          this.throttle(`target-${f.kind}`, 40, () => this.sound(f.kind === "drop" ? "dropTarget" : f.kind === "special" ? "special" : "target"));
          break;
        case "targetGroup": case "rolloverGroup": case "laneSequence": this.sound("group"); break;
        case "rollover": this.throttle("rollover", 60, () => this.sound("rollover")); break;
        case "rampEnter": this.sound("rampEnter"); break;
        case "rampComplete": this.sound("rampComplete", f.repeat ? 1 : 0); break;
        case "rampFail": this.sound("rampFail"); break;
        case "points": if (f.value >= 2000) this.throttle("points", 120, () => this.sound("points")); break;
        case "combo": this.sound("combo", f.multiplier); break;
        case "comboRecord": break;
        case "bonusX": this.sound("bonusX", f.value); break;
        case "frenzy": this.sound("frenzy"); break;
        case "extraBall": this.sound("extraBall"); break;
        case "ballSave": this.sound("ballSave"); break;
        case "ballLost": this.sound("ballLost"); break;
        case "missionComplete": this.sound("mission"); break;
        case "cycle": this.sound("levelUp"); break;
        case "timeBonus": this.sound("timeBonus"); break;
        case "nudge": this.sound("nudge"); break;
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

  /** The player reached a new Arcade level (from the server's progression). */
  levelUp() {
    if (this.ctx && this.settings.sfxOn) this.sound("levelUp");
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

  // --- sound design -----------------------------------------------------------------------------

  private sound(id: SoundId, param = 0) {
    const sample = this.samples.get(id);
    if (sample) { this.sample(sample); return; }
    switch (id) {
      case "plunger": this.noiseSweep(0.25, 2500, 500, 0.15); break;
      case "launch": this.noiseSweep(0.22, 500, 3500, 0.25 + param * 0.2); this.tone("triangle", 160, 420 + param * 300, 0.16, 0.3); break;
      case "wall": this.tone("square", 520, 430, 0.03, 0.06 + param * 0.12); this.noiseHit(0.02, 3000, "bandpass", 0.1 + param * 0.15); break;
      // Solenoid clack: noise transient + low thump.
      case "flipperUp": this.noiseHit(0.04, 1800, "bandpass", 0.35); this.tone("square", 140, 70, 0.05, 0.25); break;
      case "flipperDown": this.noiseHit(0.03, 900, "lowpass", 0.15); break;
      case "flipperHit": this.tone("triangle", 300 + param * 200, 160, 0.06, 0.25 + param * 0.2); break;
      case "bumper": this.tone("square", 880, 440, 0.07, 0.12 + param * 0.12); this.tone("sine", 220, 110, 0.12, 0.25 * param + 0.05); break;
      case "superBumper": this.tone("sawtooth", 1100, 330, 0.12, 0.2); this.tone("sine", 165, 82, 0.2, 0.35); break;
      case "multiplier": this.arp([76, 83, 88], 0.035, "square", 0.25); break;
      case "movingBumper": this.tone("triangle", 660, 990, 0.08, 0.25); break;
      case "explosion": this.boom(0.7, 1200, 1.2); this.tone("sawtooth", 120, 30, 0.5, 0.4); break;
      case "sling": this.tone("square", 300, 600, 0.04, 0.15); this.noiseHit(0.04, 2500, "highpass", 0.18); break;
      case "target": this.tone("triangle", 1300, 1250, 0.07, 0.25); break;
      case "dropTarget": this.tone("square", 700, 200, 0.09, 0.15); this.noiseHit(0.06, 1500, "lowpass", 0.25); break;
      case "special": this.arp([84, 88, 91, 96], 0.05, "sine", 0.4); break;
      case "rollover": this.tone("sine", 1500, 1800, 0.05, 0.15); break;
      case "group": this.arp([72, 76, 79, 84], 0.06, "triangle", 0.4); break;
      case "rampEnter": this.noiseSweep(0.35, 400, 2500, 0.18); break;
      case "rampComplete": this.arp(param ? [72, 76, 79, 84, 88, 91] : [67, 72, 76, 79], 0.06, "square", 0.25); break;
      case "rampFail": this.tone("sine", 500, 200, 0.3, 0.2); break;
      case "points": this.arp([84, 91], 0.04, "sine", 0.25); break;
      case "combo": this.tone("square", midi(70 + param * 3), midi(77 + param * 3), 0.12, 0.15); break;
      case "bonusX": this.arp([67, 74, 79, 86].map((n) => n + param), 0.05, "sawtooth", 0.2); break;
      case "frenzy": for (let i = 0; i < 6; i++) this.tone("square", 600 + i * 150, 900 + i * 200, 0.07, 0.12, i * 0.05); break;
      case "extraBall": this.arp([72, 76, 79, 84, 88, 91, 96], 0.07, "square", 0.22); break;
      case "ballSave": this.tone("sine", 500, 1200, 0.25, 0.3); this.tone("sine", 750, 1800, 0.25, 0.12); break;
      case "ballLost": this.tone("sawtooth", 440, 60, 0.8, 0.3); this.boom(0.5, 400, 0.5); break;
      case "mission": this.arp([60, 64, 67, 72, 76, 79, 84], 0.08, "triangle", 0.4); this.arp([48, 55, 60], 0.25, "sine", 0.3); break;
      case "levelUp": this.arp([67, 71, 74, 79, 83, 86], 0.07, "square", 0.25); break;
      case "timeBonus": this.arp([88, 93], 0.06, "sine", 0.3); break;
      case "nudge": this.boom(0.2, 300, 0.4); break;
      case "newRecord": this.arp([84, 88, 91, 96, 91, 96, 100], 0.07, "sine", 0.35); break;
      case "victory":
        this.arp([60, 64, 67, 72, 67, 72, 76, 84], 0.12, "square", 0.22);
        this.arp([48, 55, 60], 0.32, "triangle", 0.3);
        break;
      case "gameOver": this.arp([67, 63, 60, 55, 48], 0.22, "triangle", 0.35); this.boom(1, 300, 0.4); break;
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

  private filtered(dur: number, type: BiquadFilterType, freq: number, vol: number, rampTo?: number) {
    const ctx = this.ctx!;
    if (!this.noise) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, t);
    if (rampTo) filter.frequency.exponentialRampToValueAtTime(rampTo, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter).connect(g).connect(this.sfxGain!);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.05);
  }

  private noiseHit(dur: number, freq: number, type: BiquadFilterType, vol: number) {
    this.filtered(dur, type, freq, vol);
  }

  private noiseSweep(dur: number, from: number, to: number, vol: number) {
    this.filtered(dur, "bandpass", from, vol, to);
  }

  private boom(dur: number, cutoff: number, vol: number) {
    this.filtered(dur, "lowpass", cutoff, vol * 0.5, 60);
  }

  private arp(notes: number[], gap: number, type: OscillatorType, vol: number) {
    notes.forEach((n, i) => this.tone(type, midi(n), midi(n) * 1.01, gap * 1.8, vol * 0.5, i * gap));
  }

  // --- music ------------------------------------------------------------------------------------

  private scheduleMusic() {
    const ctx = this.ctx;
    if (!ctx || !this.musicGain) return;
    const s = this.style;
    const eighth = 60 / s.bpm / 2;
    while (this.nextNote < ctx.currentTime + 0.4) {
      const beat = this.step % 8;
      const swing = s.swing && beat % 2 === 1 ? eighth * 0.33 : 0;
      const t = this.nextNote + swing;
      const chord = s.chords[Math.floor(this.step / 8) % s.chords.length]!;
      if (beat % 2 === 0) this.note(chord[0]! - 24 + (beat === 6 ? 7 : 0), t, eighth * 1.6, 0.22, s.bass);
      if (beat === 0 || beat === 4) for (const n of chord) this.note(n, t, eighth * 3.5, 0.035, s.pad);
      const pick = s.motif[(this.step + Math.floor(this.step / 32) * 2) % s.motif.length]!;
      if (pick >= 0) this.note(chord[pick]! + 12, t, eighth * 0.9, 0.055, s.lead);
      this.hat(t, beat % 2 ? 0.05 : 0.025);
      if (beat === 0 || beat === 4) this.kick(t);
      this.nextNote += eighth;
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

  private kick(t: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(130, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    g.gain.setValueAtTime(0.35, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    o.connect(g).connect(this.musicGain!);
    o.start(t);
    o.stop(t + 0.2);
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
