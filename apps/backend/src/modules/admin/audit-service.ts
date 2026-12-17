import type { Db } from "@pkg/db";
import { adminAuditQueries } from "./audit-queries.js";

export function adminAuditService(db: Db) {
  const q = adminAuditQueries(db);
  return {
    listLoginEvents:  q.listLoginEvents,
    listCronRuns:     q.listCronRuns,
    listAdminActions: q.listAdminActions,
  };
}
export type AdminAuditService = ReturnType<typeof adminAuditService>;
