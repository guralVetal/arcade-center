import { eq } from "drizzle-orm";
import type { Db } from "@pkg/db";
import { schema } from "@pkg/db";

export function userQueries(db: Db) {
  return {
    findByEmail: (email: string) => db.select().from(schema.users).where(eq(schema.users.email, email)),

    findByEmailWithRole: (email: string) => db
      .select({
        id: schema.users.id,
        email: schema.users.email,
        firstname: schema.users.firstname,
        lastname: schema.users.lastname,
        mobile: schema.users.mobile,
        avatar: schema.users.avatar,
        theme: schema.users.theme,
        registeredat: schema.users.registeredat,
        lastlogin: schema.users.lastlogin,
        roleid: schema.users.roleid,
        blocked: schema.users.blocked,
        blockedat: schema.users.blockedat,
        blockedreason: schema.users.blockedreason,
        roleCode: schema.roles.code,
      })
      .from(schema.users)
      .leftJoin(schema.roles, eq(schema.users.roleid, schema.roles.id))
      .where(eq(schema.users.email, email)),

    insertIgnoreEmailConflict: (row: typeof schema.users.$inferInsert) =>
      db.insert(schema.users).values(row).onConflictDoNothing({ target: schema.users.email }).returning(),

    findRoleIdByCode: async (code: string): Promise<number | null> => {
      const rows = await db.select({ id: schema.roles.id }).from(schema.roles).where(eq(schema.roles.code, code));
      return rows[0]?.id ?? null;
    },

    updateByEmail: (email: string, patch: Partial<typeof schema.users.$inferInsert>) =>
      db.update(schema.users).set(patch).where(eq(schema.users.email, email)).returning(),
  };
}
