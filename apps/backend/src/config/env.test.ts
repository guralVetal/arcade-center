import { describe, it, expect } from "vitest";
import { loadEnv } from "./env.js";

const valid = {
  PORT: "4000", NODE_ENV: "development", LOG_LEVEL: "info",
  DB_HOST: "x", DB_PORT: "5432", DB_USER: "u", DB_PASSWORD: "p", DB_NAME: "d",
  FIREBASE_PROJECT_ID: "p", FIREBASE_CLIENT_EMAIL: "e@x.com",
  FIREBASE_PRIVATE_KEY: "key", OPEN_WEATHER_MAP_KEY: "x", RAPIDAPI_KEY: "x",
  ADMIN_EMAIL: "admin@example.com",
};

describe("loadEnv", () => {
  it("parses a valid env", () => {
    const out = loadEnv(valid);
    expect(out.PORT).toBe(4000);
  });

  it("rejects missing DB_HOST", () => {
    const { DB_HOST: _drop, ...rest } = valid;
    expect(() => loadEnv(rest)).toThrow();
  });

  it("rejects empty-string DB_HOST", () => {
    expect(() => loadEnv({ ...valid, DB_HOST: "" })).toThrow();
  });

  it("treats empty-string PORT as unset and falls through to default", () => {
    expect(loadEnv({ ...valid, PORT: "" }).PORT).toBe(4000);
  });

  it("treats empty-string DB_PORT as unset and falls through to default", () => {
    expect(loadEnv({ ...valid, DB_PORT: "" }).DB_PORT).toBe(5432);
  });

  it("falls through to defaults when port fields are undefined", () => {
    const { PORT: _p, DB_PORT: _d, ...rest } = valid;
    const out = loadEnv(rest);
    expect(out.PORT).toBe(4000);
    expect(out.DB_PORT).toBe(5432);
  });

  it("rejects missing ADMIN_EMAIL", () => {
    const { ADMIN_EMAIL: _drop, ...rest } = valid;
    expect(() => loadEnv(rest)).toThrow();
  });

  it("rejects malformed ADMIN_EMAIL", () => {
    expect(() => loadEnv({ ...valid, ADMIN_EMAIL: "not-an-email" })).toThrow();
  });

  it("rejects when neither Firebase env vars nor file path are set", () => {
    const {
      FIREBASE_PROJECT_ID: _p,
      FIREBASE_CLIENT_EMAIL: _e,
      FIREBASE_PRIVATE_KEY: _k,
      ...rest
    } = valid;
    expect(() => loadEnv(rest)).toThrow();
  });

  it("accepts Firebase config via file path alone", () => {
    const {
      FIREBASE_PROJECT_ID: _p,
      FIREBASE_CLIENT_EMAIL: _e,
      FIREBASE_PRIVATE_KEY: _k,
      ...rest
    } = valid;
    expect(() =>
      loadEnv({ ...rest, FIREBASE_SERVICE_ACCOUNT_FILE: "/path/to/creds.json" })
    ).not.toThrow();
  });

  it("treats empty-string Firebase env vars as unset (compose substitutes ${VAR:-} to '')", () => {
    const {
      FIREBASE_PROJECT_ID: _p,
      FIREBASE_CLIENT_EMAIL: _e,
      FIREBASE_PRIVATE_KEY: _k,
      ...rest
    } = valid;
    expect(() => loadEnv({
      ...rest,
      FIREBASE_PROJECT_ID: "",
      FIREBASE_CLIENT_EMAIL: "",
      FIREBASE_PRIVATE_KEY: "",
      FIREBASE_SERVICE_ACCOUNT_FILE: "/path/to/creds.json",
    })).not.toThrow();
  });
});
