import { and, gt, lte, asc, desc, sql } from "drizzle-orm";
import type { Db } from "@pkg/db";
import { schema } from "@pkg/db";
import type { ExchangerCurrency } from "@pkg/shared";

const tableFor = (currency: ExchangerCurrency) =>
  currency === "usd" ? schema.exchangers : schema.exchangersEuro;

export function exchangersQueries(db: Db) {
  return {
    history(currency: ExchangerCurrency, start?: string, end?: string) {
      const t = tableFor(currency);
      const base = db.select().from(t);
      if (start && end) {
        return base.where(and(gt(t.createdAt, new Date(start)), lte(t.createdAt, new Date(end)))).orderBy(asc(t.createdAt));
      }
      return base.orderBy(asc(t.createdAt));
    },

    latest(currency: ExchangerCurrency) {
      const t = tableFor(currency);
      // SELECT DISTINCT ON (name) * FROM <t> ORDER BY name, created_at DESC
      return db.execute(sql`
        SELECT DISTINCT ON (name) *
        FROM ${t}
        ORDER BY name, created_at DESC
      `);
    },

    async insertMany(currency: ExchangerCurrency, rows: Array<{
      name: string; address: string;
      buy_rate: number; sell_rate: number;
      work_hours: string; rating: string | null; phone: string; updated_time: string;
    }>) {
      const t = tableFor(currency);
      if (rows.length === 0) return 0;
      await db.insert(t).values(rows.map((r) => ({
        name: r.name, address: r.address,
        buyRate: String(r.buy_rate), sellRate: String(r.sell_rate),
        workHours: r.work_hours, rating: r.rating, phone: r.phone,
        updatedTime: r.updated_time,
      })));
      return rows.length;
    },
  };
}
