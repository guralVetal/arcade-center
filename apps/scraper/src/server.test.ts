import { describe, it, expect } from "vitest";
import cron from "node-cron";

describe("scraper smoke", () => {
  it("registers a cron schedule without throwing", () => {
    const t = cron.schedule("0 8-18/1 * * *", () => {});
    expect(t).toBeDefined();
    t.stop();
  });
});
