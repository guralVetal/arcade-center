/**
 * Tennis Breakout level layouts. One string per brick row, one character per column (12):
 *
 *   g basic · y advanced · o strong · r hard · b bonus · p special
 *   x explosive · ? mystery · s steel (indestructible) · . empty
 *
 * A row starting with ">" slides sideways as a group (Moving Bricks).
 * Classic mode plays the ten hand-made levels; Endless generates layouts from the game's seed.
 */
import { TB_BRICK_BY_CHAR, TB_GRID, TB_TICKS_PER_SECOND } from "./config.js";

export interface TbLevelDef {
  name: string;
  rows: readonly string[];
  /** Finishing faster than this earns the time bonus. */
  parSeconds: number;
}

export const TB_CLASSIC_LEVELS: readonly TbLevelDef[] = [
  {
    name: "Перша подача",
    parSeconds: 60,
    rows: [
      ".yyyyyyyyyy.",
      "gggggggggggg",
      "gggbggggbggg",
    ],
  },
  {
    name: "Розминка",
    parSeconds: 75,
    rows: [
      "yyyyyyyyyyyy",
      "gggbggggbggg",
      "yyyyyyyyyyyy",
      "gggggggggggg",
    ],
  },
  {
    name: "Міцний корт",
    parSeconds: 90,
    rows: [
      "oooooooooooo",
      "yyybyyyybyyy",
      "ogggoooogggo",
      "gggggggggggg",
    ],
  },
  {
    name: "Сюрпризи",
    parSeconds: 100,
    rows: [
      "pp.oooooo.pp",
      "yyyy?yy?yyyy",
      "gbgggxxgggbg",
      "oooooooooooo",
      "gggggggggggg",
    ],
  },
  {
    name: "Рухома сітка",
    parSeconds: 110,
    rows: [
      ">.oo..pp..oo.",
      "yyyyyyyyyyyy",
      ">gg..gg..gg..",
      "obbooxxoobbo",
      "gggggggggggg",
    ],
  },
  {
    name: "Сталевий захист",
    parSeconds: 120,
    rows: [
      "rrrr.ss.rrrr",
      "oooooooooooo",
      "o?oobooboo?o",
      "yyyyyyyyyyyy",
      "oooooooooooo",
      "gggggggggggg",
    ],
  },
  {
    name: "Вибуховий сет",
    parSeconds: 130,
    rows: [
      "rrxrrrrrrxrr",
      "oooxooooxooo",
      "ypyyyxxyyypy",
      ">..gggggggg..",
      "bgggx?gxgggb",
      "oooooooooooo",
    ],
  },
  {
    name: "Комбінація",
    parSeconds: 145,
    rows: [
      "s.rrrrrrrr.s",
      "prrxrrrrxrrp",
      ">.oooo..oooo.",
      "y?yyyyyyyy?y",
      "obooxooxoobo",
      ">gggg....gggg",
      "pppppppppppp",
    ],
  },
  {
    name: "Тай-брейк",
    parSeconds: 155,
    rows: [
      "rrrrrrrrrrrr",
      "rsrrxrrxrrsr",
      "oooooooooooo",
      ">pp..pppp..pp",
      "y?yybyybyy?y",
      "xoooooooooox",
      "gggggggggggg",
    ],
  },
  {
    name: "Фінал",
    parSeconds: 170,
    rows: [
      "ssrrrrrrrrss",
      "rrxrrpprrxrr",
      ">.pppppppppp.",
      "oo?oooooo?oo",
      "rbrrxrrxrrbr",
      ">oooo....oooo",
      "yyyyyyyyyyyy",
      "gggggggggggg",
    ],
  },
];

export const TB_CLASSIC_LEVEL_COUNT = TB_CLASSIC_LEVELS.length;

/** A parsed row: whether it moves + the brick type (or null) of each column. */
export interface TbParsedRow {
  moving: boolean;
  cells: (string | null)[];
}

export const parseTbRow = (row: string): TbParsedRow => {
  const moving = row.startsWith(">");
  const body = moving ? row.slice(1) : row;
  if (body.length !== TB_GRID.cols) throw new Error(`Level row must have ${TB_GRID.cols} columns: "${row}"`);
  return {
    moving,
    cells: [...body].map((c) => {
      if (c === ".") return null;
      const type = TB_BRICK_BY_CHAR[c];
      if (!type) throw new Error(`Unknown brick "${c}"`);
      return type;
    }),
  };
};

// --- Endless generation -----------------------------------------------------------------------

/** Brick characters by tier; later levels draw from higher tiers more often. */
const TIERS = ["gy", "yob", "or?x", "rpx?", "rps"] as const;

/**
 * A symmetric layout for Endless level `n` (1-based), drawn from the game's seeded RNG so the
 * server's replay builds exactly the same bricks.
 */
export function generateTbLevel(n: number, rng: () => number): TbLevelDef {
  const rows = Math.min(TB_GRID.maxRows, 3 + Math.floor((n + 1) / 2));
  const half = TB_GRID.cols / 2;
  const out: string[] = [];
  const maxTier = Math.min(TIERS.length - 1, Math.floor((n - 1) / 2));
  for (let r = 0; r < rows; r++) {
    // Upper rows are tougher.
    const tierBias = Math.max(0, maxTier - Math.floor((r * maxTier) / Math.max(1, rows - 1)));
    const gapChance = r === rows - 1 ? 0 : 0.08 + Math.min(0.15, n * 0.01);
    const left: string[] = [];
    for (let c = 0; c < half; c++) {
      if (rng() < gapChance) { left.push("."); continue; }
      const tier = Math.min(TIERS.length - 1, Math.max(0, tierBias - (rng() < 0.4 ? 1 : 0)));
      let chars: string = TIERS[tier]!;
      // Steel only in the top rows, and never more than a sprinkle.
      if (r > 1) chars = chars.replace("s", "");
      left.push(chars[Math.floor(rng() * chars.length)]!);
    }
    const body = [...left, ...[...left].reverse()].join("");
    const moving = n >= 5 && r > 0 && r < rows - 1 && body.includes(".") && rng() < Math.min(0.35, n * 0.025);
    out.push(`${moving ? ">" : ""}${body}`);
  }
  // A level always has something to break.
  if (!out.some((row) => /[gyorbpx?]/.test(row))) out[out.length - 1] = "g".repeat(TB_GRID.cols);
  return { name: `Endless ${n}`, rows: out, parSeconds: 60 + rows * 15 };
}

/** Par time in ticks. */
export const tbParTicks = (def: TbLevelDef): number => def.parSeconds * TB_TICKS_PER_SECOND;
