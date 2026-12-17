import { pgTable, serial, text, numeric, timestamp } from "drizzle-orm/pg-core";

const exchangerColumns = () => ({
  id: serial("id").primaryKey(),
  name: text("name"),
  buyRate: numeric("buy_rate"),
  sellRate: numeric("sell_rate"),
  address: text("address"),
  workHours: text("work_hours"),
  rating: numeric("rating"),
  phone: text("phone"),
  updatedTime: text("updated_time"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const exchangers = pgTable("exchangers", exchangerColumns());
export const exchangersEuro = pgTable("exchangers_euro", exchangerColumns());
