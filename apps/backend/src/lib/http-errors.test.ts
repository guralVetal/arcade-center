import { describe, it, expect } from "vitest";
import { BadRequestError, UnauthorizedError } from "./http-errors.js";

describe("http-errors", () => {
  it("BadRequestError has 400 + code", () => {
    const e = new BadRequestError("BAD_REQUEST", "bad");
    expect(e.status).toBe(400);
    expect(e.code).toBe("BAD_REQUEST");
  });
  it("UnauthorizedError has 401", () => {
    expect(new UnauthorizedError("MISSING_TOKEN", "x").status).toBe(401);
  });
});
