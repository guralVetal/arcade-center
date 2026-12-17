import { Router } from "express";
import { LoginEventsQuery, CronRunsQuery, AdminActionsQuery } from "@pkg/shared";
import type { AdminAuditService } from "./audit-service.js";
import "./audit-openapi.js";

export function adminAuditRouter(svc: AdminAuditService): Router {
  const r = Router();

  r.get("/login-events", async (req, res, next) => {
    try {
      const q = LoginEventsQuery.parse(req.query);
      res.json(await svc.listLoginEvents(q));
    } catch (e) { next(e); }
  });

  r.get("/cron-runs", async (req, res, next) => {
    try {
      const q = CronRunsQuery.parse(req.query);
      res.json(await svc.listCronRuns(q));
    } catch (e) { next(e); }
  });

  r.get("/admin-actions", async (req, res, next) => {
    try {
      const q = AdminActionsQuery.parse(req.query);
      res.json(await svc.listAdminActions(q));
    } catch (e) { next(e); }
  });

  return r;
}
