import { pgTable, serial, text, timestamp, integer, jsonb } from "drizzle-orm/pg-core";
import { users } from "./users.js";

export const adminActions = pgTable("admin_actions", {
  id: serial("id").primaryKey(),
  actorUserId: integer("actor_user_id").references(() => users.id),
  targetUserId: integer("target_user_id").references(() => users.id),
  action: text("action").notNull(),
  payload: jsonb("payload"),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
});
