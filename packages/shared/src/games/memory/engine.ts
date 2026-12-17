/**
 * Deterministic Memory Game engine shared by the browser (to play) and the backend (to verify).
 *
 * The deck is dealt from the server-issued seed, and every delay (closing a mismatched pair,
 * the hint peek) is measured in game time, so the outcome depends only on the seed, the
 * settings and the timestamped action log (integer ms, pauses excluded) that the server replays.
 */
import { createRng } from "../cube-lines/engine.js";

export const MEMORY_MIN_LEVEL = 1;
export const MEMORY_MAX_LEVEL = 5;

export interface MemoryLevel {
  level: number;
  name: string;
  rows: number;
  cols: number;
  pairs: number;
}

/** Board presets per difficulty (index = level - 1). */
export const MEMORY_LEVELS: readonly MemoryLevel[] = [
  { level: 1, name: "Beginner", rows: 3, cols: 4, pairs: 6 },
  { level: 2, name: "Easy", rows: 4, cols: 4, pairs: 8 },
  { level: 3, name: "Medium", rows: 4, cols: 5, pairs: 10 },
  { level: 4, name: "Hard", rows: 5, cols: 6, pairs: 15 },
  { level: 5, name: "Expert", rows: 6, cols: 6, pairs: 18 },
];

/** Wins on a level after which the next level is suggested. */
export const MEMORY_WINS_TO_ADVANCE = 3;

/**
 * Modes. Classic and Practice are playable; the rest are reserved so settings and storage can
 * grow without schema changes. Only `ranked` modes get a server session, so only they can be
 * stored and reach the leaderboard — Practice is played entirely in the browser.
 */
export const MEMORY_MODES = {
  classic: { available: true, ranked: true, title: "Classic" },
  practice: { available: true, ranked: false, title: "Practice" },
  timeAttack: { available: false, ranked: true, title: "Time Attack" },
  movesChallenge: { available: false, ranked: true, title: "Moves Challenge" },
  daily: { available: false, ranked: true, title: "Daily Challenge" },
  multiplayer: { available: false, ranked: true, title: "Multiplayer" },
} as const;
export type MemoryMode = keyof typeof MEMORY_MODES;

// --- Themes -----------------------------------------------------------------------------

/** A card face: a glyph rendered as text (no network requests) and its spoken name. */
export type MemorySymbol = readonly [glyph: string, name: string];

export interface MemoryTheme {
  title: string;
  /** At least as many symbols as the largest board has pairs. */
  symbols: readonly MemorySymbol[];
}

