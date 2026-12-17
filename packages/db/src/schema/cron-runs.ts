import { pgTable, serial, text, timestamp, integer } from "drizzle-orm/pg-core";

export const cronRuns = pgTable("cron_runs", {
  id: serial("id").primaryKey(),
  jobName: text("job_name").notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  status: text("status").notNull(),
  rowsAffected: integer("rows_affected"),
  error: text("error"),
});
