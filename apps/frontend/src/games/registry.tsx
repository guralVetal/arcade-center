import type { ComponentType, ReactNode } from "react";
import {
  G2048_LEVELS,
  MEMORY_LEVELS,
  MEMORY_THEMES,
  MEMORY_THEME_CODES,
  MINESWEEPER_LEVELS,
  SPACE_LEVELS,
  SPACE_MODES,
  SPACE_PLAYABLE_MODES,
  TB_CLASSIC_LEVEL_COUNT,
  TB_DIFFICULTIES,
  TB_MODES,
  TB_MODE_CODES,
  DH_DIFFICULTIES,
  DH_LEVEL_COUNT,
  SUDOKU_LEVELS,
  SIMON_DIFFICULTIES,
  SIMON_MODES,
  SIMON_PLAYABLE_MODES,
  SIMON_VICTORY_ROUNDS,
  PB_MODES,
  PB_MODE_CODES,
  PB_TABLES,
  pbTable,
  type GameCode,
  type GameResultRow,
  type GameStatistics,
  type MemoryThemeCode,
  type ProfileGameStats,
  type SimonMode,
  type PbMode,
  TD_DIFFICULTIES,
  TD_DIFFICULTY,
  TD_MODES,
  TD_MODE_INFO,
  tdChallenge,
  tdDifficultyByLevel,
  type TdMode,
} from "@pkg/shared";
import { PIECE_COLORS } from "../components/games/cube-lines/colors.js";
import { MinesweeperStatsSection } from "../components/games/minesweeper/MinesweeperStatsSection.js";
import { Stats2048Section } from "../components/games/g2048/Stats2048Section.js";
import { MemoryStatsSection } from "../components/games/memory/MemoryStatsSection.js";
import { SpaceStatsSection } from "../components/games/space-shooter/SpaceStatsSection.js";
import { BreakoutStatsSection } from "../components/games/tennis-breakout/BreakoutStatsSection.js";
import { DotHunterStatsSection } from "../components/games/dot-hunter/DotHunterStatsSection.js";
import { SudokuStatsSection } from "../components/games/sudoku/SudokuStatsSection.js";
import { SimonStatsSection } from "../components/games/simon-says/SimonStatsSection.js";
import { PinballStatsSection } from "../components/games/pinball/PinballStatsSection.js";
import { TdStatsSection } from "../components/games/tower-defense/TdStatsSection.js";

/**
 * Catalog of games shown on /games. To add a game: add an entry here (status "soon" until it
 * has a page), and once it is playable give it a `path` and a backend `GameCode`.
 */
export interface GameCatalogEntry {
  /** Stable id; equals the backend game code for playable games. */
  code: string;
  title: string;
  description: string;
  status: "available" | "soon";
  /** Route of the game page (playable games only). */
  path?: string;
  /** Backend code — enables statistics and leaderboard for the game. */
  serverCode?: GameCode;
  illustration: ReactNode;
  /** Statistic cards shown on the personal statistics page, in order. */
  statCards?: StatCard[];
  /** Extra leaderboard columns read from `LeaderboardEntry.extra`. */
  leaderboardColumns?: LeaderboardColumn[];
  /** Whether the history table shows the cleared-lines column. */
  showLines?: boolean;
  /** Game-specific third column of the history table. */
  historyColumn?: { title: string; render: (r: GameResultRow) => ReactNode };
  /** Difficulty levels — enables the difficulty filter on statistics and leaderboard pages. */
  difficulties?: { value: number; label: string }[];
  /** Extra section rendered on the statistics page (charts, per-level tables…). */
  StatsSection?: ComponentType<{ stats: GameStatistics }>;
  /**
   * Leaderboard is only meaningful per difficulty (e.g. different board sizes): no "all levels"
   * option, this level is selected by default.
   */
  leaderboardPerDifficulty?: { defaultDifficulty: number; note?: string };
  /**
   * Alternative rankings besides the best score: keys of `LeaderboardEntry.extra` the backend
   * accepts as `rankBy` (the first option, value "", is the score ranking).
   */
  leaderboardRankings?: { value: string; label: string }[];
  /** Card themes / skins — enables the theme filter on the statistics page. */
  themes?: { value: string; label: string }[];
  /**
   * Game modes stored in `details.mode` — enables the mode filter on the statistics page. The
   * leaderboard is then always read per mode (results of different modes are never compared).
   */
  modes?: { value: string; label: string }[];
  /** Explains how this game's leaderboard is ranked. */
  leaderboardNote?: string;
  /** Player profile: identity color, icon and the game's statistic cards. */
  profile?: GameProfileConfig;
}

/**
 * How a game appears in the player profile. Colors are fixed categorical slots per game (never
 * cycled), so a game keeps its color in every chart and card.
 */
export interface GameProfileConfig {
  color: string;
  colorDark: string;
  icon: string;
  stats: ProfileStatCard[];
}

/** A profile statistic; `null` = not applicable / no data yet ("—"). */
export interface ProfileStatCard {
  key: string;
  label: string;
  format?: "number" | "duration" | "percent";
  value: (g: ProfileGameStats) => number | null;
}

const base = (key: keyof ProfileGameStats) => (g: ProfileGameStats) => Number(g[key] ?? 0);
const extra = (key: string) => (g: ProfileGameStats) => (g.extra[key] === undefined ? null : Number(g.extra[key]));
/** An aggregate that only exists once something happened (e.g. best time needs a win). */
const extraIfAny = (key: string, when: (g: ProfileGameStats) => boolean) =>
  (g: ProfileGameStats) => (when(g) ? Number(g.extra[key] ?? 0) : null);
const hasWins = (g: ProfileGameStats) => (g.wins ?? 0) > 0;
const hasPresses = (g: ProfileGameStats) => Number(g.extra.correctPresses ?? 0) > 0;
const winRate = (g: ProfileGameStats) => {
  const played = (g.wins ?? 0) + (g.losses ?? 0);
  return played > 0 ? Math.round(((g.wins ?? 0) / played) * 100) : null;
};

export interface LeaderboardColumn {
  key: string;
  title: string;
  format?: "number" | "duration";
  /** Only meaningful within one difficulty (e.g. best time) — hidden for "all levels". */
  requiresDifficulty?: boolean;
}

/** A statistics card: a base aggregate, a game-specific one, or a value derived from both. */
export interface StatCard {
  key: string;
  label: string;
  source: "base" | "extra" | "derived";
  format?: "number" | "duration" | "percent";
  compute?: (stats: GameStatistics) => number;
}

const BASE_CARDS: StatCard[] = [
  { key: "gamesPlayed", label: "Зіграно партій", source: "base" },
  { key: "bestScore", label: "Найкращий результат", source: "base" },
  { key: "averageScore", label: "Середній результат", source: "base" },
];

const Block = ({ x, y, color, size = 18 }: { x: number; y: number; color: string; size?: number }) => (
  <rect x={x * size} y={y * size} width={size - 2} height={size - 2} rx={3} fill={color} />
);

const CubeLinesArt = () => (
  <svg viewBox="0 0 180 126" role="img" aria-label="CubeLines">
    {/* T */}
    <Block x={1} y={1} color={PIECE_COLORS.T} /><Block x={0} y={2} color={PIECE_COLORS.T} />
    <Block x={1} y={2} color={PIECE_COLORS.T} /><Block x={2} y={2} color={PIECE_COLORS.T} />
    {/* I falling */}
    <Block x={5} y={0} color={PIECE_COLORS.I} /><Block x={5} y={1} color={PIECE_COLORS.I} />
    <Block x={5} y={2} color={PIECE_COLORS.I} /><Block x={5} y={3} color={PIECE_COLORS.I} />
    {/* stack */}
    {[0, 1, 2, 3, 4, 6, 7, 8, 9].map((x) => (
      <Block key={`a${x}`} x={x} y={5} color={x < 3 ? PIECE_COLORS.L : x < 5 ? PIECE_COLORS.O : PIECE_COLORS.S} />
    ))}
    {[0, 1, 3, 4, 6, 7, 8, 9].map((x) => (
      <Block key={`b${x}`} x={x} y={6} color={x < 2 ? PIECE_COLORS.Z : x < 5 ? PIECE_COLORS.J : PIECE_COLORS.O} />
    ))}
    <Block x={8} y={4} color={PIECE_COLORS.Z} /><Block x={9} y={4} color={PIECE_COLORS.Z} />
  </svg>
);

