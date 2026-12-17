/**
 * Deterministic Simon Says engine shared by the browser (to play) and the backend (to verify).
 *
 * The whole game is one state machine driven by game time (integer ms, pauses excluded):
 *
 *   intro → watch → repeat → roundComplete → watch → …
 *                     │  └→ wrong → watch (same round; modes that forgive mistakes)
 *                     └→ over
 *
 * The sequence comes from the server-issued seed and every delay is measured in game time, so
 * the outcome depends only on the seed, the settings and the timestamped input log that the
 * server replays. Input is accepted in exactly one phase (`repeat`); anything else is ignored
 * and never logged, which is what makes double taps and presses during the demonstration inert.
 */
import {
  SIMON_MODES,
  SIMON_TIMING,
  SIMON_VICTORY_ROUNDS,
  clampSimonLevel,
  simonComboMultiplier,
  simonDifficulty,
  simonResponseLimitMs,
  simonRoundScore,
  simonRoundTiming,
  type SimonDifficulty,
  type SimonMode,
  type SimonModeConfig,
  type SimonRoundScore,
  type SimonRoundTiming,
} from "./config.js";
import { SimonSequence } from "./sequence.js";

export type SimonPhase = "intro" | "watch" | "repeat" | "roundComplete" | "wrong" | "over";
/** Why the game ended: a wrong button, the response limit, the mode's time budget, the player. */
export type SimonEndReason = "mistake" | "timeout" | "timeUp" | "quit";

export const SIMON_ACTIONS = ["press", "resume", "quit"] as const;
export type SimonAction = (typeof SIMON_ACTIONS)[number];

export interface SimonEvent {
  /** Game time in ms since the session started (pauses excluded). */
  t: number;
  action: SimonAction;
  /** Button id for "press"; 0 otherwise. */
  button: number;
}

export interface SimonSettings {
  seed: number;
  difficulty: number;
  mode: SimonMode;
}

/** One-shot effects for the view (sounds, animations). The server ignores them. */
export type SimonFx =
  | { type: "start" }
  | { type: "flash"; button: number; index: number; durationMs: number }
  | { type: "press"; button: number; correct: boolean }
  | { type: "roundComplete"; round: number; points: number }
  | { type: "combo"; multiplier: number }
  | { type: "milestone"; round: number }
  | { type: "wrong"; reason: "mistake" | "timeout" }
  | { type: "gameOver"; reason: SimonEndReason };

export interface SimonRoundSummary extends SimonRoundScore {
  /** Changes with every completed round (animation key). */
  id: number;
  round: number;
  length: number;
  /** Time the player took to repeat the round. */
  inputMs: number;
  combo: number;
}

export interface SimonMistake {
  reason: "mistake" | "timeout";
  /** The button that should have been pressed. */
  expected: number;
  /** The button that was pressed (null for a timeout). */
  pressed: number | null;
}

export interface SimonStats {
  score: number;
  /** The round the game reached (1-based) — stored as the result's level. */
  level: number;
  difficulty: number;
  mode: SimonMode;
  buttons: number;
  over: boolean;
  endReason: SimonEndReason | null;
  /** Game time from the session start to the end of the game. */
  durationMs: number;
  roundsCompleted: number;
  /** Longest sequence repeated correctly. */
  maxSequence: number;
  /** Reached the victory threshold (`SIMON_VICTORY_ROUNDS` completed rounds). */
  victory: boolean;
  mistakes: number;
  timeouts: number;
  combo: number;
  maxCombo: number;
  comboMultiplier: number;
  correctPresses: number;
  /** Mean time between the player's turn starting / the previous press and a correct press. */
  avgReactionMs: number;
  /** Fastest single correct press (0 = none yet). */
  fastestReactionMs: number;
  /** Total time spent watching demonstrations / repeating them. */
  watchMs: number;
  inputMs: number;
  pauses: number;
  livesLeft: number | null;
  timeLeftMs: number | null;
}

export class SimonGame {
  readonly settings: SimonSettings;
  readonly difficulty: SimonDifficulty;
  readonly modeConfig: SimonModeConfig;
  readonly buttons: number;
  readonly sequence: SimonSequence;