export const MEMORY_THEMES = {
  emojis: {
    title: "Emojis",
    symbols: [
      ["🐶", "Собака"], ["🍎", "Яблуко"], ["😀", "Усмішка"], ["⚽", "М'яч"], ["❤️", "Серце"],
      ["🦋", "Метелик"], ["🍕", "Піца"], ["😎", "Крутий"], ["🎸", "Гітара"], ["⭐", "Зірка"],
      ["🌵", "Кактус"], ["🍩", "Пончик"], ["🥳", "Свято"], ["🚀", "Ракета"], ["🔥", "Вогонь"],
      ["🐙", "Восьминіг"], ["🍉", "Кавун"], ["🎲", "Кубик"], ["🌈", "Веселка"], ["🎁", "Подарунок"],
    ],
  },
  animals: {
    title: "Animals",
    symbols: [
      ["🐱", "Кіт"], ["🐶", "Собака"], ["🦊", "Лисиця"], ["🐻", "Ведмідь"], ["🦁", "Лев"],
      ["🐘", "Слон"], ["🐼", "Панда"], ["🐵", "Мавпа"], ["🐯", "Тигр"], ["🐰", "Кролик"],
      ["🐸", "Жаба"], ["🐧", "Пінгвін"], ["🐨", "Коала"], ["🐷", "Свиня"], ["🦉", "Сова"],
      ["🐢", "Черепаха"], ["🐬", "Дельфін"], ["🦄", "Єдиноріг"], ["🦒", "Жирафа"], ["🦓", "Зебра"],
    ],
  },
  fruits: {
    title: "Fruits",
    symbols: [
      ["🍎", "Яблуко"], ["🍌", "Банан"], ["🍊", "Апельсин"], ["🍓", "Полуниця"], ["🍒", "Вишня"],
      ["🍇", "Виноград"], ["🍍", "Ананас"], ["🍉", "Кавун"], ["🍐", "Груша"], ["🍑", "Персик"],
      ["🥝", "Ківі"], ["🍋", "Лимон"], ["🥭", "Манго"], ["🥥", "Кокос"], ["🫐", "Чорниця"],
      ["🍈", "Диня"], ["🥑", "Авокадо"], ["🍅", "Томат"],
    ],
  },
  technology: {
    title: "Technology",
    symbols: [
      ["🖥️", "Комп'ютер"], ["💻", "Ноутбук"], ["📱", "Смартфон"], ["🗄️", "Сервер"], ["🤖", "Робот"],
      ["🧮", "Рахівниця"], ["📷", "Камера"], ["🎮", "Ігрова консоль"], ["⌨️", "Клавіатура"],
      ["🖱️", "Миша"], ["🖨️", "Принтер"], ["📡", "Антена"], ["🔋", "Батарея"], ["💡", "Лампа"],
      ["🎧", "Навушники"], ["📺", "Телевізор"], ["⌚", "Годинник"], ["💾", "Дискета"],
      ["🛰️", "Супутник"], ["🔌", "Вилка"],
    ],
  },
  symbols: {
    title: "Numbers & Symbols",
    symbols: [
      ["1", "Один"], ["2", "Два"], ["3", "Три"], ["4", "Чотири"], ["5", "П'ять"], ["7", "Сім"],
      ["8", "Вісім"], ["▲", "Трикутник"], ["■", "Квадрат"], ["●", "Коло"], ["◆", "Ромб"],
      ["★", "Зірка"], ["+", "Плюс"], ["×", "Множення"], ["÷", "Ділення"], ["π", "Пі"],
      ["∞", "Нескінченність"], ["√", "Корінь"], ["Σ", "Сума"], ["%", "Відсоток"],
    ],
  },
} as const satisfies Record<string, MemoryTheme>;
export type MemoryThemeCode = keyof typeof MEMORY_THEMES;
export const MEMORY_THEME_CODES = Object.keys(MEMORY_THEMES) as [MemoryThemeCode, ...MemoryThemeCode[]];

// --- Configuration (timings and scoring in one place so the balance can be tuned) ---------

export const MEMORY_CONFIG = {
  /** How long a mismatched pair stays open; no card can be opened meanwhile. */
  mismatchDelayMs: 900,
  /** How long a hint shows every card. */
  hintDurationMs: 2000,
  /** Hints per Classic game (Practice is unlimited). */
  maxHints: 2,
  /** Every found pair. */
  pairPoints: 100,
  /** Extra for the 1st, 2nd, 3rd and 4th+ pair found in a row. */
  comboBonuses: [0, 25, 50, 75],
  /** Difficulty multipliers for the end-of-game bonuses (index = level - 1). */
  multipliers: [1, 1.25, 1.5, 2, 2.5],
  /** Speed bonus per pair for finishing under the given time (first matching tier wins). */
  speedTiers: [
    { underSeconds: 30, pointsPerPair: 30 },
    { underSeconds: 60, pointsPerPair: 20 },
    { underSeconds: 120, pointsPerPair: 10 },
  ],
  /** Accuracy bonus per pair, scaled by pairs / moves (1 for a flawless game). */
  accuracyPointsPerPair: 40,
  /** Extra for a game without a single miss. */
  perfectBonus: 150,
  /** Share of the end-of-game bonuses lost per hint used. */
  hintPenalty: 0.25,
} as const;

export interface MemoryScoreInput {
  difficulty: number;
  pairs: number;
  matches: number;
  moves: number;
  misses: number;
  durationMs: number;
  /** Combo points collected during the game. */
  comboPoints: number;
  hintsUsed: number;
  won: boolean;
}

export interface MemoryScore {
  total: number;
  pairPoints: number;
  comboPoints: number;
  speedBonus: number;
  accuracyBonus: number;
  perfectBonus: number;
  /** Points taken off the bonuses for hints (≥ 0). */
  hintPenalty: number;
}

export const clampMemoryLevel = (level: number): number =>
  Math.min(MEMORY_MAX_LEVEL, Math.max(MEMORY_MIN_LEVEL, Math.trunc(level)));

export const memoryLevel = (difficulty: number): MemoryLevel => MEMORY_LEVELS[clampMemoryLevel(difficulty) - 1]!;

