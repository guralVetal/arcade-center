import { describe, it, expect } from "vitest";
import { CryptoQuery } from "./finance.js";
import { OilHistoryQuery } from "./oil.js";
import { ExchangersHistoryQuery } from "./exchangers.js";
import { UserByEmailQuery } from "./user.js";

describe("schema round-trips", () => {
  it("CryptoQuery defaults resolution", () => {
    expect(CryptoQuery.parse({ id: "abc" }).resolution).toBe("RESOLUTION_30_MINUTES");
  });
  it("OilHistoryQuery requires ISO dates", () => {
    expect(() => OilHistoryQuery.parse({ start_day: "01/01/2024", end_day: "2024-01-31" })).toThrow();
  });
  it("ExchangersHistoryQuery defaults currency to usd", () => {
    expect(ExchangersHistoryQuery.parse({}).currency).toBe("usd");
  });
  it("UserByEmailQuery rejects non-email", () => {
    expect(() => UserByEmailQuery.parse({ email: "not-an-email" })).toThrow();
  });
  it("ExchangersHistoryQuery rejects half-range", () => {
    expect(() => ExchangersHistoryQuery.parse({ start_day: "2024-01-01" })).toThrow();
    expect(() => ExchangersHistoryQuery.parse({ end_day: "2024-01-31" })).toThrow();
    expect(() => ExchangersHistoryQuery.parse({ start_day: "2024-01-01", end_day: "2024-01-31" })).not.toThrow();
    expect(() => ExchangersHistoryQuery.parse({})).not.toThrow();
  });
});
