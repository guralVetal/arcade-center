import { eq } from "drizzle-orm";
import type { Db } from "@pkg/db";
import { schema } from "@pkg/db";

export function authQueries(db: Db) {
  return {
    findUserIdByEmail: async (email: string): Promise<number | null> => {
      const rows = await db
        .select({ id: schema.users.id })
        .from(schema.users)
        .where(eq(schema.users.email, email));
      return rows[0]?.id ?? null;
    },

    insertLoginEvent: (row: typeof schema.loginEvents.$inferInsert) =>
      db.insert(schema.loginEvents).values(row),
  };
}
