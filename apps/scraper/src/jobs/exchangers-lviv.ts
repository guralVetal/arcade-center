import { scrapeExchangersLviv } from "@pkg/scraper";
import type { Db } from "@pkg/db";
import { schema } from "@pkg/db";
import type { ExchangerCurrency } from "@pkg/shared";
import { log } from "../lib/logger.js";

const tableFor = (c: ExchangerCurrency) => c === "usd" ? schema.exchangers : schema.exchangersEuro;

export async function runExchangersJob(db: Db) {
  for (const currency of ["usd", "eur"] as const) {
    try {
      const rows = await scrapeExchangersLviv(currency);
      if (rows.length === 0) { log.warn(`exchangers ${currency}: scraped 0 rows`); continue; }
      const t = tableFor(currency);
      await db.insert(t).values(rows.map((r) => ({
        name: r.name, address: r.address,
        buyRate: String(r.buy_rate), sellRate: String(r.sell_rate),
        workHours: r.work_hours, rating: r.rating, phone: r.phone, updatedTime: r.updated_time,
      })));
      log.info(`exchangers ${currency}: inserted ${rows.length}`);
    } catch (err) {
      log.error(`exchangers ${currency} failed`, err);
    }
  }
}
