import { scrapeExchangersLviv } from "@pkg/scraper";
import type { Db } from "@pkg/db";
import type { ExchangerCurrency } from "@pkg/shared";
import { exchangersQueries } from "./queries.js";
import { ScraperError } from "../../lib/http-errors.js";

export function exchangersService(db: Db) {
  const q = exchangersQueries(db);
  return {
    history: q.history,
    latest:  q.latest,

    async parse(): Promise<{ currency: ExchangerCurrency; count: number }[]> {
      const out: { currency: ExchangerCurrency; count: number }[] = [];
      for (const currency of ["usd", "eur"] as const) {
        try {
          const rows = await scrapeExchangersLviv(currency);
          const inserted = await q.insertMany(currency, rows);
          out.push({ currency, count: inserted });
        } catch (err) {
          throw new ScraperError(`exchangers scrape failed for ${currency}`, { cause: String(err) });
        }
      }
      return out;
    },
  };
}
export type ExchangersService = ReturnType<typeof exchangersService>;
