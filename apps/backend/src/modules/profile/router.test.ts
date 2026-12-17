import { beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
import { avatarPresetsRouter, profileRouter } from "./router.js";
import type { ProfileService } from "./service.js";
import { errorMiddleware } from "../../middleware/error.js";

const buildApp = (svc: ProfileService, user: object | null = { email: "me@x.co", role: "user" }) => {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { if (user) (req as unknown as { user: object }).user = user; next(); });
  app.use("/api/profile", profileRouter(svc));
  app.use("/api/avatars/presets", avatarPresetsRouter());
  app.use(errorMiddleware(false));
  return app;
};

describe("profile router", () => {
  let svc: { [K in keyof ProfileService]: ReturnType<typeof vi.fn> };
  beforeEach(() => {
    svc = {
      overview: vi.fn().mockResolvedValue({ player: {} }),
      achievements: vi.fn().mockResolvedValue({ achievements: [] }),
      activity: vi.fn().mockResolvedValue({ rows: [], total: 0 }),
      progress: vi.fn().mockResolvedValue({ progress: {} }),
      setAvatarPreset: vi.fn().mockResolvedValue({ avatar: "/api/avatars/presets/fox.svg" }),
    };
  });
  const app = () => buildApp(svc as unknown as ProfileService);

  it("returns the caller's own overview — user ids from the client are ignored", async () => {
    const res = await request(app()).get("/api/profile/overview").query({ tz: "Europe/Kyiv", userId: 1, email: "victim@x.co" });
    expect(res.status).toBe(200);
    expect(svc.overview).toHaveBeenCalledWith("me@x.co", "Europe/Kyiv");
  });

  it("has no route to read another player's profile", async () => {
    expect((await request(app()).get("/api/profile/2/overview")).status).toBe(404);
  });

  it("401s without an e-mail on the token", async () => {
    const res = await request(buildApp(svc as unknown as ProfileService, {})).get("/api/profile/overview");
    expect(res.status).toBe(401);
    expect(svc.overview).not.toHaveBeenCalled();
  });

  it("validates the time zone and activity paging", async () => {
    expect((await request(app()).get("/api/profile/overview").query({ tz: "'; drop table users" })).status).toBe(400);
    expect((await request(app()).get("/api/profile/activity").query({ limit: 500 })).status).toBe(400);
    expect((await request(app()).get("/api/profile/activity").query({ game: "pong" })).status).toBe(400);
    const ok = await request(app()).get("/api/profile/activity").query({ page: 2, limit: 5, game: "2048" });
    expect(ok.status).toBe(200);
    expect(svc.activity).toHaveBeenCalledWith("me@x.co", 2, 5, "2048");
  });

  it("only accepts built-in avatar presets", async () => {
    expect((await request(app()).put("/api/profile/avatar").send({ preset: "../../etc/passwd" })).status).toBe(400);
    const res = await request(app()).put("/api/profile/avatar").send({ preset: "fox" });
    expect(res.status).toBe(200);
    expect(svc.setAvatarPreset).toHaveBeenCalledWith("me@x.co", { preset: "fox" });
  });

  it("serves preset avatars as SVG and 404s unknown ones", async () => {
    const res = await request(app()).get("/api/avatars/presets/fox.svg");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("image/svg+xml");
    expect((await request(app()).get("/api/avatars/presets/nope.svg")).status).toBe(404);
  });
});
