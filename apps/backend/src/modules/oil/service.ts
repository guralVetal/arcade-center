import { scrapeOil, toIsoDate } from "@pkg/scraper";
import type { Db } from "@pkg/db";
import type { OilMark } from "@pkg/shared";
import { oilQueries } from "./queries.js";
import { ScraperError } from "../../lib/http-errors.js";

export function oilService(db: Db) {
  const q = oilQueries(db);
  return {
    history: q.history,

    async parseAll(): Promise<{ mark: OilMark; counts: Record<string, number> }[]> {
      const marks: OilMark[] = ["brent", "urals", "wti"];
      const results = [] as { mark: OilMark; counts: Record<string, number> }[];
      for (const mark of marks) {
        try {
          const points = await scrapeOil(mark);
          const counts = { inserted: 0, updated: 0, unchanged: 0 };
          for (const p of points) {
            const status = await q.upsert(mark, toIsoDate(p.date), p.price, p.change, p.percent);
            counts[status]++;
          }
          results.push({ mark, counts });
        } catch (err) {
          throw new ScraperError(`oil scrape failed for ${mark}`, { cause: String(err) });
        }
      }
      return results;
    },
  };
}
export type OilService = ReturnType<typeof oilService>;
