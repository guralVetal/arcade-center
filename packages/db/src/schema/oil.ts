import { pgTable, serial, date, numeric } from "drizzle-orm/pg-core";

const oilColumns = () => ({
  id: serial("id").primaryKey(),
  date: date("date").unique(),
  price: numeric("price"),
  change: numeric("change"),
  percent: numeric("percent"),
});

export const brentOilData = pgTable("brent_oil_data", oilColumns());
export const uralsOilData = pgTable("urals_oil_data", oilColumns());
export const wtiOilData = pgTable("wti_oil_data", oilColumns());
