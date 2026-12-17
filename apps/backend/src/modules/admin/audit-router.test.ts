import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import request from "supertest";
import { adminAuditRouter } from "./audit-router.js";
import type { AdminAuditService } from "./audit-service.js";
import { errorMiddleware } from "../../middleware/error.js";

const buildApp = (svc: AdminAuditService) => {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { (req as unknown as { user: object }).user = { email: "admin@x.co", role: "admin" }; next(); });
  app.use("/api/admin", adminAuditRouter(svc));
  app.use(errorMiddleware(false));
  return app;
};

describe("admin audit router", () => {
  let svc: AdminAuditService;

  beforeEach(() => {
    svc = {
      listLoginEvents: vi.fn().mockResolvedValue({ rows: [{ id: 1 }], total: 1 }),
      listCronRuns: vi.fn().mockResolvedValue({ rows: [{ id: 2 }], total: 1 }),
      listAdminActions: vi.fn().mockResolvedValue({ rows: [{ id: 3 }], total: 1 }),
    };
  });

  it("GET /login-events forwards filters", async () => {
    const res = await request(buildApp(svc))
      .get("/api/admin/login-events")
      .query({ email: "u@x.co", page: 2, limit: 10 });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ rows: [{ id: 1 }], total: 1 });
    expect(svc.listLoginEvents).toHaveBeenCalledWith(
      expect.objectContaining({ email: "u@x.co", page: 2, limit: 10 }),
    );
  });

  it("GET /login-events rejects bad ISO date", async () => {
    const res = await request(buildApp(svc)).get("/api/admin/login-events").query({ from: "not-iso" });
    expect(res.status).toBe(400);
  });

  it("GET /cron-runs forwards status filter", async () => {
    const res = await request(buildApp(svc)).get("/api/admin/cron-runs").query({ status: "failed" });
    expect(res.status).toBe(200);
    expect(svc.listCronRuns).toHaveBeenCalledWith(expect.objectContaining({ status: "failed" }));
  });

  it("GET /cron-runs rejects unknown status", async () => {
    const res = await request(buildApp(svc)).get("/api/admin/cron-runs").query({ status: "weird" });
    expect(res.status).toBe(400);
  });

  it("GET /admin-actions forwards action+actor filters", async () => {
    const res = await request(buildApp(svc))
      .get("/api/admin/admin-actions")
      .query({ action: "role_change", actorEmail: "a@x.co" });
    expect(res.status).toBe(200);
    expect(svc.listAdminActions).toHaveBeenCalledWith(
      expect.objectContaining({ action: "role_change", actorEmail: "a@x.co" }),
    );
  });

  it("uses defaults for pagination when missing", async () => {
    const res = await request(buildApp(svc)).get("/api/admin/login-events");
    expect(res.status).toBe(200);
    expect(svc.listLoginEvents).toHaveBeenCalledWith(expect.objectContaining({ page: 1, limit: 50 }));
  });
});
