import { sql, type SQL } from "drizzle-orm";
import { schema } from "@pkg/db";
import type { GameCode } from "@pkg/shared";
import { gameDefinitions, type GameDefinition } from "../games/registry.js";
import { XP_CONFIG } from "./xp-config.js";

/**
 * SQL expressions over a `game_results` row built from every game's `progression` rules, so a
 * single query can classify results of all games at once (and a new game only has to declare
 * its rules in its definition).
 */
const r = schema.gameResults;

const definitions = () => Object.values(gameDefinitions) as GameDefinition[];

/** `CASE game_code WHEN … THEN <per-game expression> … ELSE <fallback> END`. */
const perGame = <T>(pick: (d: GameDefinition) => SQL | undefined, fallback: SQL): SQL<T> => {
  const branches = definitions()
    .map((d) => [d.code, pick(d)] as const)
    .filter((b): b is readonly [GameCode, SQL] => b[1] !== undefined)
    .map(([code, expr]) => sql`WHEN ${code} THEN (${expr})`);
  if (branches.length === 0) return fallback as SQL<T>;
  return sql<T>`(CASE ${r.gameCode} ${sql.join(branches, sql` `)} ELSE ${fallback} END)`;
};

/** Won game (false for games without a win/loss outcome). */
export const wonSql = () => perGame<boolean>((d) => d.progression.won, sql`false`);

/** Lost game (false for games without a win/loss outcome). */
export const lostSql = () =>
  perGame<boolean>((d) => d.progression.lost ?? (d.progression.won ? sql`NOT (${d.progression.won})` : undefined), sql`false`);

export const perfectSql = () => perGame<boolean>((d) => d.progression.perfect, sql`false`);

export const highScoreSql = () =>
  perGame<boolean>((d) => sql`${r.score} >= ${sql.raw(String(XP_CONFIG.highScore[d.code]))}`, sql`false`);

/** Can this result hold its game's record? */
export const recordEligibleSql = () => perGame<boolean>((d) => d.progression.record.eligible ?? sql`true`, sql`true`);

/** Comparable record value — higher is better (fastest time = least negative ms). */
export const recordValueSql = () =>
  perGame<number>(
    (d) => (d.progression.record.metric === "duration"
      ? sql`-coalesce((${r.details}->>'durationMs')::bigint, ${r.durationSeconds}::bigint * 1000)`
      : sql`${r.score}::bigint`),
    sql`${r.score}::bigint`,
  );

/** Difficulty part of the record category (0 when the game keeps one record for all). */
export const recordDifficultySql = () =>
  perGame<number>((d) => (d.progression.record.perDifficulty ? sql`${r.difficulty}` : sql`0`), sql`0`);

/** Mode part of the record category. */
export const recordModeSql = () => sql<string>`coalesce(${r.details}->>'mode', '')`;

export const hasOutcome = (code: GameCode): boolean => gameDefinitions[code].progression.won !== undefined;
