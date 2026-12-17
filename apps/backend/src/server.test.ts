import { describe, it, expect } from "vitest";
import request from "supertest";
import type admin from "firebase-admin";
import { buildApp } from "./server.js";

const fakeDeps = {
  env: { NODE_ENV: "test" } as never,
  db: {} as never,
  firebase: {} as unknown as admin.app.App,
};

describe("backend smoke", () => {
  it("GET /health returns ok without auth", async () => {
    const res = await request(buildApp(fakeDeps)).get("/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
  });

  it("GET /api-docs.json exposes every router's paths", async () => {
    const res = await request(buildApp(fakeDeps)).get("/api-docs.json");
    expect(res.status).toBe(200);
    const paths = Object.keys(res.body.paths ?? {});
    for (const expected of [
      "/exchange",
      "/exchange/current",
      "/exchange/pryvat24",
      "/exchange/pryvatbank",
      "/weather/current",
      "/weather/forecast",
      "/weather/air-pollution",
      "/weather/radar-tile/{layer}/{z}/{x}/{y}",
      "/finance/cryptocurrency",
      "/finance",
      "/oil",
      "/oil/parse-brent",
      "/exchangers_lviv",
      "/exchangers_lviv/latest",
      "/exchangers_lviv/parse",
      "/user",
      "/user/me",
      "/user/me/avatar",
      "/auth/login-event",
      "/admin/users",
      "/admin/users/{id}",
      "/admin/users/{id}/role",
      "/admin/users/{id}/block",
      "/admin/login-events",
      "/admin/cron-runs",
      "/admin/admin-actions",
    ]) {
      expect(paths).toContain(expected);
    }
  });

  it("documents response shapes that match runtime contracts", async () => {
    const res = await request(buildApp(fakeDeps)).get("/api-docs.json");
    expect(res.status).toBe(200);

    // Pin a few response shapes that diverged silently before — these guard against
    // OpenAPI doc drift relative to what handlers actually return.
    const get = (path: string, method: string) =>
      res.body.paths?.[path]?.[method]?.responses?.["200"]?.content?.["application/json"]?.schema;

    // Admin list returns { rows, total } — NOT { items, page, limit }
    const usersList = get("/admin/users", "get");
    expect(Object.keys(usersList?.properties ?? {})).toEqual(["rows", "total"]);

    // GET /user returns an array, not a nullable single row
    expect(get("/user", "get")?.type).toBe("array");

    // POST /oil/parse-brent returns an array of { mark, counts }
    const oilParse = get("/oil/parse-brent", "post");
    expect(oilParse?.type).toBe("array");
    expect(Object.keys(oilParse?.items?.properties ?? {})).toEqual(["mark", "counts"]);

    // Multipart avatar upload must surface as binary so Swagger UI renders a file picker.
    const avatar = res.body.paths?.["/user/me/avatar"]?.post?.requestBody
      ?.content?.["multipart/form-data"]?.schema?.properties?.avatar;
    expect(avatar?.format).toBe("binary");
  });
});
