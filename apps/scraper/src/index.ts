import "./lib/load-dotenv.js";
import cron from "node-cron";
import { createDb, schema } from "@pkg/db";
import { runExchangersJob } from "./jobs/exchangers-lviv.js";
import { runOilJob } from "./jobs/oil.js";
import { withCronRun } from "./lib/cron-run.js";
import { runInitialJobs } from "./lib/initial-run.js";
import { log } from "./lib/logger.js";

const { db, pool } = createDb({
  host: process.env.DB_HOST ?? "postgres",
  port: Number(process.env.DB_PORT ?? 5432),
  user: process.env.DB_USER ?? "postgres",
  password: process.env.DB_PASSWORD ?? "postgres",
  database: process.env.DB_NAME ?? "currencydb",
});

const safeRun = (jobName: string, fn: () => Promise<unknown>) =>
  withCronRun(db, jobName, fn).catch((err) => {
    log.error(`cron job ${jobName} failed`, err);
  });

// Original schedule from cron.js: 8–18 every hour.
cron.schedule("0 8-18/1 * * *", async () => {
  log.info("cron tick — starting jobs");
  await safeRun("exchangers", () => runExchangersJob(db));
  await safeRun("oil", () => runOilJob(db));
  log.info("cron tick — done");
});

log.info("scraper service started");

// Fill empty tables right away instead of waiting for the next cron tick.
runInitialJobs(db, [
  { name: "exchangers", table: schema.exchangers,   run: () => safeRun("exchangers", () => runExchangersJob(db)) },
  { name: "oil",        table: schema.brentOilData, run: () => safeRun("oil", () => runOilJob(db)) },
], log).catch((err) => log.error("initial run failed", err));

const shutdown = async () => { await pool.end(); process.exit(0); };
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
process.on("unhandledRejection", (r) => log.error("unhandledRejection", r));
process.on("uncaughtException",  (e) => log.error("uncaughtException", e));
