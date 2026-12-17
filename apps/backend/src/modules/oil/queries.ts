import { and, gte, lte, asc, eq } from "drizzle-orm";
import type { Db } from "@pkg/db";
import { schema } from "@pkg/db";
import type { OilMark } from "@pkg/shared";

const tableFor = (mark: OilMark) =>
  mark === "brent" ? schema.brentOilData :
  mark === "urals" ? schema.uralsOilData :
                     schema.wtiOilData;

export function oilQueries(db: Db) {
  return {
    history(mark: OilMark, startDay: string, endDay: string) {
      const t = tableFor(mark);
      return db.select().from(t).where(and(gte(t.date, startDay), lte(t.date, endDay))).orderBy(asc(t.date));
    },

    async upsert(mark: OilMark, isoDate: string, price: number, change: number | null, percent: number | null) {
      const t = tableFor(mark);
      const numericOrNull = (n: number | null) => (n === null ? null : String(n));
      const [existing] = await db.select({ price: t.price }).from(t).where(eq(t.date, isoDate)).limit(1);
      if (!existing) {
        await db.insert(t).values({ date: isoDate, price: String(price), change: numericOrNull(change), percent: numericOrNull(percent) });
        return "inserted" as const;
      }
      if (Number(existing.price) !== price) {
        await db.update(t).set({ price: String(price), change: numericOrNull(change), percent: numericOrNull(percent) }).where(eq(t.date, isoDate));
        return "updated" as const;
      }
      return "unchanged" as const;
    },
  };
}
