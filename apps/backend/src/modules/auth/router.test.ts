import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import request from "supertest";
import { authEventsRouter } from "./router.js";
import { errorMiddleware } from "../../middleware/error.js";

const buildApp = (recordLogin: ReturnType<typeof vi.fn>) => {
  const app = express();
  app.use(express.json());
  app.use("/api/auth", authEventsRouter({ recordLogin } as never));
  app.use(errorMiddleware(false));
  return app;
};

describe("POST /api/auth/login-event", () => {
  beforeEach(() => vi.clearAllMocks());

  it("records a successful login event", async () => {
    const recordLogin = vi.fn().mockResolvedValue(undefined);
    const res = await request(buildApp(recordLogin))
      .post("/api/auth/login-event")
      .set("User-Agent", "vitest")
      .send({ email: "a@b.co", success: true });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    expect(recordLogin).toHaveBeenCalledWith(
      expect.objectContaining({ email: "a@b.co", success: true, userAgent: "vitest" }),
    );
  });

  it("records a failed login event with reason", async () => {
    const recordLogin = vi.fn().mockResolvedValue(undefined);
    const res = await request(buildApp(recordLogin))
      .post("/api/auth/login-event")
      .send({ email: "a@b.co", success: false, reason: "auth/wrong-password" });
    expect(res.status).toBe(200);
    expect(recordLogin).toHaveBeenCalledWith(
      expect.objectContaining({ email: "a@b.co", success: false, reason: "auth/wrong-password" }),
    );
  });

  it("rejects malformed email with 400", async () => {
    const recordLogin = vi.fn();
    const res = await request(buildApp(recordLogin))
      .post("/api/auth/login-event")
      .send({ email: "not-an-email", success: true });
    expect(res.status).toBe(400);
    expect(recordLogin).not.toHaveBeenCalled();
  });

  it("rejects missing success flag with 400", async () => {
    const recordLogin = vi.fn();
    const res = await request(buildApp(recordLogin))
      .post("/api/auth/login-event")
      .send({ email: "a@b.co" });
    expect(res.status).toBe(400);
    expect(recordLogin).not.toHaveBeenCalled();
  });
});
