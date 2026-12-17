import { sql, type SQL } from "drizzle-orm";
import { schema } from "@pkg/db";

/** SQL aggregates over fields stored in `game_results.details` (game-specific stats). */
const detailInt = (key: string) => sql`(${schema.gameResults.details}->>${key})::int`;
/** True when the boolean detail is true (missing → false). */
export const detailTrue = (key: string): SQL<boolean> =>
  sql<boolean>`coalesce((${schema.gameResults.details}->>${key})::boolean, false)`;

export const sumDetail = (key: string): SQL<number> => sql<number>`coalesce(sum(${detailInt(key)}), 0)::int`;
export const maxDetail = (key: string): SQL<number> => sql<number>`coalesce(max(${detailInt(key)}), 0)::int`;
export const countWhere = (cond: SQL<boolean>): SQL<number> => sql<number>`count(*) filter (where ${cond})::int`;
export const minDurationWhere = (cond: SQL<boolean>): SQL<number> =>
  sql<number>`coalesce(min(${schema.gameResults.durationSeconds}) filter (where ${cond}), 0)::int`;
export const avgDurationWhere = (cond: SQL<boolean>): SQL<number> =>
  sql<number>`coalesce(round(avg(${schema.gameResults.durationSeconds}) filter (where ${cond})), 0)::int`;
export const minDetailWhere = (key: string, cond: SQL<boolean>): SQL<number> =>
  sql<number>`coalesce(min(${detailInt(key)}) filter (where ${cond}), 0)::int`;
export const avgDetailWhere = (key: string, cond: SQL<boolean>): SQL<number> =>
  sql<number>`coalesce(round(avg(${detailInt(key)}) filter (where ${cond})), 0)::int`;
/** Different difficulties among the rows matching the condition. */
export const countDifficultiesWhere = (cond: SQL<boolean>): SQL<number> =>
  sql<number>`count(distinct ${schema.gameResults.difficulty}) filter (where ${cond})::int`;
export const avgDetail = (key: string): SQL<number> =>
  sql<number>`coalesce(round(avg((${schema.gameResults.details}->>${key})::numeric)), 0)::int`;