const SnakeArt = () => (
  <svg viewBox="0 0 180 126" role="img" aria-label="Snake">
    <path d="M20 100 H100 V40 H150" stroke="#22c55e" strokeWidth="14" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="150" cy="40" r="9" fill="#16a34a" />
    <circle cx="60" cy="40" r="7" fill="#ef4444" />
  </svg>
);

const MinesweeperArt = () => (
  <svg viewBox="0 0 180 126" role="img" aria-label="Minesweeper">
    {Array.from({ length: 15 }, (_, i) => (
      <rect key={i} x={30 + (i % 5) * 25} y={18 + Math.floor(i / 5) * 32} width="22" height="28" rx="3" fill={i === 7 ? "#334155" : "#64748b"} />
    ))}
    <circle cx="91" cy="64" r="7" fill="#0f172a" />
    <text x="43" y="40" fill="#60a5fa" fontSize="16" fontWeight="700">1</text>
    <text x="118" y="104" fill="#f97316" fontSize="16" fontWeight="700">2</text>
  </svg>
);

const Game2048Art = () => (
  <svg viewBox="0 0 180 126" role="img" aria-label="2048">
    {[["2", "#fde68a"], ["4", "#fcd34d"], ["8", "#fb923c"], ["16", "#f97316"], ["32", "#ef4444"], ["2048", "#eab308"]].map(([n, c], i) => (
      <g key={n}>
        <rect x={22 + (i % 3) * 48} y={14 + Math.floor(i / 3) * 52} width="42" height="46" rx="6" fill={c} />
        <text x={43 + (i % 3) * 48} y={43 + Math.floor(i / 3) * 52} textAnchor="middle" fontSize={n!.length > 2 ? 12 : 18} fontWeight="700" fill="#1f2937">{n}</text>
      </g>
    ))}
  </svg>
);

const MemoryArt = () => (
  <svg viewBox="0 0 180 126" role="img" aria-label="Memory Game">
    {Array.from({ length: 8 }, (_, i) => {
      const x = 16 + (i % 4) * 38;
      const y = 10 + Math.floor(i / 4) * 54;
      const face = ({ 1: "🦊", 6: "🦊", 3: "🍓" } as Record<number, string>)[i];
      return (
        <g key={i}>
          <rect x={x} y={y} width="33" height="48" rx="6" fill={face ? "#f8fafc" : "#7c3aed"} stroke={face && i !== 3 ? "#4ade80" : "#a78bfa"} strokeWidth="2" />
          {face
            ? <text x={x + 16.5} y={y + 32} textAnchor="middle" fontSize="20">{face}</text>
            : <text x={x + 16.5} y={y + 31} textAnchor="middle" fontSize="18" fontWeight="700" fill="#ddd6fe">?</text>}
        </g>
      );
    })}
  </svg>
);

const SpaceShooterArt = () => (
  <svg viewBox="0 0 180 126" role="img" aria-label="Space Shooter">
    <defs>
      <radialGradient id="ss-neb" cx="30%" cy="30%" r="70%">
        <stop offset="0" stopColor="#7c3aed" stopOpacity="0.55" />
        <stop offset="1" stopColor="#020617" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="ss-hull" x1="0" x2="1">
        <stop offset="0" stopColor="#64748b" /><stop offset="0.5" stopColor="#f8fafc" /><stop offset="1" stopColor="#64748b" />
      </linearGradient>
      <linearGradient id="ss-flame" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#ffffff" /><stop offset="0.4" stopColor="#38bdf8" /><stop offset="1" stopColor="#6366f1" stopOpacity="0" />
      </linearGradient>
    </defs>
    <rect width="180" height="126" rx="8" fill="#030712" />
    <rect width="180" height="126" rx="8" fill="url(#ss-neb)" />
    {[[14, 12], [40, 30], [150, 18], [120, 50], [168, 80], [22, 70], [70, 10], [100, 100], [8, 110], [160, 112]].map(([x, y], i) => (
      <circle key={i} cx={x} cy={y} r={i % 3 ? 0.9 : 1.4} fill="#e2e8f0" opacity={i % 2 ? 0.6 : 1} />
    ))}
    <polygon points="132,22 146,18 156,28 152,42 138,44 128,34" fill="#78716c" stroke="#292524" />
    <circle cx="142" cy="30" r="3" fill="#57534e" />
    <polygon points="30,34 38,30 44,38 38,46 30,44" fill="#a8a29e" stroke="#44403c" />
    <g transform="translate(118 62)">
      <polygon points="0,10 -4,4 -12,-2 -12,-6 -4,-4 -2,-9 2,-9 4,-4 12,-6 12,-2 4,4" fill="#ef4444" stroke="#fca5a5" strokeWidth="0.8" />
    </g>
    <ellipse cx="60" cy="56" rx="11" ry="5" fill="#16a34a" stroke="#86efac" />
    <ellipse cx="60" cy="53" rx="5" ry="4" fill="#bbf7d0" opacity="0.8" />
    <line x1="84" y1="78" x2="84" y2="58" stroke="#38bdf8" strokeWidth="2.5" strokeLinecap="round" />
    <line x1="96" y1="72" x2="96" y2="50" stroke="#38bdf8" strokeWidth="2.5" strokeLinecap="round" />
    <circle cx="118" cy="62" r="13" fill="none" stroke="#fde68a" strokeOpacity="0.5" />
    <g transform="translate(90 98)">
      <polygon points="-3,14 3,14 0,26" fill="url(#ss-flame)" />
      <polygon points="0,-16 4,-8 18,6 18,10 6,8 3,13 -3,13 -6,8 -18,10 -18,6 -4,-8" fill="url(#ss-hull)" stroke="#22d3ee" strokeWidth="1" />
      <ellipse cx="0" cy="-4" rx="2.5" ry="5" fill="#38bdf8" />
    </g>
    <rect x="34" y="92" width="14" height="14" rx="3" fill="#0f172a" stroke="#22d3ee" />
    <text x="41" y="103" textAnchor="middle" fontSize="10" fontWeight="700" fill="#e0f2fe">S</text>
  </svg>
);

const DotHunterArt = () => (
  <svg viewBox="0 0 180 126" role="img" aria-label="DotHunter">
    <rect width="180" height="126" rx="8" fill="#04050d" />
    <g fill="none" stroke="#60a5fa" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" opacity="0.9">
      <rect x="8" y="8" width="164" height="110" rx="6" />
      <path d="M30 30 H70 M110 30 H150 M30 30 V52 M150 30 V52 M60 52 H120 M90 52 V74 M30 96 H70 M110 96 H150 M30 74 V96 M150 74 V96" />
    </g>
    <g fill="#ffe9c4">
      {[40, 52, 64, 76, 88, 100, 112, 124].map((x) => <circle key={x} cx={x} cy="63" r="2" />)}
    </g>
    <circle cx="140" cy="63" r="5" fill="#fff6dc" />
    <path d="M28 63 L40.1 56 A14 14 0 1 0 40.1 70 Z" fill="#ffc93c" />
    <ellipse cx="29" cy="55" rx="2.6" ry="1.8" fill="#1f1300" />
    <g transform="translate(150 88)">
      <path d="M-10 6 V-2 A10 10 0 0 1 10 -2 V6 L6.5 3 L3.3 6 L0 3 L-3.3 6 L-6.5 3 Z" fill="#ff3b5c" />
      <circle cx="-3.5" cy="-2" r="2.6" fill="#fff" /><circle cx="3.5" cy="-2" r="2.6" fill="#fff" />
      <circle cx="-4.5" cy="-2" r="1.2" fill="#1e3a8a" /><circle cx="2.5" cy="-2" r="1.2" fill="#1e3a8a" />
    </g>
    <g transform="translate(118 36)">
      <path d="M-10 6 V-2 A10 10 0 0 1 10 -2 V6 L6.5 3 L3.3 6 L0 3 L-3.3 6 L-6.5 3 Z" fill="#2f3dff" />
      <rect x="-5" y="-4" width="3" height="3" fill="#fde68a" /><rect x="2" y="-4" width="3" height="3" fill="#fde68a" />
    </g>
  </svg>
);