  t = 0;
  phase: SimonPhase = "intro";
  phaseStartedAt = 0;
  phaseEndsAt: number = SIMON_TIMING.introMs;
  /** Current round, 1-based; the sequence is exactly this long. */
  round = 1;
  timing: SimonRoundTiming;
  /** Buttons of the current demonstration that have started lighting up. */
  demoIndex = 0;
  /** Correct presses of the current round so far. */
  inputIndex = 0;
  livesLeft: number | null;
  timeLeftMs: number | null;

  score = 0;
  combo = 0;
  maxCombo = 0;
  mistakes = 0;
  timeouts = 0;
  roundsCompleted = 0;
  maxSequence = 0;
  correctPresses = 0;
  fastestReactionMs = 0;
  watchMs = 0;
  inputMs = 0;
  pauses = 0;

  over = false;
  endReason: SimonEndReason | null = null;
  endedAt: number | null = null;

  readonly events: SimonEvent[] = [];
  /** The last completed round (points, combo) for the "Round complete" screen. */
  lastRound: SimonRoundSummary | null = null;
  lastMistake: SimonMistake | null = null;
  /** The last accepted press (for the pressed-button glow). */
  lastPress: { button: number; t: number; correct: boolean } | null = null;

  private fx: SimonFx[] = [{ type: "start" }];
  private inputStartedAt = 0;
  /** Reference point of the next reaction time: the turn start or the previous correct press. */
  private reactionFrom = 0;
  private lastAcceptedPressAt = -Infinity;
  private reactionSumMs = 0;
  private summarySeq = 0;

  constructor(settings: SimonSettings) {
    const modeConfig = SIMON_MODES[settings.mode] as SimonModeConfig | undefined;
    if (!modeConfig?.available) throw new Error(`Simon mode "${settings.mode}" is not available`);
    this.difficulty = simonDifficulty(settings.difficulty);
    this.settings = { ...settings, difficulty: clampSimonLevel(settings.difficulty) };
    this.modeConfig = modeConfig;
    this.buttons = this.difficulty.buttons;
    this.sequence = new SimonSequence(settings.seed, this.buttons);
    this.sequence.extend();
    this.timing = simonRoundTiming(this.settings.difficulty, 1);
    this.livesLeft = modeConfig.lives;
    this.timeLeftMs = modeConfig.totalTimeMs;
  }

  // --- view helpers -------------------------------------------------------------------

  /** Length of the sequence the player has to repeat now. */
  get length(): number {
    return this.round;
  }

  /** Whether a press would be accepted right now. */
  get acceptsInput(): boolean {
    return !this.over && this.phase === "repeat";
  }

  /** The button lit by the demonstration at this moment, or null. */
  get demoButton(): number | null {
    if (this.phase !== "watch" || this.demoIndex === 0) return null;
    const i = this.demoIndex - 1;
    return this.t < this.flashStart(i) + this.timing.flashMs ? this.sequence.at(i)! : null;
  }

  /** The button the player just pressed, while its glow lasts. */
  get pressedButton(): number | null {
    const p = this.lastPress;
    if (!p || this.over || this.phase === "watch") return null;
    return this.t - p.t < SIMON_TIMING.pressGlowMs ? p.button : null;
  }

  /** The lit button, whichever way it was lit. */
  get litButton(): number | null {
    return this.demoButton ?? this.pressedButton;
  }

  /** Time left to finish repeating the round (null when unlimited / not the player's turn). */
  get responseLeftMs(): number | null {
    return this.phase === "repeat" && Number.isFinite(this.phaseEndsAt) ? Math.max(0, this.phaseEndsAt - this.t) : null;
  }

  /** Share of the response limit that is left (1 → 0); null when unlimited. */
  get responseLeftShare(): number | null {
    const left = this.responseLeftMs;
    if (left === null) return null;
    const total = this.phaseEndsAt - this.phaseStartedAt;
    return total > 0 ? left / total : 0;
  }

  get comboMultiplier(): number {
    return simonComboMultiplier(this.combo);
  }

