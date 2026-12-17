import { describe, it, expect } from "vitest";
import { ExchangeHistoryQuery } from "./exchange.js";

describe("ExchangeHistoryQuery", () => {
  it("accepts valid YYYYMMDD", () => {
    expect(ExchangeHistoryQuery.parse({ start: "20240101", end: "20240131", valcode: "USD" }))
      .toEqual({ start: "20240101", end: "20240131", valcode: "USD" });
  });
  it("rejects non-YYYYMMDD", () => {
    expect(() => ExchangeHistoryQuery.parse({ start: "2024-01-01", end: "20240131", valcode: "USD" }))
      .toThrow();
  });
});