const TennisBreakoutArt = () => (
  <svg viewBox="0 0 180 126" role="img" aria-label="Tennis Breakout">
    <defs>
      <linearGradient id="tb-court" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#1e3a8a" /><stop offset="1" stopColor="#1d4ed8" />
      </linearGradient>
      <radialGradient id="tb-ball" cx="35%" cy="35%" r="70%">
        <stop offset="0" stopColor="#f7fee7" /><stop offset="0.5" stopColor="#d9f99d" /><stop offset="1" stopColor="#65a30d" />
      </radialGradient>
    </defs>
    <rect width="180" height="126" rx="8" fill="#14532d" />
    <rect x="8" y="4" width="164" height="122" fill="url(#tb-court)" />
    <g fill="none" stroke="#fff" strokeOpacity="0.45" strokeWidth="1.2">
      <rect x="14" y="8" width="152" height="122" />
      <line x1="34" y1="8" x2="34" y2="126" /><line x1="146" y1="8" x2="146" y2="126" />
      <line x1="34" y1="98" x2="146" y2="98" /><line x1="90" y1="72" x2="90" y2="98" />
    </g>
    <line x1="8" y1="72" x2="172" y2="72" stroke="#e2e8f0" strokeOpacity="0.5" strokeWidth="2" strokeDasharray="2 2" />
    {[["#ef4444", "#f97316", "#facc15", "#22c55e", "#3b82f6", "#a855f7", "#ef4444", "#f97316"],
      ["#f97316", "#facc15", "#14b8a6", "#22c55e", "#fb7185", "#22c55e", "#facc15", "#3b82f6"],
      ["#22c55e", "#22c55e", "#facc15", "", "#22c55e", "#a855f7", "#22c55e", "#22c55e"]].map((row, r) =>
      row.map((c, i) => c && <rect key={`${r}-${i}`} x={18 + i * 18.4} y={14 + r * 11} width="16" height="9" rx="2" fill={c} stroke="#0f172a" strokeOpacity="0.4" />))}
    <circle cx="104" cy="62" r="5" fill="url(#tb-ball)" />
    <path d="M100.5 59 q3.5 3 0 6.5 M107.5 59 q-3.5 3 0 6.5" stroke="#fff" strokeWidth="0.8" fill="none" />
    <circle cx="98" cy="68" r="3.5" fill="#d9f99d" opacity="0.25" />
    <circle cx="93" cy="73" r="2.5" fill="#d9f99d" opacity="0.15" />
    <g transform="translate(84 108)">
      <rect x="-3" y="5" width="6" height="16" rx="2" fill="#3f3f46" />
      <ellipse rx="22" ry="6.5" fill="#0f172a" fillOpacity="0.35" stroke="#e11d48" strokeWidth="2.2" />
      <g stroke="#f8fafc" strokeOpacity="0.7" strokeWidth="0.6">
        {[-14, -7, 0, 7, 14].map((x) => <line key={x} x1={x} y1="-5" x2={x} y2="5" />)}
        <line x1="-19" y1="-2" x2="19" y2="-2" /><line x1="-19" y1="2" x2="19" y2="2" />
      </g>
    </g>
    <rect x="140" y="88" width="22" height="9" rx="4.5" fill="#22c55e" stroke="#fff" strokeWidth="0.8" />
    <text x="151" y="95" textAnchor="middle" fontSize="7" fontWeight="700" fill="#0f172a">↔</text>
  </svg>
);

