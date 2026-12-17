import { pgTable, serial, text, uniqueIndex } from "drizzle-orm/pg-core";

export const roles = pgTable("roles", {
  id: serial("id").primaryKey(),
  code: text("code").notNull(),
  name: text("name").notNull(),
  description: text("description"),
}, (t) => ({
  rolesCodeUnique: uniqueIndex("roles_code_unique").on(t.code),
}));
