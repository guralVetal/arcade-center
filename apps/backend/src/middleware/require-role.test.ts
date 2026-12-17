import { describe, it, expect } from "vitest";
import express from "express";
import request from "supertest";
import { requireRole, requireActive } from "./require-role.js";
import { errorMiddleware } from "./error.js";

type FakeUser = { uid?: string; email?: string; role?: string; blocked?: boolean };

const buildAppWithRole = (user: FakeUser | undefined, expected: string) => {
  const app = express();
  app.use((req, _res, next) => {
    if (user) (req as unknown as { user: FakeUser }).user = user;
    next();
  });
  app.get("/x", requireRole(expected), (_req, res) => res.json({ ok: true }));
  app.use(errorMiddleware(false));
  return app;
};

const buildAppWithActive = (user: FakeUser | undefined) => {
  const app = express();
  app.use((req, _res, next) => {
    if (user) (req as unknown as { user: FakeUser }).user = user;
    next();
  });
  app.get("/x", requireActive, (_req, res) => res.json({ ok: true }));
  app.use(errorMiddleware(false));
  return app;
};

describe("requireRole", () => {
  it("401 when no req.user", async () => {
    const res = await request(buildAppWithRole(undefined, "admin")).get("/x");
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("INVALID_TOKEN");
  });

  it("403 when role mismatches", async () => {
    const res = await request(buildAppWithRole({ role: "user" }, "admin")).get("/x");
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("FORBIDDEN");
  });

  it("200 when role matches", async () => {
    const res = await request(buildAppWithRole({ role: "admin" }, "admin")).get("/x");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
  });
});

describe("requireActive", () => {
  it("403 when user is blocked", async () => {
    const res = await request(buildAppWithActive({ role: "user", blocked: true })).get("/x");
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("BLOCKED");
  });

  it("200 when user is not blocked", async () => {
    const res = await request(buildAppWithActive({ role: "user", blocked: false })).get("/x");
    expect(res.status).toBe(200);
  });

  it("200 when blocked flag is missing", async () => {
    const res = await request(buildAppWithActive({ role: "user" })).get("/x");
    expect(res.status).toBe(200);
  });
});