const SUDOKU_ART_GRID = "53..7....6..195....98....6.8...6...34..8.3..17...2...6.6....28....419..5....8..79";
const SudokuArt = () => (
  <svg viewBox="0 0 180 126" role="img" aria-label="Sudoku">
    <rect width="180" height="126" rx="8" fill="#0f172a" />
    <g transform="translate(42 6)">
      <rect width="114" height="114" rx="4" fill="#f8fafc" />
      <rect x={38} y={38} width="38" height="38" fill="#dbeafe" />
      {[...SUDOKU_ART_GRID].map((ch, i) => ch !== "." && (
        <text key={i} x={(i % 9) * 12.67 + 6.3} y={Math.floor(i / 9) * 12.67 + 10} textAnchor="middle" fontSize="8.5" fontWeight="700"
          fill={i === 40 ? "#2563eb" : "#1e293b"}>{ch}</text>
      ))}
      {Array.from({ length: 10 }, (_, k) => (
        <g key={k} stroke="#334155" strokeWidth={k % 3 === 0 ? 1.6 : 0.4}>
          <line x1={k * 12.67} y1="0" x2={k * 12.67} y2="114" />
          <line x1="0" y1={k * 12.67} x2="114" y2={k * 12.67} />
        </g>
      ))}
    </g>
    <g fill="#38bdf8" fontSize="7" fontWeight="700">
      <text x="10" y="30">1 4 7</text>
      <text x="10" y="44" fill="#94a3b8">2 5 8</text>
      <text x="10" y="58">3 6 9</text>
    </g>
    <path d="M14 78 l6 6 l10 -12" stroke="#4ade80" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const SIMON_ART_PADS = [
  { x: 52, y: 13, color: "#22c55e", lit: false },
  { x: 92, y: 13, color: "#ef4444", lit: true },
  { x: 52, y: 53, color: "#eab308", lit: false },
  { x: 92, y: 53, color: "#3b82f6", lit: false },
];

const PinballArt = () => (
  <svg viewBox="0 0 180 126" role="img" aria-label="Pinball">
    <defs>
      <linearGradient id="pb-art-bg" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#1e1b4b" />
        <stop offset="1" stopColor="#0b1026" />
      </linearGradient>
    </defs>
    <rect width="180" height="126" rx="8" fill="#020617" />
    <path d="M52 122 V40 A38 38 0 0 1 128 40 V122 Z" fill="url(#pb-art-bg)" stroke="#22d3ee" strokeWidth="2" />
    <circle cx="76" cy="46" r="8" fill="#0f172a" stroke="#38bdf8" strokeWidth="2.5" />
    <circle cx="104" cy="46" r="8" fill="#0f172a" stroke="#38bdf8" strokeWidth="2.5" />
    <circle cx="90" cy="64" r="9" fill="#f472b6" opacity="0.9" />
    <circle cx="90" cy="64" r="13" fill="#f472b6" opacity="0.25" />
    <path d="M62 84 L62 98 L74 104 Z M118 84 L118 98 L106 104 Z" fill="#f0abfc" opacity="0.6" />
    <path d="M70 110 L86 116" stroke="#f0abfc" strokeWidth="5" strokeLinecap="round" />
    <path d="M110 110 L96 104" stroke="#f0abfc" strokeWidth="5" strokeLinecap="round" />
    <circle cx="98" cy="88" r="4.5" fill="#e2e8f0" />
    <path d="M94 92 l-8 8" stroke="#bae6fd" strokeWidth="2" opacity="0.5" strokeLinecap="round" />
    <text x="146" y="42" fontSize="13" fontWeight="800" fill="#fde047">×5</text>
    <text x="22" y="70" fontSize="16">⭐</text>
  </svg>
);

const TowerDefenseArt = () => (
  <svg viewBox="0 0 180 126" role="img" aria-label="Tower Defense">
    <rect width="180" height="126" rx="8" fill="#3f7d3a" />
    <path d="M-4 30 H52 V96 H112 V40 H184" fill="none" stroke="#8b6b3d" strokeWidth="22" strokeLinejoin="round" />
    <path d="M-4 30 H52 V96 H112 V40 H184" fill="none" stroke="#c8a66a" strokeWidth="17" strokeLinejoin="round" />
    <rect x="70" y="52" width="22" height="22" rx="4" fill="#57534e" />
    <path d="M68 54 L81 38 L94 54 Z" fill="#65a30d" />
    <rect x="128" y="70" width="22" height="22" rx="4" fill="#57534e" />
    <circle cx="139" cy="72" r="9" fill="#a78bfa" />
    <path d="M139 72 L120 50 L126 46 L112 38" stroke="#ede9fe" strokeWidth="2" fill="none" />
    <circle cx="112" cy="40" r="7" fill="#c084fc" />
    <circle cx="52" cy="70" r="6" fill="#ef4444" />
    <circle cx="30" cy="30" r="6" fill="#facc15" />
    <rect x="18" y="92" width="22" height="22" rx="4" fill="#57534e" />
    <path d="M22 94 L36 94 L29 82 Z" fill="#67e8f9" />
    <rect x="158" y="24" width="18" height="20" fill="#cbd5e1" />
    <path d="M167 24 V12 L176 16 L167 20" fill="#ef4444" />
  </svg>
);

const SimonArt = () => (
  <svg viewBox="0 0 180 126" role="img" aria-label="Simon Says">
    <rect width="180" height="126" rx="8" fill="#0b1020" />
    <rect x="44" y="5" width="92" height="92" rx="16" fill="#111827" stroke="#334155" strokeWidth="1.5" />
    {SIMON_ART_PADS.map((p) => (
      <g key={p.color}>
        {p.lit && <rect x={p.x - 4} y={p.y - 4} width="44" height="44" rx="12" fill={p.color} opacity="0.35" />}
        <rect x={p.x} y={p.y} width="36" height="36" rx="9" fill={p.color} opacity={p.lit ? 1 : 0.55} />
      </g>
    ))}
    <g fill="#94a3b8">
      {[62, 76, 90, 104, 118].map((x, i) => <circle key={x} cx={x} cy="111" r="4" fill={i < 3 ? "#4ade80" : "#334155"} />)}
    </g>
    <path d="M150 22 q8 6 0 12 M156 16 q14 12 0 24" stroke="#f87171" strokeWidth="2.2" fill="none" strokeLinecap="round" />
  </svg>
);

const memoryThemeTitle = (code: unknown): string =>
  MEMORY_THEMES[code as MemoryThemeCode]?.title ?? "—";

export const gamesCatalog: GameCatalogEntry[] = [
  {
    code: "cube-lines",
    title: "CubeLines",
    description: "Класичні падаючі фігури: складайте лінії, піднімайтеся рівнями та змагайтеся за рекорд.",
    status: "available",
    path: "/games/cube-lines",
    serverCode: "cube-lines",
    illustration: <CubeLinesArt />,
    showLines: true,
    profile: {
      color: "#2a78d6", colorDark: "#3987e5", icon: "🧱",
      stats: [
        { key: "gamesPlayed", label: "Зіграно партій", value: base("gamesPlayed") },
        { key: "bestScore", label: "Найкращий рахунок", value: base("bestScore") },
        { key: "totalLines", label: "Очищено ліній", value: base("totalLines") },
        { key: "maxLevel", label: "Найвищий рівень", value: base("maxLevel") },
        { key: "averageScore", label: "Середній рахунок", value: base("averageScore") },
        { key: "totalDurationSeconds", label: "Час у грі", format: "duration", value: base("totalDurationSeconds") },
        { key: "recordsSet", label: "Встановлено рекордів", value: base("recordsSet") },
      ],
    },
    statCards: [
      ...BASE_CARDS,
      { key: "totalLines", label: "Очищено ліній", source: "base" },
      { key: "maxLevel", label: "Найвищий рівень", source: "base" },
      { key: "totalDurationSeconds", label: "Час у грі", source: "base", format: "duration" },
      { key: "quads", label: "Очищено 4 лінії разом", source: "extra" },
      { key: "piecesPlaced", label: "Фігур розміщено", source: "extra" },
    ],
  },
  {
    code: "snake",
    title: "Snake",
    description: "Класична гра зі змійкою: збирайте їжу, збільшуйте довжину та уникайте зіткнень.",
    status: "available",
    path: "/games/snake",
    serverCode: "snake",
    illustration: <SnakeArt />,
    profile: {
      color: "#eb6834", colorDark: "#d95926", icon: "🐍",
      stats: [
        { key: "gamesPlayed", label: "Зіграно партій", value: base("gamesPlayed") },
        { key: "bestScore", label: "Найкращий рахунок", value: base("bestScore") },
        { key: "maxLength", label: "Найдовша змійка", value: extra("maxLength") },
        { key: "food", label: "Зібрано їжі", value: (g) => Number(g.extra.foodEaten ?? 0) + Number(g.extra.bonusEaten ?? 0) },
        { key: "maxLevel", label: "Найвищий рівень", value: base("maxLevel") },
        { key: "averageScore", label: "Середній рахунок", value: base("averageScore") },
        { key: "totalDurationSeconds", label: "Час у грі", format: "duration", value: base("totalDurationSeconds") },
      ],
    },
    statCards: [
      ...BASE_CARDS,
      { key: "maxLength", label: "Найдовша змійка", source: "extra" },
      { key: "foodEaten", label: "З'їдено яблук", source: "extra" },
      { key: "bonusEaten", label: "Бонусних фруктів", source: "extra" },
      { key: "maxLevel", label: "Найвищий рівень", source: "base" },
      { key: "averageDurationSeconds", label: "Середня тривалість", source: "base", format: "duration" },
      { key: "totalDurationSeconds", label: "Час у грі", source: "base", format: "duration" },
      { key: "comboPoints", label: "Бонус за серії", source: "extra" },
      { key: "milestonePoints", label: "Бонус за довжину", source: "extra" },
      { key: "bestCombo", label: "Найдовша серія", source: "extra" },
    ],
    leaderboardColumns: [{ key: "maxLength", title: "Макс. довжина" }],
  },
  {
    code: "minesweeper",
    title: "Minesweeper (Сапер)",
    description: "Логічна гра: відкрийте всі безпечні клітинки за числовими підказками й не натрапте на міни.",
    status: "available",
    path: "/games/minesweeper",
    serverCode: "minesweeper",
    illustration: <MinesweeperArt />,
    profile: {
      color: "#1baf7a", colorDark: "#199e70", icon: "💣",
      stats: [
        { key: "gamesPlayed", label: "Зіграно партій", value: base("gamesPlayed") },
        { key: "wins", label: "Перемог", value: (g) => g.wins },
        { key: "winRate", label: "Відсоток перемог", format: "percent", value: winRate },
        { key: "averageWinSeconds", label: "Середній час перемоги", format: "duration", value: extraIfAny("averageWinSeconds", hasWins) },
        { key: "revealed", label: "Відкрито клітинок", value: extra("revealed") },
        { key: "flagsPlaced", label: "Встановлено прапорців", value: extra("flagsPlaced") },
      ],
    },
    difficulties: MINESWEEPER_LEVELS.map((l) => ({ value: l.level, label: `${l.level} · ${l.name}` })),
    statCards: [
      { key: "gamesPlayed", label: "Зіграно партій", source: "base" },
      { key: "wins", label: "Перемог", source: "extra" },
      {
        key: "losses", label: "Програшів", source: "derived",
        compute: (s) => s.gamesPlayed - (s.extra.wins ?? 0),
      },
      {
        key: "winRate", label: "Відсоток перемог", source: "derived", format: "percent",
        compute: (s) => (s.gamesPlayed ? Math.round(((s.extra.wins ?? 0) / s.gamesPlayed) * 100) : 0),
      },
      { key: "bestScore", label: "Найкращий результат", source: "base" },
      { key: "averageScore", label: "Середній результат", source: "base" },
      { key: "averageWinSeconds", label: "Середній час перемоги", source: "extra", format: "duration" },
      { key: "minesFound", label: "Знайдено мін", source: "extra" },
      { key: "flagsPlaced", label: "Встановлено прапорців", source: "extra" },
      { key: "totalDurationSeconds", label: "Час у грі", source: "base", format: "duration" },
    ],
    historyColumn: {
      title: "Результат",
      render: (r) => (r.details?.won === true ? "🎉 Перемога" : "💥 Програш"),
    },
    leaderboardColumns: [
      { key: "bestTime", title: "Найкращий час", format: "duration", requiresDifficulty: true },
      { key: "wins", title: "Перемог" },
    ],
    StatsSection: MinesweeperStatsSection,
  },
  {
    code: "2048",
    title: "2048",
    description: "Логічна гра: об'єднуйте плитки з однаковими числами, щоб отримати 2048 або встановити максимальний рекорд.",
    status: "available",
    path: "/games/2048",
    serverCode: "2048",
    illustration: <Game2048Art />,
    profile: {
      color: "#eda100", colorDark: "#c98500", icon: "🔢",
      stats: [
        { key: "gamesPlayed", label: "Зіграно партій", value: base("gamesPlayed") },
        { key: "bestScore", label: "Найкращий рахунок", value: base("bestScore") },
        { key: "maxTile", label: "Найбільша плитка", value: extra("maxTile") },
        { key: "tiles2048", label: "Плиток 2048 і вище", value: extra("tiles2048") },
        { key: "averageScore", label: "Середній рахунок", value: base("averageScore") },
        { key: "maxMoves", label: "Найбільше ходів за партію", value: extra("maxMoves") },
        { key: "totalDurationSeconds", label: "Час у грі", format: "duration", value: base("totalDurationSeconds") },
      ],
    },
    difficulties: G2048_LEVELS.map((l) => ({ value: l.level, label: `${l.level} · ${l.name}` })),
    leaderboardPerDifficulty: { defaultDifficulty: 3 },
    statCards: [
      { key: "gamesPlayed", label: "Зіграно партій", source: "base" },
      { key: "bestScore", label: "Найкращий рахунок", source: "base" },
      { key: "averageScore", label: "Середній рахунок", source: "base" },
      { key: "maxTile", label: "Найбільша плитка", source: "extra" },
      { key: "tiles2048", label: "Створено плиток 2048", source: "extra" },
      { key: "wins", label: "Перемог", source: "extra" },
      {
        key: "winRate", label: "Відсоток перемог", source: "derived", format: "percent",
        compute: (st) => (st.gamesPlayed ? Math.round(((st.extra.wins ?? 0) / st.gamesPlayed) * 100) : 0),
      },
      { key: "averageMoves", label: "Середня к-сть ходів", source: "extra" },
      { key: "totalDurationSeconds", label: "Загальний час гри", source: "base", format: "duration" },
      { key: "hintsUsed", label: "Використано підказок", source: "extra" },
    ],
    historyColumn: {
      title: "Макс. плитка",
      render: (r) => `${Number(r.details?.maxTile ?? 0)}${r.details?.won === true ? " 🏆" : ""}`,
    },
    leaderboardColumns: [
      { key: "maxTile", title: "Найбільша плитка" },
      { key: "wins", title: "Перемог" },
    ],
    StatsSection: Stats2048Section,
  },
  {
    code: "memory",
    title: "Memory Game",
    description: "Гра на розвиток пам'яті: знаходьте однакові пари карток, запам'ятовуючи їхнє розташування.",
    status: "available",
    path: "/games/memory",
    serverCode: "memory",
    illustration: <MemoryArt />,
    profile: {
      color: "#e87ba4", colorDark: "#d55181", icon: "🃏",
      stats: [
        { key: "gamesPlayed", label: "Зіграно партій", value: base("gamesPlayed") },
        { key: "wins", label: "Завершено партій", value: (g) => g.wins },
        { key: "bestScore", label: "Найкращий результат", value: base("bestScore") },
        { key: "minMoves", label: "Найменше ходів", value: extraIfAny("minMoves", hasWins) },
        { key: "bestWinSeconds", label: "Найкращий час", format: "duration", value: extraIfAny("bestWinSeconds", hasWins) },
        { key: "pairsFound", label: "Знайдено пар", value: extra("pairsFound") },
        { key: "averageMoves", label: "Середня к-сть ходів", value: extraIfAny("averageMoves", hasWins) },
        { key: "averageWinSeconds", label: "Середній час", format: "duration", value: extraIfAny("averageWinSeconds", hasWins) },
      ],
    },
    difficulties: MEMORY_LEVELS.map((l) => ({ value: l.level, label: `${l.level} · ${l.name}` })),
    leaderboardPerDifficulty: { defaultDifficulty: 1 },
    themes: MEMORY_THEME_CODES.map((code) => ({ value: code, label: MEMORY_THEMES[code].title })),
    statCards: [
      { key: "gamesPlayed", label: "Зіграно партій", source: "base" },
      { key: "wins", label: "Перемог", source: "extra" },
      {
        key: "winRate", label: "Відсоток перемог", source: "derived", format: "percent",
        compute: (s) => (s.gamesPlayed ? Math.round(((s.extra.wins ?? 0) / s.gamesPlayed) * 100) : 0),
      },
      { key: "bestScore", label: "Найкращий результат", source: "base" },
      { key: "averageScore", label: "Середній результат", source: "base" },
      { key: "bestWinSeconds", label: "Найкращий час", source: "extra", format: "duration" },
      { key: "averageWinSeconds", label: "Середній час", source: "extra", format: "duration" },
      { key: "minMoves", label: "Мінімум ходів", source: "extra" },
      { key: "averageMoves", label: "Середня к-сть ходів", source: "extra" },
      { key: "pairsFound", label: "Знайдено пар", source: "extra" },
      { key: "maxCombo", label: "Найбільше Combo", source: "extra" },
      { key: "hintsUsed", label: "Використано підказок", source: "extra" },
    ],
    historyColumn: {
      title: "Партія",
      render: (r) => (r.details?.won === true
        ? `🎉 ${Number(r.details.moves ?? 0)} ходів · ${memoryThemeTitle(r.details.theme)}`
        : `Не завершено · ${memoryThemeTitle(r.details?.theme)}`),
    },
    leaderboardColumns: [
      { key: "bestTime", title: "Найкращий час", format: "duration" },
      { key: "minMoves", title: "Мін. ходів" },
      { key: "wins", title: "Перемог" },
      { key: "maxCombo", title: "Макс. Combo" },
    ],
    leaderboardNote: "Лише завершені партії Classic. За однакових очок вище той, у кого кращий час, далі — менше ходів.",
    StatsSection: MemoryStatsSection,
  },
  {
    code: "space-shooter",
    title: "Space Shooter",
    description: "Космічна аркада, у якій необхідно керувати кораблем, знищувати астероїди та прибульців, ухилятися від атак і виживати в космічних битвах.",
    status: "available",
    path: "/games/space-shooter",
    serverCode: "space-shooter",
    illustration: <SpaceShooterArt />,
    profile: {
      color: "#7c6cf2", colorDark: "#6a59e0", icon: "🚀",
      stats: [
        { key: "gamesPlayed", label: "Зіграно партій", value: base("gamesPlayed") },
        { key: "bestScore", label: "Найкращий рахунок", value: base("bestScore") },
        { key: "maxWave", label: "Максимальна хвиля", value: extra("maxWave") },
        { key: "enemiesDestroyed", label: "Знищено ворогів", value: extra("enemiesDestroyed") },
        { key: "asteroidsDestroyed", label: "Знищено астероїдів", value: extra("asteroidsDestroyed") },
        { key: "bossesDefeated", label: "Переможено босів", value: extra("bossesDefeated") },
        { key: "longestSeconds", label: "Найдовше виживання", format: "duration", value: extra("longestSeconds") },
        { key: "totalDurationSeconds", label: "Час у грі", format: "duration", value: base("totalDurationSeconds") },
      ],
    },
    difficulties: SPACE_LEVELS.map((l) => ({ value: l.level, label: `${l.level} · ${l.name}` })),
    modes: SPACE_PLAYABLE_MODES.map((m) => ({ value: m, label: SPACE_MODES[m].title })),
    statCards: [
      { key: "gamesPlayed", label: "Зіграно партій", source: "base" },
      { key: "bestScore", label: "Найкращий рахунок", source: "base" },
      { key: "averageScore", label: "Середній рахунок", source: "base" },
      { key: "longestSeconds", label: "Найдовше виживання", source: "extra", format: "duration" },
      { key: "maxWave", label: "Максимальна хвиля", source: "extra" },
      { key: "enemiesDestroyed", label: "Знищено ворогів", source: "extra" },
      { key: "asteroidsDestroyed", label: "Знищено астероїдів", source: "extra" },
      { key: "bossesDefeated", label: "Переможено босів", source: "extra" },
      { key: "maxCombo", label: "Найкращий Combo", source: "extra" },
      { key: "bonusesCollected", label: "Зібрано бонусів", source: "extra" },
      { key: "totalDurationSeconds", label: "Час у грі", source: "base", format: "duration" },
    ],
    historyColumn: {
      title: "Партія",
      render: (r) => `${SPACE_MODES[(r.details?.mode as keyof typeof SPACE_MODES) ?? "classic"]?.title ?? "—"} · хвиля ${Number(r.details?.maxWave ?? 0)} · ${Number(r.details?.enemiesDestroyed ?? 0)} ворогів`,
    },
    leaderboardColumns: [
      { key: "maxWave", title: "Макс. хвиля" },
      { key: "enemiesDestroyed", title: "Знищено ворогів" },
      { key: "bossesDefeated", title: "Босів" },
      { key: "longestSeconds", title: "Час виживання", format: "duration" },
    ],
    leaderboardNote: "Рейтинг ведеться окремо для кожного режиму; оберіть рівень складності, щоб порівнювати лише однакові умови.",
    StatsSection: SpaceStatsSection,
  },
  {
    code: "tennis-breakout",
    title: "Tennis Breakout",
    description: "Теніс зустрічає Arkanoid: відбивайте тенісний м'яч ракеткою, розбивайте кольорові блоки, ловіть бонуси та проходьте 10 рівнів або грайте нескінченно.",
    status: "available",
    path: "/games/tennis-breakout",
    serverCode: "tennis-breakout",
    illustration: <TennisBreakoutArt />,
    profile: {
      color: "#84cc16", colorDark: "#65a30d", icon: "🎾",
      stats: [
        { key: "gamesPlayed", label: "Зіграно партій", value: base("gamesPlayed") },
        { key: "bestScore", label: "Найкращий рахунок", value: base("bestScore") },
        { key: "maxLevel", label: "Найвищий рівень", value: extra("maxLevel") },
        { key: "bricksDestroyed", label: "Знищено блоків", value: extra("bricksDestroyed") },
        { key: "victories", label: "Перемог у Classic", value: extra("victories") },
        { key: "maxCombo", label: "Найкращий Combo", value: extra("maxCombo") },
        { key: "totalDurationSeconds", label: "Час у грі", format: "duration", value: base("totalDurationSeconds") },
      ],
    },
    difficulties: TB_DIFFICULTIES.map((d) => ({ value: d.level, label: d.name })),
    modes: TB_MODE_CODES.map((m) => ({ value: m, label: TB_MODES[m].title })),
    statCards: [
      { key: "gamesPlayed", label: "Зіграно партій", source: "base" },
      { key: "bestScore", label: "Найкращий рахунок", source: "base" },
      { key: "averageScore", label: "Середній рахунок", source: "base" },
      { key: "maxLevel", label: "Найвищий рівень", source: "extra" },
      { key: "bricksDestroyed", label: "Знищено блоків", source: "extra" },
      { key: "levelsCompleted", label: "Пройдено рівнів", source: "extra" },
      { key: "maxCombo", label: "Найкращий Combo", source: "extra" },
      { key: "bonusesCollected", label: "Зібрано бонусів", source: "extra" },
      { key: "livesLost", label: "Втрачено життів", source: "extra" },
      { key: "totalDurationSeconds", label: "Час у грі", source: "base", format: "duration" },
    ],
    historyColumn: {
      title: "Партія",
      render: (r) => {
        const d = r.details ?? {};
        const mode = TB_MODES[(d.mode as keyof typeof TB_MODES) ?? "classic"]?.title ?? "—";
        return d.victory ? `${mode} · 🏆 перемога` : `${mode} · рівень ${Number(d.levelReached ?? r.level)} · ${Number(d.bricksDestroyed ?? 0)} блоків`;
      },
    },
    leaderboardColumns: [
      { key: "maxLevel", title: "Макс. рівень" },
      { key: "bricksDestroyed", title: "Блоків" },
      { key: "maxCombo", title: "Combo" },
      { key: "victories", title: "Перемог" },
    ],
    leaderboardNote: `Рейтинг ведеться окремо для Classic (${TB_CLASSIC_LEVEL_COUNT} рівнів) та Endless; оберіть складність, щоб порівнювати лише однакові умови.`,
    StatsSection: BreakoutStatsSection,
  },
  {
    code: "dot-hunter",
    title: "DotHunter",
    description: "Аркадний лабіринт: збирайте точки, ковтайте енергетичні кулі та ганяйтеся за наляканими привидами. Чотири привиди з різним AI, бонуси, 10 рівнів і нескінченне продовження.",
    status: "available",
    path: "/games/dot-hunter",
    serverCode: "dot-hunter",
    illustration: <DotHunterArt />,
    profile: {
      color: "#facc15", colorDark: "#ca8a04", icon: "🟡",
      stats: [
        { key: "gamesPlayed", label: "Зіграно партій", value: base("gamesPlayed") },
        { key: "bestScore", label: "Найкращий рахунок", value: base("bestScore") },
        { key: "maxLevel", label: "Найвищий рівень", value: extra("maxLevel") },
        { key: "dotsCollected", label: "Зібрано точок", value: extra("dotsCollected") },
        { key: "ghostsEaten", label: "З'їдено привидів", value: extra("ghostsEaten") },
        { key: "victories", label: "Перемог", value: extra("victories") },
        { key: "totalDurationSeconds", label: "Час у грі", format: "duration", value: base("totalDurationSeconds") },
      ],
    },
    difficulties: DH_DIFFICULTIES.map((d) => ({ value: d.level, label: d.name })),
    statCards: [
      { key: "gamesPlayed", label: "Зіграно партій", source: "base" },
      { key: "bestScore", label: "Найкращий рахунок", source: "base" },
      { key: "averageScore", label: "Середній рахунок", source: "base" },
      { key: "maxLevel", label: "Найвищий рівень", source: "extra" },
      { key: "levelsCompleted", label: "Пройдено рівнів", source: "extra" },
      { key: "dotsCollected", label: "Зібрано точок", source: "extra" },
      { key: "ghostsEaten", label: "З'їдено привидів", source: "extra" },
      { key: "bonusesCollected", label: "Зібрано бонусів", source: "extra" },
      { key: "livesLost", label: "Втрачено життів", source: "extra" },
      { key: "totalDurationSeconds", label: "Час у грі", source: "base", format: "duration" },
    ],
    historyColumn: {
      title: "Партія",
      render: (r) => {
        const d = r.details ?? {};
        return d.victory
          ? `🏆 ${Number(d.levelsCompleted ?? 0)} рівнів · 👻 ${Number(d.ghostsEaten ?? 0)}`
          : `рівень ${Number(d.levelReached ?? r.level)} · ${Number(d.dotsCollected ?? 0)} точок · 👻 ${Number(d.ghostsEaten ?? 0)}`;
      },
    },
    leaderboardColumns: [
      { key: "maxLevel", title: "Макс. рівень" },
      { key: "maxLevelsCompleted", title: "Пройдено рівнів" },
      { key: "ghostsEaten", title: "Привидів" },
      { key: "maxGhostCombo", title: "Комбо" },
    ],
    leaderboardNote: `Рейтинг за найкращим рахунком; оберіть Easy, Normal або Hard, щоб порівнювати лише однакові умови. Колонка «Пройдено рівнів» показує найдовший забіг (перемога — ${DH_LEVEL_COUNT} рівнів).`,
    StatsSection: DotHunterStatsSection,
  },
  {
    code: "sudoku",
    title: "Sudoku",
    description: "Класична логічна головоломка 9×9: п'ять рівнів складності за реальними техніками розв'язання, нотатки, підказки, Practice та щоденне завдання для всіх гравців.",
    status: "available",
    path: "/games/sudoku",
    serverCode: "sudoku",
    illustration: <SudokuArt />,
    profile: {
      color: "#0ea5e9", colorDark: "#0284c7", icon: "🔢",
      stats: [
        { key: "gamesPlayed", label: "Зіграно партій", value: base("gamesPlayed") },
        { key: "wins", label: "Розв'язано", value: (g) => g.wins },
        { key: "winRate", label: "Win Rate", format: "percent", value: winRate },
        { key: "bestWinSeconds", label: "Найкращий час", format: "duration", value: extraIfAny("bestWinSeconds", hasWins) },
        { key: "averageWinSeconds", label: "Середній час", format: "duration", value: extraIfAny("averageWinSeconds", hasWins) },
        { key: "perfectWins", label: "Без помилок", value: extra("perfectWins") },
        { key: "expertWins", label: "Expert-перемог", value: extra("expertWins") },
        { key: "dailyWins", label: "Daily Sudoku", value: extra("dailyWins") },
        { key: "bestScore", label: "Найкращий результат", value: base("bestScore") },
      ],
    },
    difficulties: SUDOKU_LEVELS.map((l) => ({ value: l.level, label: `${l.level} · ${l.name}` })),
    modes: [{ value: "classic", label: "Classic" }, { value: "daily", label: "Daily Sudoku" }],
    statCards: [
      { key: "gamesPlayed", label: "Зіграно партій", source: "base" },
      { key: "wins", label: "Розв'язано", source: "extra" },
      {
        key: "winRate", label: "Win Rate", source: "derived", format: "percent",
        compute: (s) => (s.gamesPlayed ? Math.round(((s.extra.wins ?? 0) / s.gamesPlayed) * 100) : 0),
      },
      { key: "bestScore", label: "Найкращий результат", source: "base" },
      { key: "bestWinSeconds", label: "Найкращий час", source: "extra", format: "duration" },
      { key: "averageWinSeconds", label: "Середній час", source: "extra", format: "duration" },
      { key: "averageMistakes", label: "Сер. помилок", source: "extra" },
      { key: "totalHints", label: "Використано підказок", source: "extra" },
      { key: "perfectWins", label: "Партій без помилок", source: "extra" },
      { key: "expertWins", label: "Expert-перемог", source: "extra" },
      { key: "dailyWins", label: "Daily Sudoku", source: "extra" },
      { key: "currentStreak", label: "Поточна серія", source: "extra" },
    ],
    historyColumn: {
      title: "Результат",
      render: (r) => {
        const d = r.details ?? {};
        const mode = d.mode === "daily" ? `Daily ${String(d.dailyDate ?? "")}` : "Classic";
        return d.won === true
          ? `✅ ${mode} · ${Number(d.mistakes ?? 0)} помилок · ${Number(d.hintsUsed ?? 0)} підказок`
          : `❌ ${mode} · ${d.mistakeLimitReached ? "ліміт помилок" : "не розв'язано"}`;
      },
    },
    leaderboardColumns: [
      { key: "bestTime", title: "Найкращий час", format: "duration", requiresDifficulty: true },
      { key: "wins", title: "Розв'язано" },
      { key: "perfectWins", title: "Без помилок" },
    ],
    leaderboardNote: "Рейтинг за найкращим результатом розв'язаних головоломок (рівні з множниками точності, підказок і часу); при рівності — швидший час. Practice не враховується. Рейтинг дня Daily Sudoku — на сторінці гри.",
    StatsSection: SudokuStatsSection,
  },
  {
    code: "simon-says",
    title: "Simon Says",
    description: "Гра на пам'ять і реакцію: запам'ятовуйте послідовність кольорів та звуків і повторюйте її. П'ять рівнів складності, Classic, Time Attack, Survival і Reverse, комбо та бонуси за швидкість.",
    status: "available",
    path: "/games/simon-says",
    serverCode: "simon-says",
    illustration: <SimonArt />,
    profile: {
      color: "#22c55e", colorDark: "#16a34a", icon: "🎵",
      stats: [
        { key: "gamesPlayed", label: "Зіграно партій", value: base("gamesPlayed") },
        { key: "bestScore", label: "Найкращий рахунок", value: base("bestScore") },
        { key: "maxSequence", label: "Найдовша послідовність", value: extra("maxSequence") },
        { key: "averageRounds", label: "Середня к-сть раундів", value: extra("averageRounds") },
        { key: "maxCombo", label: "Найбільше комбо", value: extra("maxCombo") },
        { key: "avgReactionMs", label: "Середня реакція, мс", value: extraIfAny("avgReactionMs", hasPresses) },
        { key: "fastestReactionMs", label: "Найшвидша реакція, мс", value: extraIfAny("fastestReactionMs", hasPresses) },
        { key: "correctPresses", label: "Правильних натискань", value: extra("correctPresses") },
        { key: "mistakes", label: "Помилок", value: extra("mistakes") },
        { key: "bestClassicScore", label: "Рекорд Classic", value: extra("bestClassicScore") },
        { key: "bestTimeAttackScore", label: "Рекорд Time Attack", value: extra("bestTimeAttackScore") },
        { key: "totalDurationSeconds", label: "Час у грі", format: "duration", value: base("totalDurationSeconds") },
      ],
    },
    difficulties: SIMON_DIFFICULTIES.map((d) => ({ value: d.level, label: `${d.level} · ${d.name}` })),
    modes: SIMON_PLAYABLE_MODES.map((m) => ({ value: m, label: SIMON_MODES[m].title })),
    statCards: [
      { key: "gamesPlayed", label: "Зіграно партій", source: "base" },
      { key: "bestScore", label: "Найкращий рахунок", source: "base" },
      { key: "averageScore", label: "Середній рахунок", source: "base" },
      { key: "maxSequence", label: "Найдовша послідовність", source: "extra" },
      { key: "maxRounds", label: "Макс. раундів за гру", source: "extra" },
      { key: "averageRounds", label: "Середня к-сть раундів", source: "extra" },
      { key: "maxCombo", label: "Найбільше комбо", source: "extra" },
      { key: "avgReactionMs", label: "Середня реакція, мс", source: "extra" },
      { key: "fastestReactionMs", label: "Найшвидша реакція, мс", source: "extra" },
      { key: "correctPresses", label: "Правильних натискань", source: "extra" },
      { key: "mistakes", label: "Помилок", source: "extra" },
      { key: "victories", label: `Перемог (${SIMON_VICTORY_ROUNDS}+ раундів)`, source: "extra" },
      { key: "totalDurationSeconds", label: "Загальний час гри", source: "base", format: "duration" },
    ],
    historyColumn: {
      title: "Партія",
      render: (r) => {
        const d = r.details ?? {};
        const mode = SIMON_MODES[d.mode as SimonMode]?.title ?? "Classic";
        return `${d.victory ? "🏆 " : ""}${mode} · ${Number(d.roundsCompleted ?? 0)} раундів · комбо ${Number(d.maxCombo ?? 0)} · ${Number(d.avgReactionMs ?? 0)} мс`;
      },
    },
    leaderboardColumns: [
      { key: "maxSequence", title: "Макс. послідовність" },
      { key: "maxCombo", title: "Комбо" },
      { key: "fastestReactionMs", title: "Реакція, мс" },
    ],
    leaderboardNote: "Рейтинг за найкращим рахунком окремо для кожного режиму; оберіть складність, щоб порівнювати лише однакові умови. Колонка «Макс. послідовність» показує найдовшу повторену послідовність.",
    StatsSection: SimonStatsSection,
  },
  {
    code: "pinball",
    title: "Pinball",
    description: "Arcade Pinball: реалістична фізика кульки, фліпери, пружинний пуск, бампери, рампи та мішені. П'ять неонових столів, комбо до ×5, місії, Classic, Time Attack і Mission Mode.",
    status: "available",
    path: "/games/pinball",
    serverCode: "pinball",
    illustration: <PinballArt />,
    profile: {
      color: "#d946ef", colorDark: "#a21caf", icon: "🕹️",
      stats: [
        { key: "gamesPlayed", label: "Зіграно партій", value: base("gamesPlayed") },
        { key: "bestScore", label: "Найкращий рахунок", value: base("bestScore") },
        { key: "averageScore", label: "Середній рахунок", value: base("averageScore") },
        { key: "ballsPlayed", label: "Зіграно кульок", value: extra("ballsPlayed") },
        { key: "bumpersHit", label: "Удари по бамперах", value: extra("bumpersHit") },
        { key: "targetsHit", label: "Активовано мішеней", value: extra("targetsHit") },
        { key: "rampsCompleted", label: "Пройдено рамп", value: extra("rampsCompleted") },
        { key: "missionsCompleted", label: "Виконано місій", value: extra("missionsCompleted") },
        { key: "maxComboChain", label: "Найкраще комбо", value: extra("maxComboChain") },
        { key: "extraBalls", label: "Додаткових кульок", value: extra("extraBalls") },
        { key: "averageDurationSeconds", label: "Середня тривалість", format: "duration", value: base("averageDurationSeconds") },
        { key: "totalDurationSeconds", label: "Час у грі", format: "duration", value: base("totalDurationSeconds") },
      ],
    },
    difficulties: PB_TABLES.map((t) => ({ value: t.id, label: t.name })),
    modes: PB_MODE_CODES.map((m) => ({ value: m, label: PB_MODES[m].title })),
    statCards: [
      { key: "gamesPlayed", label: "Зіграно партій", source: "base" },
      { key: "bestScore", label: "Найкращий рахунок", source: "base" },
      { key: "averageScore", label: "Середній рахунок", source: "base" },
      { key: "ballsPlayed", label: "Зіграно кульок", source: "extra" },
      { key: "bumpersHit", label: "Удари по бамперах", source: "extra" },
      { key: "targetsHit", label: "Активовано мішеней", source: "extra" },
      { key: "rampsCompleted", label: "Пройдено рамп", source: "extra" },
      { key: "missionsCompleted", label: "Виконано місій", source: "extra" },
      { key: "maxComboChain", label: "Найкраще комбо (дій поспіль)", source: "extra" },
      { key: "extraBalls", label: "Додаткових кульок", source: "extra" },
      { key: "averageDurationSeconds", label: "Середня тривалість", source: "base", format: "duration" },
      { key: "totalDurationSeconds", label: "Загальний час гри", source: "base", format: "duration" },
    ],
    historyColumn: {
      title: "Партія",
      render: (r) => {
        const d = r.details ?? {};
        const mode = PB_MODES[d.mode as PbMode]?.title ?? "Classic";
        return `${d.victory ? "🏆 " : ""}${pbTable(r.difficulty).name} · ${mode} · ${Number(d.bumpersHit ?? 0)} бамперів · ${Number(d.rampsCompleted ?? 0)} рамп · комбо ×${Number(d.maxCombo ?? 1)}`;
      },
    },
    leaderboardColumns: [
      { key: "maxComboChain", title: "Комбо" },
      { key: "missionsCompleted", title: "Місій" },
      { key: "rampsCompleted", title: "Рамп" },
    ],
    leaderboardPerDifficulty: {
      defaultDifficulty: 1,
      note: "Рейтинг ведеться окремо для кожного столу та режиму — результати різних столів не порівнюються.",
    },
    leaderboardRankings: [
      { value: "", label: "За очками" },
      { value: "maxComboChain", label: "За комбо" },
      { value: "missionsCompleted", label: "За місіями" },
    ],
    StatsSection: PinballStatsSection,
  },
  {
    code: "tower-defense",
    title: "Tower Defense",
    description: "Побудуй оборону, зупини хвилі ворогів і захисти свою базу! Захист вежі: шість веж із покращеннями, сім типів ворогів, боси, здібності, Classic, Endless і Challenge.",
    status: "available",
    path: "/games/tower-defense",
    serverCode: "tower-defense",
    illustration: <TowerDefenseArt />,
    profile: {
      color: "#b45309", colorDark: "#92400e", icon: "🏰",
      stats: [
        { key: "gamesPlayed", label: "Зіграно партій", value: base("gamesPlayed") },
        { key: "wins", label: "Перемог", value: (g) => g.wins },
        { key: "maxWave", label: "Максимальна хвиля", value: extra("maxWave") },
        { key: "bestScore", label: "Найкращий рахунок", value: base("bestScore") },
        { key: "enemiesKilled", label: "Знищено ворогів", value: extra("enemiesKilled") },
        { key: "bossesKilled", label: "Знищено босів", value: extra("bossesKilled") },
        { key: "averageWaves", label: "Середня к-сть хвиль", value: extra("averageWaves") },
        { key: "towersBuilt", label: "Побудовано веж", value: extra("towersBuilt") },
        { key: "totalDurationSeconds", label: "Час у грі", format: "duration", value: base("totalDurationSeconds") },
      ],
    },
    difficulties: TD_DIFFICULTIES.map((d) => ({ value: TD_DIFFICULTY[d].level, label: TD_DIFFICULTY[d].title })),
    modes: TD_MODES.map((m) => ({ value: m, label: TD_MODE_INFO[m].title })),
    statCards: [
      { key: "gamesPlayed", label: "Зіграно партій", source: "base" },
      { key: "bestScore", label: "Найкращий рахунок", source: "base" },
      { key: "averageScore", label: "Середній рахунок", source: "base" },
      { key: "victories", label: "Перемог", source: "extra" },
      { key: "maxWave", label: "Максимальна хвиля", source: "extra" },
      { key: "averageWaves", label: "Середня к-сть хвиль", source: "extra" },
      { key: "enemiesKilled", label: "Знищено ворогів", source: "extra" },
      { key: "bossesKilled", label: "Знищено босів", source: "extra" },
      { key: "towersBuilt", label: "Побудовано веж", source: "extra" },
      { key: "towersUpgraded", label: "Покращень веж", source: "extra" },
      { key: "averageDurationSeconds", label: "Середня тривалість", source: "base", format: "duration" },
      { key: "totalDurationSeconds", label: "Загальний час гри", source: "base", format: "duration" },
    ],
    historyColumn: {
      title: "Партія",
      render: (r) => {
        const d = r.details ?? {};
        const mode = TD_MODE_INFO[d.mode as TdMode]?.title ?? "Classic";
        const challenge = d.challengeId ? ` · ${tdChallenge(String(d.challengeId))?.title ?? ""}` : "";
        return `${d.victory ? "🏆 " : ""}${tdDifficultyByLevel(r.difficulty).title} · ${mode}${challenge} · хвиль ${Number(d.wavesCompleted ?? 0)} · 💀 ${Number(d.enemiesKilled ?? 0)} · 👑 ${Number(d.bossesKilled ?? 0)}`;
      },
    },
    leaderboardColumns: [
      { key: "maxWave", title: "Хвиля" },
      { key: "bossesKilled", title: "Боси" },
      { key: "minEscaped", title: "Мін. пропущено" },
    ],
    leaderboardRankings: [
      { value: "", label: "За очками" },
      { value: "maxWave", label: "За хвилею" },
    ],
    leaderboardNote: "Рейтинг ведеться окремо для кожного режиму (Classic — найкращий рахунок, Endless — оберіть «За хвилею»). Оберіть складність Easy / Normal / Hard, щоб порівнювати однакові умови. За рівного рахунку вище той, хто пропустив менше ворогів.",
    StatsSection: TdStatsSection,
  },
];

/** Games that have statistics and a leaderboard on the server. */
export const rankedGames = gamesCatalog.filter(
  (g): g is GameCatalogEntry & { serverCode: GameCode } => g.status === "available" && !!g.serverCode,
);
