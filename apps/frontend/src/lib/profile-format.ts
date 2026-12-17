import dayjs from "dayjs";
import type { ActivityEntry, GameCode, PersonalRecord } from "@pkg/shared";
import { gamesCatalog } from "../games/registry.js";
import { formatDuration } from "./format-duration.js";

/** "12 345" (Ukrainian grouping). */
export const formatNumber = (n: number): string => Math.round(n).toLocaleString("uk-UA");

export const formatDate = (iso: string | null | undefined): string => (iso ? dayjs(iso).format("DD.MM.YYYY") : "—");
export const formatDateTime = (iso: string | null | undefined): string => (iso ? dayjs(iso).format("DD.MM.YYYY HH:mm") : "—");

export const formatStat = (value: number | null, format: "number" | "duration" | "percent" = "number"): string => {
  if (value === null || Number.isNaN(value)) return "—";
  if (format === "duration") return formatDuration(value);
  if (format === "percent") return `${value}%`;
  return formatNumber(value);
};

export const gameEntry = (code: GameCode) => gamesCatalog.find((g) => g.serverCode === code);
export const gameTitle = (code: GameCode): string => gameEntry(code)?.title ?? code;
export const gameIcon = (code: GameCode): string => gameEntry(code)?.profile?.icon ?? "🎮";

/** "3 · Medium" for games with named levels, otherwise "Рівень 3" (start level). */
export const difficultyLabel = (code: GameCode, difficulty: number | null): string => {
  if (difficulty === null) return "Усі рівні";
  const named = gameEntry(code)?.difficulties?.find((d) => d.value === difficulty);
  return named?.label ?? `Рівень ${difficulty}`;
};

export const modeLabel = (mode: string | null): string | null =>
  mode ? mode.charAt(0).toUpperCase() + mode.slice(1) : null;

/** The record's headline value: a time for "fastest" records, otherwise the score. */
export const recordValue = (r: PersonalRecord): string =>
  r.metric === "duration"
    ? formatDuration(Number(r.details?.durationMs ?? r.durationSeconds * 1000) / 1000)
    : `${formatNumber(r.score)} очок`;

/** Short, game-aware description of one session result. */
export const resultSummary = (e: ActivityEntry): string => {
  const d = e.details ?? {};
  switch (e.gameCode) {
    case "cube-lines": return `${formatNumber(e.score)} очок · рівень ${e.level}`;
    case "snake": return `${formatNumber(e.score)} очок · довжина ${Number(d.maxLength ?? 0)}`;
    case "minesweeper": return e.outcome === "win" ? `Перемога · ${formatNumber(e.score)} очок` : "Підрив на міні";
    case "2048": return `${formatNumber(e.score)} очок · плитка ${Number(d.maxTile ?? 0)}`;
    case "memory": return e.outcome === "win" ? `Перемога · ${Number(d.moves ?? 0)} ходів` : "Не завершено";
    case "space-shooter": return `${formatNumber(e.score)} очок · хвиля ${Number(d.maxWave ?? 0)}`;
    case "tennis-breakout":
      return d.victory ? `Перемога · ${formatNumber(e.score)} очок` : `${formatNumber(e.score)} очок · рівень ${Number(d.levelReached ?? 0)}`;
    case "dot-hunter":
      return `${formatNumber(e.score)} очок · рівень ${Number(d.levelReached ?? 0)} · 👻 ${Number(d.ghostsEaten ?? 0)}`;
    case "sudoku":
      return e.outcome === "win"
        ? `${d.mode === "daily" ? "Daily · " : ""}Розв'язано за ${formatDuration(Number(d.durationMs ?? 0) / 1000)} · ${Number(d.mistakes ?? 0)} помилок`
        : "Не розв'язано";
    case "pinball":
      return `${formatNumber(e.score)} очок · ${Number(d.bumpersHit ?? 0)} бамперів · ${Number(d.rampsCompleted ?? 0)} рамп · ${Number(d.missionsCompleted ?? 0)} місій`;
    case "tower-defense":
      return d.victory
        ? `🏆 Перемога · ${formatNumber(e.score)} очок · ${Number(d.wavesCompleted ?? 0)} хвиль`
        : `${formatNumber(e.score)} очок · ${Number(d.wavesCompleted ?? 0)} хвиль · 💀 ${Number(d.enemiesKilled ?? 0)}`;
    case "simon-says":
      return `${formatNumber(e.score)} очок · ${Number(d.roundsCompleted ?? 0)} раундів · послідовність ${Number(d.maxSequence ?? 0)}`;
    default: return formatNumber(e.score);
  }
};
