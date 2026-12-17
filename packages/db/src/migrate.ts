import { migrate } from "drizzle-orm/node-postgres/migrator";
import { createDb } from "./client.js";
import { dbConfig } from "./config/env.js";

async function main() {
  const { db, pool } = createDb(dbConfig);
  await migrate(db, { migrationsFolder: "./drizzle" });
  await pool.end();
  console.log("migrations applied");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
