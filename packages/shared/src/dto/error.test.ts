import { describe, it, expect } from "vitest";
import { ApiErrorSchema, type ApiError } from "./error.js";

describe("ApiErrorSchema", () => {
  it("accepts a well-formed error", () => {
    const value: ApiError = { error: { code: "BAD_REQUEST", message: "x" } };
    expect(ApiErrorSchema.parse(value)).toEqual(value);
  });

  it("rejects malformed input", () => {
    expect(() => ApiErrorSchema.parse({ error: { message: "x" } })).toThrow();
  });
});
