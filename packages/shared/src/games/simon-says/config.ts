/**
 * Simon Says configuration: buttons, difficulties, modes, timings and scoring. Everything that
 * tunes the balance lives here, apart from the engine that applies it.
 */

export const SIMON_MIN_LEVEL = 1;
export const SIMON_MAX_LEVEL = 5;

// --- Buttons ------------------------------------------------------------------------------

export interface SimonButtonInfo {
  id: number;
  code: string;
  /** Spoken name (aria-label). */
  label: string;
  color: string;
  /** Musical note of the button's tone and its frequency in Hz. */
  note: string;
  frequency: number;
}

/**
 * The first four are the classic pad; difficulties with more buttons take the next ones. A
 * button never changes its colour or tone, so colour ↔ sound stays learnable.
 */
export const SIMON_BUTTONS: readonly SimonButtonInfo[] = [
  { id: 0, code: "green", label: "Зелений", color: "#22c55e", note: "C4", frequency: 261.63 },
  { id: 1, code: "red", label: "Червоний", color: "#ef4444", note: "E4", frequency: 329.63 },
  { id: 2, code: "yellow", label: "Жовтий", color: "#eab308", note: "G4", frequency: 392.0 },
  { id: 3, code: "blue", label: "Синій", color: "#3b82f6", note: "A4", frequency: 440.0 },
  { id: 4, code: "purple", label: "Фіолетовий", color: "#a855f7", note: "C5", frequency: 523.25 },
  { id: 5, code: "orange", label: "Помаранчевий", color: "#f97316", note: "E5", frequency: 659.25 },
];
export const SIMON_MAX_BUTTONS = SIMON_BUTTONS.length;

// --- Difficulties -------------------------------------------------------------------------

export interface SimonDifficulty {
  level: number;
  name: string;
  description: string;
  buttons: number;
  /** How long a button stays lit during the demonstration (round 1). */
  flashMs: number;
  /** Pause between two demonstrated buttons (round 1). */
  gapMs: number;
  /** Pause between the end of the demonstration and the player's turn. */
  inputDelayMs: number;
  /** Time to repeat a round: base + perItem × length. `null` = no limit. */
  response: { baseMs: number; perItemMs: number } | null;
  /** Multiplies every point earned. */
  scoreMultiplier: number;
  /** Multiplies the speed bonus (harder levels reward speed more). */
  speedBonusMultiplier: number;
}

/** Index = level − 1. */
export const SIMON_DIFFICULTIES: readonly SimonDifficulty[] = [
  {
    level: 1, name: "Beginner", description: "4 кнопки · повільний показ · без обмеження часу",
    buttons: 4, flashMs: 700, gapMs: 400, inputDelayMs: 600, response: null, scoreMultiplier: 1, speedBonusMultiplier: 1,
  },
  {
    level: 2, name: "Easy", description: "4 кнопки · спокійний показ · без обмеження часу",
    buttons: 4, flashMs: 550, gapMs: 300, inputDelayMs: 550, response: null, scoreMultiplier: 1.2, speedBonusMultiplier: 1,
  },
  {
    level: 3, name: "Medium", description: "4 кнопки · стандартний темп · обмежений час на відповідь",
    buttons: 4, flashMs: 400, gapMs: 250, inputDelayMs: 500, response: { baseMs: 4000, perItemMs: 1500 }, scoreMultiplier: 1.5, speedBonusMultiplier: 1,
  },
  {
    level: 4, name: "Hard", description: "4 кнопки · швидкий показ · мало часу · більший бонус за швидкість",
    buttons: 4, flashMs: 300, gapMs: 180, inputDelayMs: 450, response: { baseMs: 3000, perItemMs: 1000 }, scoreMultiplier: 2, speedBonusMultiplier: 1.5,
  },
  {
    level: 5, name: "Expert", description: "6 кнопок · дуже швидкий показ · жорсткий ліміт часу",
    buttons: 6, flashMs: 260, gapMs: 150, inputDelayMs: 400, response: { baseMs: 2500, perItemMs: 900 }, scoreMultiplier: 3, speedBonusMultiplier: 2,
  },
];

