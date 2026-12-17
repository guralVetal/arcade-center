import { eq } from "drizzle-orm";
import type { Db } from "@pkg/db";
import { schema } from "@pkg/db";

export async function withCronRun<T>(
  db: Db,
  jobName: string,
  fn: () => Promise<T>,
): Promise<T> {
  const [run] = await db
    .insert(schema.cronRuns)
    .values({ jobName, startedAt: new Date(), status: "running" })
    .returning({ id: schema.cronRuns.id });

  if (!run) throw new Error("cron_runs insert returned no row");

  try {
    const result = await fn();
    await db
      .update(schema.cronRuns)
      .set({ finishedAt: new Date(), status: "success" })
      .where(eq(schema.cronRuns.id, run.id));
    return result;
  } catch (err) {
    await db
      .update(schema.cronRuns)
      .set({
        finishedAt: new Date(),
        status: "failed",
        error: err instanceof Error ? err.message : String(err),
      })
      .where(eq(schema.cronRuns.id, run.id));
    throw err;
  }
}
