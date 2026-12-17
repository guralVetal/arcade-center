import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import request from "supertest";
import { adminUsersRouter } from "./users-router.js";
import type { AdminUsersService } from "./users-service.js";
import { errorMiddleware } from "../../middleware/error.js";
import { requireRole } from "../../middleware/require-role.js";

type FakeUser = { email?: string; role?: string; blocked?: boolean };

const buildApp = (svc: AdminUsersService, user: FakeUser = { email: "admin@x.co", role: "admin" }) => {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { (req as unknown as { user: FakeUser }).user = user; next(); });
  app.use("/api/admin/users", requireRole("admin"), adminUsersRouter(svc));
  app.use(errorMiddleware(false));
  return app;
};

const userRow = (over: Partial<{ id: number; email: string; roleCode: string; blocked: boolean }> = {}) => ({
  id: 1,
  email: "u@x.co",
  firstname: "U",
  lastname: null,
  mobile: null,
  avatar: null,
  theme: null,
  registeredat: new Date().toISOString(),
  lastlogin: null,
  roleid: 1,
  roleCode: "user",
  blocked: false,
  blockedat: null,
  blockedreason: null,
  ...over,
});

describe("admin users router", () => {
  let svc: AdminUsersService;

  beforeEach(() => {
    svc = {
      list: vi.fn().mockResolvedValue({ rows: [userRow()], total: 1 }),
      byId: vi.fn().mockResolvedValue(userRow()),
      updateProfile: vi.fn().mockResolvedValue(userRow({ id: 5 })),
      setRole: vi.fn().mockResolvedValue(userRow({ roleCode: "admin" })),
      setBlocked: vi.fn().mockResolvedValue(userRow({ blocked: true })),
    };
  });

  it("403 when caller is not admin", async () => {
    const res = await request(buildApp(svc, { email: "u@x.co", role: "user" })).get("/api/admin/users");
    expect(res.status).toBe(403);
  });

  it("GET / returns paginated list", async () => {
    const res = await request(buildApp(svc)).get("/api/admin/users").query({ page: 2, limit: 10, q: "alice" });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ rows: [expect.any(Object)], total: 1 });
    expect(svc.list).toHaveBeenCalledWith({ page: 2, limit: 10, q: "alice" });
  });

  it("GET /:id returns single user or 404", async () => {
    const res = await request(buildApp(svc)).get("/api/admin/users/1");
    expect(res.status).toBe(200);
    expect(svc.byId).toHaveBeenCalledWith(1);

    (svc.byId as ReturnType<typeof vi.fn>).mockResolvedValueOnce(null);
    const miss = await request(buildApp(svc)).get("/api/admin/users/999");
    expect(miss.status).toBe(404);
  });

  it("PATCH /:id updates profile and forwards actor email", async () => {
    const res = await request(buildApp(svc)).patch("/api/admin/users/5").send({ firstname: "New" });
    expect(res.status).toBe(200);
    expect(svc.updateProfile).toHaveBeenCalledWith("admin@x.co", 5, expect.objectContaining({ firstname: "New" }));
  });

  it("PATCH /:id/role sets role", async () => {
    const res = await request(buildApp(svc)).patch("/api/admin/users/7/role").send({ roleCode: "admin" });
    expect(res.status).toBe(200);
    expect(svc.setRole).toHaveBeenCalledWith("admin@x.co", 7, "admin");
  });

  it("PATCH /:id/role rejects unknown role with 400", async () => {
    const res = await request(buildApp(svc)).patch("/api/admin/users/7/role").send({ roleCode: "owner" });
    expect(res.status).toBe(400);
    expect(svc.setRole).not.toHaveBeenCalled();
  });

  it("PATCH /:id/block toggles blocked + carries reason", async () => {
    const res = await request(buildApp(svc)).patch("/api/admin/users/9/block").send({ blocked: true, reason: "spam" });
    expect(res.status).toBe(200);
    expect(svc.setBlocked).toHaveBeenCalledWith("admin@x.co", 9, true, "spam");
  });

  it("rejects non-numeric :id with 400", async () => {
    const res = await request(buildApp(svc)).get("/api/admin/users/abc");
    expect(res.status).toBe(400);
  });
});
