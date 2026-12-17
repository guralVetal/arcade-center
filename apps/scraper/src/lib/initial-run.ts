import type { Db } from "@pkg/db";
import { schema } from "@pkg/db";

type Table = typeof schema.exchangers | typeof schema.brentOilData;

export async function isTableEmpty(db: Db, table: Table): Promise<boolean> {
  const rows = await db.select({ id: table.id }).from(table).limit(1);
  return rows.length === 0;
}

/**
 * The cron only fires hourly 08:00–18:00, so a fresh install started in the evening
 * would show empty pages until the next morning. On startup, run each job once
 * if its data table is still empty.
 */
export async function runInitialJobs(
  db: Db,
  jobs: Array<{ name: string; table: Table; run: () => Promise<unknown> }>,
  log: { info: (msg: string) => void },
): Promise<string[]> {
  const ran: string[] = [];
  for (const job of jobs) {
    if (!(await isTableEmpty(db, job.table))) continue;
    log.info(`initial run: ${job.name} (no data yet)`);
    await job.run();
    ran.push(job.name);
  }
  return ran;
}