  get avgReactionMs(): number {
    return this.correctPresses > 0 ? Math.round(this.reactionSumMs / this.correctPresses) : 0;
  }

  /** Takes the pending one-shot effects (the view plays them once). */
  drainFx(): SimonFx[] {
    if (this.fx.length === 0) return [];
    const out = this.fx;
    this.fx = [];
    return out;
  }

  // --- time ---------------------------------------------------------------------------

  /**
   * Runs the state machine up to game time `t`, crossing every phase boundary in order, so the
   * result is the same whether time arrives in 16 ms frames or in one jump. Returns true when
   * something visible changed.
   */
  advance(t: number): boolean {
    if (this.over) return false;
    const target = Math.max(this.t, Math.floor(t));
    const before = this.viewKey();
    const fxBefore = this.fx.length;
    while (!this.over) {
      const boundary = this.nextBoundary();
      if (boundary > target) break;
      this.moveTo(boundary);
      this.crossBoundary();
    }
    if (!this.over) this.moveTo(target);
    return this.fx.length !== fxBefore || this.viewKey() !== before;
  }

  /** Applies a player action at game time `t`. Returns true when it was accepted (and logged). */
  input(action: SimonAction, button: number, t: number): boolean {
    this.advance(t);
    if (this.over) return false;
    const accepted =
      action === "press" ? this.press(button) :
      action === "resume" ? this.resumeAfterPause() :
      action === "quit" ? this.quit() :
      false;
    if (accepted) this.events.push({ t: this.t, action, button: action === "press" ? button : 0 });
    return accepted;
  }

  stats(): SimonStats {
    return {
      score: this.score,
      level: this.round,
      difficulty: this.settings.difficulty,
      mode: this.settings.mode,
      buttons: this.buttons,
      over: this.over,
      endReason: this.endReason,
      durationMs: this.endedAt ?? this.t,
      roundsCompleted: this.roundsCompleted,
      maxSequence: this.maxSequence,
      victory: this.roundsCompleted >= SIMON_VICTORY_ROUNDS,
      mistakes: this.mistakes,
      timeouts: this.timeouts,
      combo: this.combo,
      maxCombo: this.maxCombo,
      comboMultiplier: this.comboMultiplier,
      correctPresses: this.correctPresses,
      avgReactionMs: this.avgReactionMs,
      fastestReactionMs: this.fastestReactionMs,
      watchMs: this.watchMs,
      inputMs: this.inputMs,
      pauses: this.pauses,
      livesLeft: this.livesLeft,
      timeLeftMs: this.timeLeftMs,
    };
  }

  // --- internals ----------------------------------------------------------------------

  /** The mode's time budget runs only while the player watches or repeats a round. */
  private get ticking(): boolean {
    return this.timeLeftMs !== null && (this.phase === "watch" || this.phase === "repeat");
  }

  private flashStart(index: number): number {
    return this.phaseStartedAt + SIMON_TIMING.leadInMs + index * (this.timing.flashMs + this.timing.gapMs);
  }

  private nextBoundary(): number {
    let b = this.phaseEndsAt;
    if (this.phase === "watch" && this.demoIndex < this.round) b = Math.min(b, this.flashStart(this.demoIndex));
    if (this.ticking) b = Math.min(b, this.t + this.timeLeftMs!);
    return b;
  }

  private moveTo(to: number): void {
    const delta = to - this.t;
    if (delta <= 0) return;
    if (this.ticking) this.timeLeftMs = Math.max(0, this.timeLeftMs! - delta);
    this.t = to;
  }

  private crossBoundary(): void {
    if (this.ticking && this.timeLeftMs! <= 0) {
      this.end("timeUp");
      return;
    }
    switch (this.phase) {
      case "intro":
      case "wrong":
        this.startWatch();
        return;
      case "roundComplete":
        this.round++;
        this.sequence.extendTo(this.round);
        this.startWatch();
        return;
      case "watch":
        if (this.demoIndex < this.round && this.t >= this.flashStart(this.demoIndex)) {
          const index = this.demoIndex++;
          this.fx.push({ type: "flash", button: this.sequence.at(index)!, index, durationMs: this.timing.flashMs });
        } else if (this.t >= this.phaseEndsAt) {
          this.watchMs += this.t - this.phaseStartedAt;
          this.startRepeat();
        }
        return;
      case "repeat":
        if (this.t >= this.phaseEndsAt) this.mistake("timeout", null);
        return;
      default:
    }
  }

