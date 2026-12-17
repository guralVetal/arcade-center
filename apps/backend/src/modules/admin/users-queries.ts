import { eq, ilike, or, count } from "drizzle-orm";
import type { Db } from "@pkg/db";
import { schema } from "@pkg/db";

const userColumns = {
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
};

export function adminUsersQueries(db: Db) {
  return {
    list: async ({ page, limit, q }: { page: number; limit: number; q?: string }) => {
      const filter = q
        ? or(
            ilike(schema.users.email,     `%${q}%`),
            ilike(schema.users.firstname, `%${q}%`),
            ilike(schema.users.lastname,  `%${q}%`),
          )
        : undefined;

      const rowsP = db
        .select(userColumns)
        .from(schema.users)
        .leftJoin(schema.roles, eq(schema.users.roleid, schema.roles.id))
        .where(filter)
        .orderBy(schema.users.id)
        .limit(limit)
        .offset((page - 1) * limit);

      const totalP = db
        .select({ n: count() })
        .from(schema.users)
        .where(filter);

      const [rows, totalRows] = await Promise.all([rowsP, totalP]);
      return { rows, total: Number(totalRows[0]?.n ?? 0) };
    },

    byId: async (id: number) => {
      const rows = await db
        .select(userColumns)
        .from(schema.users)
        .leftJoin(schema.roles, eq(schema.users.roleid, schema.roles.id))
        .where(eq(schema.users.id, id));
      return rows[0] ?? null;
    },

    findUserIdByEmail: async (email: string): Promise<number | null> => {
      const rows = await db
        .select({ id: schema.users.id })
        .from(schema.users)
        .where(eq(schema.users.email, email));
      return rows[0]?.id ?? null;
    },

    findRoleIdByCode: async (code: string): Promise<number | null> => {
      const rows = await db
        .select({ id: schema.roles.id })
        .from(schema.roles)
        .where(eq(schema.roles.code, code));
      return rows[0]?.id ?? null;
    },

    updateProfile: (
      id: number,
      patch: Partial<{ firstname: string | null; lastname: string | null; mobile: string | null; theme: string | null }>,
    ) => db.update(schema.users).set(patch).where(eq(schema.users.id, id)).returning({ id: schema.users.id, email: schema.users.email }),

    setRoleId: (id: number, roleid: number) =>
      db.update(schema.users).set({ roleid }).where(eq(schema.users.id, id)).returning({ id: schema.users.id, email: schema.users.email }),

    setBlocked: (id: number, blocked: boolean, reason: string | null) =>
      db.update(schema.users)
        .set({
          blocked,
          blockedat: blocked ? new Date() : null,
          blockedreason: blocked ? reason : null,
        })
        .where(eq(schema.users.id, id))
        .returning({ id: schema.users.id, email: schema.users.email }),

    insertAction: (row: typeof schema.adminActions.$inferInsert) =>
      db.insert(schema.adminActions).values(row),
  };
}

