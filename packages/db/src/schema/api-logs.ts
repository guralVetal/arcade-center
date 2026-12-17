import { pgTable, serial, text, timestamp, boolean } from "drizzle-orm/pg-core";

export const apiLogs = pgTable("api_logs", {
  id: serial("id").primaryKey(),
  ipAddress: text("ip_address"),
  calledAt: timestamp("called_at").defaultNow(),
  success: boolean("success"),
  message: text("message"),
});