export const clampSimonLevel = (level: number): number =>
  Math.min(SIMON_MAX_LEVEL, Math.max(SIMON_MIN_LEVEL, Math.trunc(Number(level) || SIMON_MIN_LEVEL)));

export const simonDifficulty = (level: number): SimonDifficulty => SIMON_DIFFICULTIES[clampSimonLevel(level) - 1]!;

// --- Timings ------------------------------------------------------------------------------

export const SIMON_TIMING = {
  /** "Get ready" pause before the very first demonstration. */
  introMs: 900,
  /** Pause before the first button of every demonstration lights up. */
  leadInMs: 350,
  /** "Round complete" pause before the next demonstration. */
  roundPauseMs: 900,
  /** "Wrong" pause before the round is shown again (modes that forgive mistakes). */
  wrongPauseMs: 1100,
  /** Two presses closer than this are one bouncing tap — the second is ignored. */
  minPressGapMs: 70,
  /** How long a pressed button stays lit (view only). */
  pressGlowMs: 220,
} as const;

/**
 * Dynamic speed: every round the demonstration gets a little faster, down to a floor that keeps
 * each signal clearly perceivable.
 */
export const SIMON_SPEED = {
  /** Share of the base duration removed per completed round. */
  stepPerRound: 0.03,
  /** The demonstration never gets faster than this share of the base duration. */
  minFactor: 0.6,
  minFlashMs: 160,
  minGapMs: 90,
} as const;

export interface SimonRoundTiming {
  flashMs: number;
  gapMs: number;
  inputDelayMs: number;
}

/** Demonstration timings of a round (1-based) on a difficulty. */
export function simonRoundTiming(level: number, round: number): SimonRoundTiming {
  const d = simonDifficulty(level);
  const factor = Math.max(SIMON_SPEED.minFactor, 1 - SIMON_SPEED.stepPerRound * (Math.max(1, round) - 1));
  return {
    flashMs: Math.max(SIMON_SPEED.minFlashMs, Math.round(d.flashMs * factor)),
    gapMs: Math.max(SIMON_SPEED.minGapMs, Math.round(d.gapMs * factor)),
    inputDelayMs: d.inputDelayMs,
  };
}

/** Time allowed to repeat a sequence of `length` buttons; `null` = unlimited. */
export const simonResponseLimitMs = (level: number, length: number): number | null => {
  const r = simonDifficulty(level).response;
  return r ? r.baseMs + r.perItemMs * length : null;
};

// --- Modes --------------------------------------------------------------------------------

export interface SimonModeConfig {
  title: string;
  description: string;
  available: boolean;
  /** Mistakes allowed before the game ends; `null` = mistakes never end the game. */
  lives: number | null;
  /** The player repeats the sequence backwards. */
  reverse: boolean;
  /** Total time budget (runs while watching and repeating); `null` = no global timer. */
  totalTimeMs: number | null;
  /** Added to the budget for every completed round. */
  roundTimeBonusMs: number;
  /** Taken from the budget for every mistake. */
  mistakeTimePenaltyMs: number;
}

/**
 * Game modes. A mode is only a set of rules read by the engine, so adding one means adding an
 * entry here (and, for brand-new rules, a flag the engine understands). `challenge` is reserved:
 * its preset sequences are not implemented yet.
 */
