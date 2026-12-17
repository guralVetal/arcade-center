import { eq } from "drizzle-orm";
import { createDb } from "./client.js";
import { dbConfig, env } from "./config/env.js";
import * as schema from "./schema/index.js";

async function main() {
  if (!env.ADMIN_EMAIL) {
    throw new Error("ADMIN_EMAIL env var is required to seed the bootstrap admin");
  }

  const { db, pool } = createDb(dbConfig);

  await db.insert(schema.roles).values([
    { code: "user",  name: "Користувач" },
    { code: "admin", name: "Адмін", description: "Повний доступ" },
  ]).onConflictDoNothing({ target: schema.roles.code });

  const [adminRole] = await db
    .select()
    .from(schema.roles)
    .where(eq(schema.roles.code, "admin"));
  if (!adminRole) throw new Error("admin role not found after seed");

  await db
    .update(schema.users)
    .set({ roleid: adminRole.id })
    .where(eq(schema.users.email, env.ADMIN_EMAIL));

  await pool.end();
  console.log(`seed done — admin bootstrap target: ${env.ADMIN_EMAIL}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