  /** Demonstrates the current round from its first button. */
  private startWatch(): void {
    this.phase = "watch";
    this.phaseStartedAt = this.t;
    this.timing = simonRoundTiming(this.settings.difficulty, this.round);
    this.demoIndex = 0;
    this.inputIndex = 0;
    const step = this.timing.flashMs + this.timing.gapMs;
    this.phaseEndsAt = this.t + SIMON_TIMING.leadInMs + this.round * step - this.timing.gapMs + this.timing.inputDelayMs;
  }

  private startRepeat(): void {
    this.phase = "repeat";
    this.phaseStartedAt = this.t;
    this.inputStartedAt = this.t;
    this.reactionFrom = this.t;
    this.inputIndex = 0;
    const limit = simonResponseLimitMs(this.settings.difficulty, this.round);
    this.phaseEndsAt = limit === null ? Infinity : this.t + limit;
  }

  /** The button expected at position `index` of the player's input. */
  private expectedAt(index: number): number {
    return this.sequence.at(this.modeConfig.reverse ? this.round - 1 - index : index)!;
  }

  private press(button: number): boolean {
    if (this.phase !== "repeat") return false;
    if (!Number.isInteger(button) || button < 0 || button >= this.buttons) return false;
    // A bouncing / duplicated tap: the same physical press must not count twice.
    if (this.t - this.lastAcceptedPressAt < SIMON_TIMING.minPressGapMs) return false;
    this.lastAcceptedPressAt = this.t;

    const expected = this.expectedAt(this.inputIndex);
    const correct = button === expected;
    this.lastPress = { button, t: this.t, correct };
    this.fx.push({ type: "press", button, correct });
    if (!correct) {
      this.mistake("mistake", button);
      return true;
    }
    const reaction = this.t - this.reactionFrom;
    this.reactionFrom = this.t;
    this.reactionSumMs += reaction;
    this.correctPresses++;
    this.fastestReactionMs = this.fastestReactionMs === 0 ? reaction : Math.min(this.fastestReactionMs, reaction);
    this.inputIndex++;
    if (this.inputIndex === this.round) this.completeRound();
    return true;
  }

  private completeRound(): void {
    const inputMs = this.t - this.inputStartedAt;
    this.inputMs += inputMs;
    const previousMultiplier = this.comboMultiplier;
    this.combo++;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    const score = simonRoundScore({
      level: this.settings.difficulty, round: this.round, length: this.round, inputMs, streak: this.combo,
    });
    this.score += score.points;
    this.roundsCompleted++;
    this.maxSequence = Math.max(this.maxSequence, this.round);
    if (this.timeLeftMs !== null) this.timeLeftMs += this.modeConfig.roundTimeBonusMs;
    this.lastRound = { id: ++this.summarySeq, round: this.round, length: this.round, inputMs, combo: this.combo, ...score };
    this.fx.push({ type: "roundComplete", round: this.round, points: score.points });
    if (score.comboMultiplier > previousMultiplier) this.fx.push({ type: "combo", multiplier: score.comboMultiplier });
    if (score.milestoneBonus > 0) this.fx.push({ type: "milestone", round: this.round });
    this.phase = "roundComplete";
    this.phaseStartedAt = this.t;
    this.phaseEndsAt = this.t + SIMON_TIMING.roundPauseMs;
  }

