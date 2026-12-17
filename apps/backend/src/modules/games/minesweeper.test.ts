import { describe, it, expect, vi } from "vitest";
import { MinesweeperGame, minesweeperEventCodec, type MinesweeperSettings } from "@pkg/shared";
import { verifyMinesweeperResult } from "./minesweeper.js";
import { gamesService } from "./service.js";
import type { GamesQueries } from "./queries.js";

const SESSION_ID = "44444444-4444-4444-8444-444444444444";
const startedAt = new Date("2026-11-01T10:00:00Z");
const settings = { difficulty: 1, questionMarks: true, mode: "classic" as const };
const session = (seed = 2024, s = settings) => ({ id: SESSION_ID, seed, settings: s, startedAt });
const after = (ms: number) => new Date(startedAt.getTime() + ms);

/**
 * Plays like a careful player who can see the mines: opens every safe cell (and optionally
 * flags the mines), one click per 300 ms. `loseAfter` clicks a mine after that many reveals.
 */
export const playMinesweeper = (
  seed = 2024, opts: { flag?: boolean; loseAfter?: number; s?: Omit<MinesweeperSettings, "seed"> } = {},
) => {
  const g = new MinesweeperGame({ seed, ...(opts.s ?? settings) });
  let t = 1000;
  g.input("reveal", Math.floor(g.size / 2), t);
  let reveals = 0;
  for (let i = 0; i < g.size && !g.over; i++) {
    t += 300;
    if (g.isMine(i)) {
      if (opts.flag) g.input("flag", i, t);
      continue;
    }
    if (opts.loseAfter !== undefined && reveals >= opts.loseAfter) {
      const mine = Array.from(g.mines!).findIndex((m) => m === 1);
      g.input("reveal", mine, t);
      break;
    }
    if (g.state[i] === 0) { g.input("reveal", i, t); reveals++; }
  }
  expect(g.over).toBe(true);
  return g;
};

const payloadOf = (g: MinesweeperGame) => {
  const s = g.stats();
  return {
    sessionId: SESSION_ID,
    events: minesweeperEventCodec.encode(g.events),
    claimed: { score: s.score, won: s.won, level: s.level, durationMs: s.durationMs, revealed: s.revealed, flags: s.flags },
  };
};

describe("verifyMinesweeperResult", () => {
  it("accepts an honest win and stores the replayed details", () => {
    const g = playMinesweeper(2024, { flag: true });
    const res = verifyMinesweeperResult(session(), payloadOf(g), after(g.stats().gameTimeMs + 1000));
    expect(res).toMatchObject({ score: g.stats().score, level: 1, difficulty: 1 });
    expect(res.details).toMatchObject({
      won: true, rows: 9, cols: 9, mines: 10, correctFlags: 10, wrongFlags: 0, usedFlags: true, minesFound: 10,
    });
  });

  it("accepts and stores a loss", () => {
    const g = playMinesweeper(2024, { loseAfter: 3 });
    const res = verifyMinesweeperResult(session(), payloadOf(g), after(60_000));
    expect(res.details).toMatchObject({ won: false });
    expect(g.won).toBe(false);
  });

  it.each([
    ["score", (c: Record<string, unknown>) => ({ ...c, score: (c.score as number) + 50 })],
    ["won", (c: Record<string, unknown>) => ({ ...c, won: !c.won })],
    ["durationMs", (c: Record<string, unknown>) => ({ ...c, durationMs: (c.durationMs as number) - 5000 })],
    ["revealed", (c: Record<string, unknown>) => ({ ...c, revealed: (c.revealed as number) + 1 })],
    ["flags", (c: Record<string, unknown>) => ({ ...c, flags: (c.flags as number) + 1 })],
    ["level", (c: Record<string, unknown>) => ({ ...c, level: 2 })],
  ])("rejects a tampered %s", (_f, tamper) => {
    const g = playMinesweeper(2024, { flag: true });
    const p = payloadOf(g);
    expect(() => verifyMinesweeperResult(session(), { ...p, claimed: tamper(p.claimed) }, after(600_000))).toThrow(/does not match/);
  });

  it("rejects an unfinished game", () => {
    const g = new MinesweeperGame({ seed: 2024, ...settings });
    g.input("reveal", 40, 100);
    const s = g.stats();
    const p = { sessionId: SESSION_ID, events: minesweeperEventCodec.encode(g.events), claimed: { score: s.score, won: false, level: 1, durationMs: 0, revealed: s.revealed, flags: 0 } };
    expect(() => verifyMinesweeperResult(session(), p, after(60_000))).toThrow(/not finished/);
  });

  it("rejects a faster-than-possible game and a different seed / difficulty", () => {
    const g = playMinesweeper(2024);
    expect(() => verifyMinesweeperResult(session(), payloadOf(g), after(1000))).toThrow();
    expect(() => verifyMinesweeperResult(session(9), payloadOf(g), after(600_000))).toThrow();
    expect(() => verifyMinesweeperResult(session(2024, { ...settings, difficulty: 2 }), payloadOf(g), after(600_000))).toThrow();
  });
});

describe("minesweeper achievements via the service", () => {
  it("unlocks win-based achievements from the verified result", async () => {
    const g = playMinesweeper(2024, { flag: true });
    const unlockedAt = new Date("2026-11-01T10:05:00Z");
    const q = {
      findUserIdByEmail: vi.fn().mockResolvedValue(7),
      findSession: vi.fn().mockResolvedValue({ id: SESSION_ID, userId: 7, gameCode: "minesweeper", seed: 2024, settings, status: "started", startedAt }),
      bestScore: vi.fn().mockResolvedValue(0),
      finishSessionWithResult: vi.fn().mockImplementation(async (_id: string, row: Record<string, unknown>, _e: unknown, evaluate: (t: Record<string, number>) => string[]) => ({
        result: { id: 1, ...row, createdAt: unlockedAt },
        unlocked: evaluate({ wins: 1 }).map((achievementCode) => ({ achievementCode, unlockedAt })),
      })),
    };
    const svc = gamesService({} as never, q as unknown as GamesQueries);
    const res = await svc.submitResult("me@x.co", "minesweeper", payloadOf(g), after(g.stats().gameTimeMs + 1000));
    const codes = res.newAchievements.map((a) => a.code);
    expect(codes).toEqual(expect.arrayContaining(["first_win", "beginner_master", "flag_master", "perfect_game"]));
    expect(codes).not.toContain("expert");
    // Careful bot needs ~80 clicks × 300 ms ≈ 24 s → under 60 s.
    expect(codes).toContain("speed_demon");
  });
});
