import { pgTable, serial, text, timestamp, boolean, integer, uniqueIndex } from "drizzle-orm/pg-core";
import { roles } from "./roles.js";

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  firstname: text("firstname"),
  lastname: text("lastname"),
  mobile: text("mobile"),
  email: text("email"),
  theme: text("theme"),
  avatar: text("avatar"),
  registeredat: timestamp("registeredat", { withTimezone: true }).notNull(),
  lastlogin: timestamp("lastlogin", { withTimezone: true }),
  accountid: serial("accountid"),
  roleid: integer("roleid").references(() => roles.id),
  active: boolean("active").default(true),
  blocked: boolean("blocked").notNull().default(false),
  blockedat: timestamp("blockedat", { withTimezone: true }),
  blockedreason: text("blockedreason"),
}, (t) => ({
  emailUnique: uniqueIndex("users_email_unique").on(t.email),
}));
