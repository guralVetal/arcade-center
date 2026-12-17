import { and, count, desc, eq, ilike, gte, lte, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Db } from "@pkg/db";
import { schema } from "@pkg/db";

export function adminAuditQueries(db: Db) {
  return {
    listLoginEvents: async ({
      email, from, to, page, limit,
    }: { email?: string; from?: string; to?: string; page: number; limit: number }) => {
      const filters: SQL[] = [];
      if (email) filters.push(ilike(schema.loginEvents.email, `%${email}%`));
      if (from)  filters.push(gte(schema.loginEvents.at, new Date(from)));
      if (to)    filters.push(lte(schema.loginEvents.at, new Date(to)));
      const where = filters.length > 0 ? and(...filters) : undefined;

      const [rows, totalRows] = await Promise.all([
        db.select().from(schema.loginEvents).where(where)
          .orderBy(desc(schema.loginEvents.at))
          .limit(limit).offset((page - 1) * limit),
        db.select({ n: count() }).from(schema.loginEvents).where(where),
      ]);
      return { rows, total: Number(totalRows[0]?.n ?? 0) };
    },

    listCronRuns: async ({
      jobName, status, page, limit,
    }: { jobName?: string; status?: string; page: number; limit: number }) => {
      const filters: SQL[] = [];
      if (jobName) filters.push(eq(schema.cronRuns.jobName, jobName));
      if (status)  filters.push(eq(schema.cronRuns.status, status));
      const where = filters.length > 0 ? and(...filters) : undefined;

      const [rows, totalRows] = await Promise.all([
        db.select().from(schema.cronRuns).where(where)
          .orderBy(desc(schema.cronRuns.startedAt))
          .limit(limit).offset((page - 1) * limit),
        db.select({ n: count() }).from(schema.cronRuns).where(where),
      ]);
      return { rows, total: Number(totalRows[0]?.n ?? 0) };
    },

    listAdminActions: async ({
      actorEmail, targetEmail, action, page, limit,
    }: { actorEmail?: string; targetEmail?: string; action?: string; page: number; limit: number }) => {
      const actor  = alias(schema.users, "actor");
      const target = alias(schema.users, "target");

      const filters: SQL[] = [];
      if (action)      filters.push(eq(schema.adminActions.action, action));
      if (actorEmail)  filters.push(ilike(actor.email,  `%${actorEmail}%`));
      if (targetEmail) filters.push(ilike(target.email, `%${targetEmail}%`));
      const where = filters.length > 0 ? and(...filters) : undefined;

      const baseQuery = db
        .select({
          id:           schema.adminActions.id,
          at:           schema.adminActions.at,
          action:       schema.adminActions.action,
          payload:      schema.adminActions.payload,
          actorUserId:  schema.adminActions.actorUserId,
          actorEmail:   actor.email,
          targetUserId: schema.adminActions.targetUserId,
          targetEmail:  target.email,
        })
        .from(schema.adminActions)
        .leftJoin(actor,  eq(schema.adminActions.actorUserId,  actor.id))
        .leftJoin(target, eq(schema.adminActions.targetUserId, target.id));

      const countQuery = db
        .select({ n: count() })
        .from(schema.adminActions)
        .leftJoin(actor,  eq(schema.adminActions.actorUserId,  actor.id))
        .leftJoin(target, eq(schema.adminActions.targetUserId, target.id));

      const [rows, totalRows] = await Promise.all([
        baseQuery.where(where).orderBy(desc(schema.adminActions.at)).limit(limit).offset((page - 1) * limit),
        countQuery.where(where),
      ]);
      return { rows, total: Number(totalRows[0]?.n ?? 0) };
    },
  };
}