export const memoryMultiplier = (difficulty: number): number =>
  MEMORY_CONFIG.multipliers[clampMemoryLevel(difficulty) - 1]!;

/** Bonus for the `streak`-th pair found in a row (1 = no bonus yet). */
export const memoryComboBonus = (streak: number): number => {
  const table = MEMORY_CONFIG.comboBonuses;
  return streak < 1 ? 0 : table[Math.min(streak, table.length) - 1]!;
};

/**
 * The scoring formula. Pair and combo points come from the engine's one-time state transitions
 * (a pair can only be matched once); speed / accuracy bonuses are added only to a won game and
 * shrink with every hint used.
 */
export function memoryScore(i: MemoryScoreInput): MemoryScore {
  const c = MEMORY_CONFIG;
  const pairPoints = i.matches * c.pairPoints;
  let speedBonus = 0;
  let accuracyBonus = 0;
  let perfectBonus = 0;
  if (i.won && i.moves > 0) {
    const mult = memoryMultiplier(i.difficulty);
    const seconds = i.durationMs / 1000;
    const tier = c.speedTiers.find((t) => seconds < t.underSeconds);
    speedBonus = tier ? Math.round(tier.pointsPerPair * i.pairs * mult) : 0;
    accuracyBonus = Math.round(c.accuracyPointsPerPair * i.pairs * (i.pairs / i.moves) * mult);
    perfectBonus = i.misses === 0 ? Math.round(c.perfectBonus * mult) : 0;
  }
  const bonuses = speedBonus + accuracyBonus + perfectBonus;
  const hintPenalty = Math.round(bonuses * Math.min(1, i.hintsUsed * c.hintPenalty));
  return {
    total: pairPoints + i.comboPoints + bonuses - hintPenalty,
    pairPoints,
    comboPoints: i.comboPoints,
    speedBonus,
    accuracyBonus,
    perfectBonus,
    hintPenalty,
  };
}

// --- Deck -------------------------------------------------------------------------------

export type MemoryCardState = "down" | "up" | "matched";

export interface MemoryCard {
  /** Position on the board (row-major). */
  id: number;
  /** Two cards share each pair id. */
  pairId: number;
  symbol: MemorySymbol;
  state: MemoryCardState;
}

/** In-place Fisher–Yates shuffle driven by `rng` (uniform over all permutations). */
export function fisherYates<T>(items: T[], rng: () => number): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [items[i], items[j]] = [items[j]!, items[i]!];
  }
  return items;
}

/**
 * Deals a face-down deck: every pair id exactly twice, shuffled by the seed. The layout depends
 * only on the seed and the pair count; the theme merely picks which symbols are shown.
 */
export function createMemoryDeck(seed: number, pairs: number, theme: MemoryThemeCode): MemoryCard[] {
  const symbols = MEMORY_THEMES[theme].symbols;
  if (pairs > symbols.length) throw new Error(`Theme "${theme}" has only ${symbols.length} symbols`);
  const pairIds = fisherYates(Array.from({ length: pairs * 2 }, (_, i) => i >> 1), createRng(seed));
  const faces = fisherYates([...symbols], createRng((seed ^ 0x9e3779b9) >>> 0)).slice(0, pairs);
  return pairIds.map((pairId, id) => ({ id, pairId, symbol: faces[pairId]!, state: "down" }));
}

// --- Engine -----------------------------------------------------------------------------

export const MEMORY_ACTIONS = ["flip", "hint", "giveUp"] as const;
export type MemoryAction = (typeof MEMORY_ACTIONS)[number];

export interface MemoryEvent {
  /** Game time in ms since the game started (pauses excluded). */
  t: number;
  action: MemoryAction;
  /** Card index for "flip"; 0 otherwise. */
  cell: number;
}

export interface MemorySettings {
  seed: number;
  difficulty: number;
  theme: MemoryThemeCode;
  mode: MemoryMode;
}

export interface MemoryStats {
  score: number;
  scoreBreakdown: MemoryScore;
  difficulty: number;
  level: number;
  rows: number;
  cols: number;
  cards: number;
  pairs: number;
  theme: MemoryThemeCode;
  mode: MemoryMode;
  won: boolean;
  over: boolean;
  /** Timer: from the first action to the end of the game. */
  durationMs: number;
  /** Total game time since the session started (used for the wall-clock check). */
  gameTimeMs: number;
  /** Completed moves (two cards opened). */
  moves: number;
  /** Pairs found. */
  matches: number;
  misses: number;
  combo: number;
  maxCombo: number;
  comboPoints: number;
  hintsUsed: number;
}

