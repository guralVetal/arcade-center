import { describe, it, expect, vi } from "vitest";
import { schema } from "@pkg/db";
import type { Db } from "@pkg/db";
import { runInitialJobs } from "./initial-run.js";

// Stub db: select().from(table).limit(1) → rows for that table.
const makeDb = (rowsByTable: Map<unknown, unknown[]>) =>
  ({
    select: () => ({
      from: (table: unknown) => ({ limit: () => Promise.resolve(rowsByTable.get(table) ?? []) }),
    }),
  }) as unknown as Db;

const log = { info: vi.fn() };

describe("runInitialJobs", () => {
  it("runs only jobs whose table is empty", async () => {
    const db = makeDb(new Map<unknown, unknown[]>([[schema.brentOilData, [{ id: 1 }]]]));
    const exchangers = vi.fn().mockResolvedValue(undefined);
    const oil = vi.fn().mockResolvedValue(undefined);
    const ran = await runInitialJobs(db, [
      { name: "exchangers", table: schema.exchangers, run: exchangers },
      { name: "oil", table: schema.brentOilData, run: oil },
    ], log);
    expect(ran).toEqual(["exchangers"]);
    expect(exchangers).toHaveBeenCalledOnce();
    expect(oil).not.toHaveBeenCalled();
  });

  it("runs nothing when every table has data", async () => {
    const db = makeDb(new Map<unknown, unknown[]>([
      [schema.exchangers, [{ id: 1 }]],
      [schema.brentOilData, [{ id: 1 }]],
    ]));
    const run = vi.fn();
    const ran = await runInitialJobs(db, [
      { name: "exchangers", table: schema.exchangers, run },
      { name: "oil", table: schema.brentOilData, run },
    ], log);
    expect(ran).toEqual([]);
    expect(run).not.toHaveBeenCalled();
  });
});
