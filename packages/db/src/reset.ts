import { eq, sql } from "drizzle-orm";
import { createDb } from "./client.js";
import { dbConfig, env } from "./config/env.js";
import * as schema from "./schema/index.js";

async function main() {
  const { db, pool } = createDb(dbConfig);

  const beforeLogin   = await db.select({ n: sql<number>`count(*)::int` }).from(schema.loginEvents);
  const beforeCron    = await db.select({ n: sql<number>`count(*)::int` }).from(schema.cronRuns);
  const beforeActions = await db.select({ n: sql<number>`count(*)::int` }).from(schema.adminActions);
  const beforeBlocked = await db.select({ n: sql<number>`count(*)::int` }).from(schema.users).where(eq(schema.users.blocked, true));

  console.log("--- before ---");
  console.log(`  login_events:  ${beforeLogin[0]?.n ?? 0}`);
  console.log(`  cron_runs:     ${beforeCron[0]?.n ?? 0}`);
  console.log(`  admin_actions: ${beforeActions[0]?.n ?? 0}`);
  console.log(`  blocked users: ${beforeBlocked[0]?.n ?? 0}`);

  // Audit logs first (admin_actions FKs reference users — TRUNCATE is fine, RESTART IDENTITY zeros sequences).
  await db.execute(sql`TRUNCATE TABLE ${schema.adminActions}, ${schema.loginEvents}, ${schema.cronRuns} RESTART IDENTITY`);

  // All users back to neutral state.
  await db.update(schema.users).set({
    roleid: null,
    blocked: false,
    blockedat: null,
    blockedreason: null,
  });

  // Re-promote the bootstrap admin if ADMIN_EMAIL is configured.
  if (env.ADMIN_EMAIL) {
    const [adminRole] = await db
      .select()
      .from(schema.roles)
      .where(eq(schema.roles.code, "admin"));
    if (adminRole) {
      await db
        .update(schema.users)
        .set({ roleid: adminRole.id })
        .where(eq(schema.users.email, env.ADMIN_EMAIL));
      console.log(`  re-promoted ${env.ADMIN_EMAIL} → admin`);
    } else {
      console.warn("  admin role not found — skipping re-promote (run seed first)");
    }
  } else {
    console.warn("  ADMIN_EMAIL not set — no admin re-promote");
  }

  await pool.end();
  console.log("reset done");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
