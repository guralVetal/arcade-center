import "./config/load-dotenv.js";
import { loadEnv } from "./config/env.js";
import { createDb } from "@pkg/db";
import { getFirebase } from "./lib/firebase-admin.js";
import { buildApp } from "./server.js";

const env = loadEnv();
const { db, pool } = createDb({
  host: env.DB_HOST, port: env.DB_PORT,
  user: env.DB_USER, password: env.DB_PASSWORD, database: env.DB_NAME,
});
const firebase = getFirebase(env);

const app = buildApp({ env, db, firebase });
const server = app.listen(env.PORT, "0.0.0.0", () => {
  console.log(`backend listening on :${env.PORT}`);
});

const shutdown = async (signal: string) => {
  console.log(`${signal} received, shutting down`);
  server.close();
  await pool.end();
  process.exit(0);
};
process.on("SIGINT",  () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("unhandledRejection", (reason) => { console.error("[unhandledRejection]", reason); process.exit(1); });
process.on("uncaughtException",  (err)    => { console.error("[uncaughtException]",  err);    process.exit(1); });
