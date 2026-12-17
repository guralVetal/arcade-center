import { scrapeOil, toIsoDate } from "@pkg/scraper";
import type { Db } from "@pkg/db";
import { schema } from "@pkg/db";
import { eq } from "drizzle-orm";
import type { OilMark } from "@pkg/shared";
import { log } from "../lib/logger.js";

const tableFor = (m: OilMark) =>
  m === "brent" ? schema.brentOilData :
  m === "urals" ? schema.uralsOilData :
                  schema.wtiOilData;

const numericOrNull = (n: number | null) => (n === null ? null : String(n));

export async function runOilJob(db: Db) {
  for (const mark of ["brent", "urals", "wti"] as const) {
    try {
      const points = await scrapeOil(mark);
      const t = tableFor(mark);
      let inserted = 0, updated = 0, unchanged = 0;
      for (const p of points) {
        const isoDate = toIsoDate(p.date);
        const [existing] = await db.select({ price: t.price }).from(t).where(eq(t.date, isoDate)).limit(1);
        if (!existing) {
          await db.insert(t).values({ date: isoDate, price: String(p.price), change: numericOrNull(p.change), percent: numericOrNull(p.percent) });
          inserted++;
        } else if (Number(existing.price) !== p.price) {
          await db.update(t).set({ price: String(p.price), change: numericOrNull(p.change), percent: numericOrNull(p.percent) }).where(eq(t.date, isoDate));
          updated++;
        } else {
          unchanged++;
        }
      }
      log.info(`oil ${mark}: ${inserted} new, ${updated} updated, ${unchanged} unchanged`);
    } catch (err) {
      log.error(`oil ${mark} failed`, err);
    }
  }
}
