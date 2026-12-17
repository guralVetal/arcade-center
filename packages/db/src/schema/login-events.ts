import { pgTable, serial, text, timestamp, boolean, integer } from "drizzle-orm/pg-core";
import { users } from "./users.js";

export const loginEvents = pgTable("login_events", {
  id: serial("id").primaryKey(),
  userid: integer("userid").references(() => users.id),
  email: text("email").notNull(),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  ip: text("ip"),
  userAgent: text("user_agent"),
  success: boolean("success").notNull(),
  reason: text("reason"),
});