export class MemoryGame {
  readonly settings: MemorySettings;
  readonly rows: number;
  readonly cols: number;
  readonly pairs: number;
  readonly cards: MemoryCard[];

  t = 0;
  startedAt: number | null = null;
  endedAt: number | null = null;
  over = false;
  won = false;
  /** The first card of the current move (open, waiting for the second one). */
  first: number | null = null;
  /** A mismatched pair that stays open until `until`; blocks any other card. */
  pending: { a: number; b: number; until: number } | null = null;
  /** While set, a hint shows every card and blocks input. */
  hintUntil: number | null = null;
  moves = 0;
  matches = 0;
  misses = 0;
  combo = 0;
  maxCombo = 0;
  comboPoints = 0;
  hintsUsed = 0;
  readonly events: MemoryEvent[] = [];
  /** The last found pair (for the match / combo animation). */
  lastMatch: { id: number; cards: [number, number]; combo: number; points: number } | null = null;

  private seq = 0;

  constructor(settings: MemorySettings) {
    if (!MEMORY_MODES[settings.mode]?.available) throw new Error(`Memory mode "${settings.mode}" is not available`);
    if (!(settings.theme in MEMORY_THEMES)) throw new Error(`Unknown Memory theme "${settings.theme}"`);
    const preset = memoryLevel(settings.difficulty);
    this.settings = { ...settings, difficulty: preset.level };
    this.rows = preset.rows;
    this.cols = preset.cols;
    this.pairs = preset.pairs;
    this.cards = createMemoryDeck(settings.seed, preset.pairs, settings.theme);
  }

  get size(): number {
    return this.cards.length;
  }

  /** Timer value in ms. */
  get elapsedMs(): number {
    if (this.startedAt === null) return 0;
    return (this.endedAt ?? this.t) - this.startedAt;
  }

  /** A pair is being checked or a hint is showing — no input is accepted. */
  get locked(): boolean {
    return this.pending !== null || this.hintUntil !== null;
  }

  get hintActive(): boolean {
    return this.hintUntil !== null;
  }

  /** Hints left in this game (Infinity in Practice). */
  get hintsLeft(): number {
    return this.settings.mode === "practice" ? Infinity : Math.max(0, MEMORY_CONFIG.maxHints - this.hintsUsed);
  }

  /** Whether the hint button would do anything right now. */
  get canHint(): boolean {
    return !this.over && !this.locked && this.first === null && this.hintsLeft > 0;
  }

  /** Whether the card's face is visible (open, matched or shown by a hint). */
  isFaceUp(cell: number): boolean {
    return this.hintActive || this.cards[cell]?.state !== "down";
  }

  /**
   * Advances the clock: closes a mismatched pair and ends a hint when their time is up.
   * Returns true when the board or the displayed second changed (to re-render).
   */
  advance(t: number): boolean {
    if (this.over) return false;
    const before = Math.floor(this.elapsedMs / 1000);
    this.t = Math.max(this.t, Math.floor(t));
    let changed = false;
    if (this.pending && this.t >= this.pending.until) {
      this.cards[this.pending.a]!.state = "down";
      this.cards[this.pending.b]!.state = "down";
      this.pending = null;
      changed = true;
    }
    if (this.hintUntil !== null && this.t >= this.hintUntil) {
      this.hintUntil = null;
      changed = true;
    }
    return changed || Math.floor(this.elapsedMs / 1000) !== before;
  }

  /** Applies an action at game time `t`. Returns true when it was accepted (and logged). */
  input(action: MemoryAction, cell: number, t: number): boolean {
    this.advance(t);
    if (this.over) return false;
    const accepted =
      action === "flip" ? this.flip(cell) :
      action === "hint" ? this.hint() :
      this.giveUp();
    if (accepted) this.events.push({ t: this.t, action, cell: action === "flip" ? cell : 0 });
    return accepted;
  }

