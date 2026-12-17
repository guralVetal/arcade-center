import { describe, it, expect, vi } from "vitest";
import { withCronRun } from "./cron-run.js";

type Captured = {
  inserts: Array<Record<string, unknown>>;
  updates: Array<{ id: number; patch: Record<string, unknown> }>;
};

const makeDb = (captured: Captured, runId = 42) => ({
  insert: () => ({
    values: (row: Record<string, unknown>) => {
      captured.inserts.push(row);
      return {
        returning: () => Promise.resolve([{ id: runId }]),
      };
    },
  }),
  update: () => ({
    set: (patch: Record<string, unknown>) => ({
      where: () => {
        captured.updates.push({ id: runId, patch });
        return Promise.resolve();
      },
    }),
  }),
}) as never;

describe("withCronRun", () => {
  it("inserts a 'running' row, updates to 'success' on completion", async () => {
    const captured: Captured = { inserts: [], updates: [] };
    const db = makeDb(captured);
    const result = await withCronRun(db, "test-job", async () => "ok");
    expect(result).toBe("ok");
    expect(captured.inserts).toHaveLength(1);
    expect(captured.inserts[0]).toMatchObject({ jobName: "test-job", status: "running" });
    expect(captured.updates).toHaveLength(1);
    expect(captured.updates[0]?.patch).toMatchObject({ status: "success" });
    expect(captured.updates[0]?.patch.finishedAt).toBeInstanceOf(Date);
  });

  it("updates to 'failed' with error message and re-throws on failure", async () => {
    const captured: Captured = { inserts: [], updates: [] };
    const db = makeDb(captured);
    const failing = vi.fn().mockRejectedValue(new Error("boom"));
    await expect(withCronRun(db, "broken-job", failing)).rejects.toThrow("boom");
    expect(captured.updates).toHaveLength(1);
    expect(captured.updates[0]?.patch).toMatchObject({ status: "failed", error: "boom" });
  });

  it("captures non-Error throws as a string in 'error'", async () => {
    const captured: Captured = { inserts: [], updates: [] };
    const db = makeDb(captured);
    await expect(
      withCronRun(db, "weird-job", async () => { throw "string-error"; }),
    ).rejects.toBe("string-error");
    expect(captured.updates[0]?.patch).toMatchObject({ status: "failed", error: "string-error" });
  });
});