  private mistake(reason: "mistake" | "timeout", pressed: number | null): void {
    this.mistakes++;
    if (reason === "timeout") this.timeouts++;
    this.combo = 0;
    this.inputMs += this.t - this.inputStartedAt;
    this.lastMistake = { reason, expected: this.expectedAt(this.inputIndex), pressed };
    if (this.livesLeft !== null) this.livesLeft--;
    if (this.timeLeftMs !== null) this.timeLeftMs = Math.max(0, this.timeLeftMs - this.modeConfig.mistakeTimePenaltyMs);
    this.fx.push({ type: "wrong", reason });
    if (this.livesLeft === 0) {
      this.end(reason);
    } else if (this.timeLeftMs === 0) {
      this.end("timeUp");
    } else {
      // The mistake is forgiven: the same round is demonstrated again, nothing is added to it.
      this.phase = "wrong";
      this.phaseStartedAt = this.t;
      this.phaseEndsAt = this.t + SIMON_TIMING.wrongPauseMs;
    }
  }

  /**
   * The player came back from a pause. A demonstration that was interrupted is never continued
   * from the middle: it starts over for the same round (no new element), and the time it had
   * taken from the mode's budget is given back. The player's own turn simply continues.
   */
  private resumeAfterPause(): boolean {
    this.pauses++;
    if (this.phase === "watch") {
      if (this.timeLeftMs !== null) this.timeLeftMs += this.t - this.phaseStartedAt;
      this.startWatch();
    }
    return true;
  }

  /** Ends the game on the player's request with the points earned so far. */
  private quit(): boolean {
    this.end("quit");
    return true;
  }

  private end(reason: SimonEndReason): void {
    this.over = true;
    this.endReason = reason;
    this.endedAt = this.t;
    this.phase = "over";
    this.phaseStartedAt = this.t;
    this.phaseEndsAt = Infinity;
    this.fx.push({ type: "gameOver", reason });
  }

  /** Everything the view shows that changes with time alone (to know when to re-render). */
  private viewKey(): string {
    const tenths = (ms: number | null) => (ms === null ? "" : Math.ceil(ms / 100));
    return [
      this.phase, this.round, this.demoIndex, this.demoButton ?? "", this.pressedButton ?? "", this.inputIndex,
      tenths(this.timeLeftMs), tenths(this.responseLeftMs),
    ].join("|");
  }
}

// --- Replay log ---------------------------------------------------------------------------

const ACTION_CODES: Record<SimonAction, string> = { press: "p", resume: "r", quit: "q" };
const CODE_ACTIONS: Record<string, SimonAction> = { p: "press", r: "resume", q: "quit" };
const TOKEN_RE = /^([prq])([0-9a-z]):([0-9a-z]{1,8})$/;

/** Compact log: `<code><button base36>:<delta ms base36>` joined by "." (e.g. "p2:1a4.p0:9k.r0:2s"). */
export const simonEventCodec = {
  alphabet: /^[prq0-9a-z.:]*$/,
  encode(events: readonly SimonEvent[]): string {
    let prev = 0;
    return events
      .map((e) => {
        const token = `${ACTION_CODES[e.action]}${e.button.toString(36)}:${(e.t - prev).toString(36)}`;
        prev = e.t;
        return token;
      })
      .join(".");
  },
  decode(encoded: string): SimonEvent[] {
    if (encoded === "") return [];
    let t = 0;
    return encoded.split(".").map((token, i) => {
      const m = TOKEN_RE.exec(token);
      if (!m) throw new Error(`Invalid event token #${i}`);
      t += parseInt(m[3]!, 36);
      return { t, action: CODE_ACTIONS[m[1]!]!, button: parseInt(m[2]!, 36) };
    });
  },
};

/**
 * Replays an input log from scratch, then runs the clock to `untilMs` (a game can end by a
 * timer after the last input) and returns the authoritative stats. The log is checked strictly:
 * an input the rules don't accept at that moment — a press during the demonstration, a bounced
 * tap, anything after the end — makes the whole log invalid.
 */
export function replaySimon(settings: SimonSettings, events: readonly SimonEvent[], untilMs: number): SimonStats {
  const game = new SimonGame(settings);
  events.forEach((e, i) => {
    if (!game.input(e.action, e.button, e.t)) throw new Error(`Event #${i} (${e.action}) is not allowed`);
  });
  game.advance(untilMs);
  return game.stats();
}