  stats(): MemoryStats {
    const durationMs = this.elapsedMs;
    const scoreBreakdown = memoryScore({
      difficulty: this.settings.difficulty,
      pairs: this.pairs,
      matches: this.matches,
      moves: this.moves,
      misses: this.misses,
      durationMs,
      comboPoints: this.comboPoints,
      hintsUsed: this.hintsUsed,
      won: this.won,
    });
    return {
      score: scoreBreakdown.total,
      scoreBreakdown,
      difficulty: this.settings.difficulty,
      level: this.settings.difficulty,
      rows: this.rows,
      cols: this.cols,
      cards: this.size,
      pairs: this.pairs,
      theme: this.settings.theme,
      mode: this.settings.mode,
      won: this.won,
      over: this.over,
      durationMs,
      gameTimeMs: this.endedAt ?? this.t,
      moves: this.moves,
      matches: this.matches,
      misses: this.misses,
      combo: this.combo,
      maxCombo: this.maxCombo,
      comboPoints: this.comboPoints,
      hintsUsed: this.hintsUsed,
    };
  }

  // --- internals ---

  private flip(cell: number): boolean {
    if (this.locked || !Number.isInteger(cell)) return false;
    const card = this.cards[cell];
    // Only a face-down card can be opened: not the same card twice, not a found pair.
    if (!card || card.state !== "down") return false;
    this.startedAt ??= this.t;
    card.state = "up";
    if (this.first === null) {
      this.first = cell;
      return true;
    }

    const other = this.cards[this.first]!;
    this.first = null;
    this.moves++;
    if (other.pairId === card.pairId) {
      other.state = "matched";
      card.state = "matched";
      this.matches++;
      this.combo++;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      const bonus = memoryComboBonus(this.combo);
      this.comboPoints += bonus;
      this.lastMatch = {
        id: ++this.seq, cards: [other.id, card.id], combo: this.combo, points: MEMORY_CONFIG.pairPoints + bonus,
      };
      if (this.matches === this.pairs) this.end(true);
    } else {
      this.misses++;
      this.combo = 0;
      this.pending = { a: other.id, b: card.id, until: this.t + MEMORY_CONFIG.mismatchDelayMs };
    }
    return true;
  }

  private hint(): boolean {
    if (!this.canHint) return false;
    this.startedAt ??= this.t;
    this.hintsUsed++;
    this.hintUntil = this.t + MEMORY_CONFIG.hintDurationMs;
    return true;
  }

  /** Abandons a started game: it ends as a loss with the points earned so far. */
  private giveUp(): boolean {
    if (this.startedAt === null) return false;
    this.end(false);
    return true;
  }

  private end(won: boolean): void {
    this.over = true;
    this.won = won;
    this.endedAt = this.t;
    this.pending = null;
    this.hintUntil = null;
    this.first = null;
  }
}

// --- Replay log ---------------------------------------------------------------------------

const ACTION_CODES: Record<MemoryAction, string> = { flip: "f", hint: "h", giveUp: "x" };
const CODE_ACTIONS: Record<string, MemoryAction> = { f: "flip", h: "hint", x: "giveUp" };
const TOKEN_RE = /^([fhx])([0-9a-z]{1,2}):([0-9a-z]{1,8})$/;

/** Compact log: `<code><cell base36>:<delta ms base36>` joined by "." (e.g. "f3:0.fa:1k.h0:2s"). */
export const memoryEventCodec = {
  alphabet: /^[fhx0-9a-z.:]*$/,
  encode(events: readonly MemoryEvent[]): string {
    let prev = 0;
    return events
      .map((e) => {
        const token = `${ACTION_CODES[e.action]}${e.cell.toString(36)}:${(e.t - prev).toString(36)}`;
        prev = e.t;
        return token;
      })
      .join(".");
  },
  decode(encoded: string): MemoryEvent[] {
    if (encoded === "") return [];
    let t = 0;
    return encoded.split(".").map((token, i) => {
      const m = TOKEN_RE.exec(token);
      if (!m) throw new Error(`Invalid event token #${i}`);
      t += parseInt(m[3]!, 36);
      return { t, action: CODE_ACTIONS[m[1]!]!, cell: parseInt(m[2]!, 36) };
    });
  },
};

/**
 * Replays an action log from scratch and returns the authoritative final stats. The sequence is
 * checked strictly: an action the rules don't allow at that moment (a third card while a pair is
 * being checked, an already open card, a hint over the limit…) makes the whole log invalid.
 */
export function replayMemory(settings: MemorySettings, events: readonly MemoryEvent[]): MemoryStats {
  const game = new MemoryGame(settings);
  events.forEach((e, i) => {
    if (!game.input(e.action, e.cell, e.t)) throw new Error(`Event #${i} (${e.action}) is not allowed`);
  });
  return game.stats();
}