export const SIMON_MODES = {
  classic: {
    title: "Classic", description: "Одна помилка завершує гру. Пройдіть якомога більше раундів.",
    available: true, lives: 1, reverse: false, totalTimeMs: null, roundTimeBonusMs: 0, mistakeTimePenaltyMs: 0,
  },
  timeAttack: {
    title: "Time Attack", description: "60 секунд: +3 с за кожен раунд, −5 с за помилку. Наберіть максимум очок.",
    available: true, lives: null, reverse: false, totalTimeMs: 60_000, roundTimeBonusMs: 3_000, mistakeTimePenaltyMs: 5_000,
  },
  survival: {
    title: "Survival", description: "Три життя: помилка забирає одне, раунд показують ще раз.",
    available: true, lives: 3, reverse: false, totalTimeMs: null, roundTimeBonusMs: 0, mistakeTimePenaltyMs: 0,
  },
  reverse: {
    title: "Reverse", description: "Повторюйте послідовність у зворотному порядку. Одна помилка завершує гру.",
    available: true, lives: 1, reverse: true, totalTimeMs: null, roundTimeBonusMs: 0, mistakeTimePenaltyMs: 0,
  },
  challenge: {
    title: "Challenge", description: "Заздалегідь складені послідовності з фіксованими умовами.",
    available: false, lives: 1, reverse: false, totalTimeMs: null, roundTimeBonusMs: 0, mistakeTimePenaltyMs: 0,
  },
} as const satisfies Record<string, SimonModeConfig>;
export type SimonMode = keyof typeof SIMON_MODES;

export const SIMON_MODE_CODES = Object.keys(SIMON_MODES) as SimonMode[];
export const SIMON_PLAYABLE_MODES = SIMON_MODE_CODES.filter((m) => SIMON_MODES[m].available) as [SimonMode, ...SimonMode[]];
export const simonMode = (mode: SimonMode): SimonModeConfig => SIMON_MODES[mode];

// --- Scoring ------------------------------------------------------------------------------

export const SIMON_SCORING = {
  /** A correctly repeated round. */
  roundPoints: 100,
  /** Plus this for every button of the sequence. */
  pointsPerItem: 10,
  /** Combo multiplier by rounds completed in a row (highest matching tier wins). */
  comboTiers: [
    { rounds: 20, multiplier: 5 },
    { rounds: 10, multiplier: 3 },
    { rounds: 5, multiplier: 2 },
    { rounds: 3, multiplier: 1.5 },
    { rounds: 2, multiplier: 1.2 },
  ],
  /**
   * Speed bonus: only for a *correct* round, capped well below the round's base points, so
   * guessing fast never pays. Full bonus at `bestMsPerItem` per button, none at `targetMsPerItem`.
   */
  speed: { targetMsPerItem: 900, bestMsPerItem: 350, maxPointsPerItem: 8, minLength: 2 },
  /** Extra for finishing these rounds (long sequences). */
  milestones: { 5: 250, 10: 500, 15: 1_000, 20: 2_000, 25: 3_000, 30: 5_000 } as Record<number, number>,
} as const;

/** Rounds completed in one game that count as a victory (profile win, XP bonus). */
export const SIMON_VICTORY_ROUNDS = 10;

/** Multiplier for `streak` rounds completed in a row. */
export const simonComboMultiplier = (streak: number): number =>
  SIMON_SCORING.comboTiers.find((t) => streak >= t.rounds)?.multiplier ?? 1;

export interface SimonRoundScore {
  base: number;
  speedBonus: number;
  comboMultiplier: number;
  milestoneBonus: number;
  /** What the round adds to the score. */
  points: number;
}

/** Points for a completed round: (base + speed) × combo × difficulty, plus a milestone bonus. */
export function simonRoundScore(i: { level: number; round: number; length: number; inputMs: number; streak: number }): SimonRoundScore {
  const c = SIMON_SCORING;
  const d = simonDifficulty(i.level);
  const base = c.roundPoints + c.pointsPerItem * i.length;
  let speedBonus = 0;
  if (i.length >= c.speed.minLength) {
    const perItem = i.inputMs / i.length;
    const k = Math.min(1, Math.max(0, (c.speed.targetMsPerItem - perItem) / (c.speed.targetMsPerItem - c.speed.bestMsPerItem)));
    speedBonus = Math.round(c.speed.maxPointsPerItem * i.length * k * d.speedBonusMultiplier);
  }
  const comboMultiplier = simonComboMultiplier(i.streak);
  const milestoneBonus = Math.round((c.milestones[i.round] ?? 0) * d.scoreMultiplier);
  const points = Math.round((base + speedBonus) * comboMultiplier * d.scoreMultiplier) + milestoneBonus;
  return { base, speedBonus, comboMultiplier, milestoneBonus, points };
}
