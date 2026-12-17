import { describe, it, expect, vi } from "vitest";
import { Game2048, game2048EventCodec, type Direction2048 } from "@pkg/shared";
import { restore2048Progress, verify2048Result } from "./g2048.js";
import { gamesService } from "./service.js";
import type { GamesQueries } from "./queries.js";

const SESSION_ID = "55555555-5555-4555-8555-555555555555";
const startedAt = new Date("2026-11-01T10:00:00Z");
const settings = { difficulty: 1, continueAfterWin: true, mode: "classic" as const };
const session = (seed = 31, s: Record<string, unknown> = settings) => ({ id: SESSION_ID, seed, settings: s, startedAt });
const after = (ms: number) => new Date(startedAt.getTime() + ms);

/** Plays a real game with a fixed preference order until it ends (or `maxMoves`). */
export const play2048 = (seed = 31, opts: { maxMoves?: number; s?: typeof settings; hint?: boolean; undo?: boolean } = {}) => {
  const g = new Game2048({ seed, ...(opts.s ?? settings) });
  let t = 1000;
  for (let i = 0; i < (opts.maxMoves ?? 10_000) && !g.over; i++) {
    t += 150;
    if (opts.hint && i === 3) g.input("hint", t);
    if (opts.undo && i === 5) g.input("undo", t);
    for (const d of ["down", "left", "right", "up"] as Direction2048[]) if (g.input(d, t)) break;
  }
  return g;
};

const payloadOf = (g: Game2048) => {
  const s = g.stats();
  return {
    sessionId: SESSION_ID,
    events: game2048EventCodec.encode(g.events),
    claimed: {
      score: s.score, level: s.level, durationMs: s.durationMs, maxTile: s.maxTile, moves: s.moves,
      merges: s.merges, hintsUsed: s.hintsUsed, undosUsed: s.undosUsed, won: s.won,
    },
  };
};

describe("verify2048Result", () => {
  it("accepts an honest finished game and stores the replayed details", () => {
    const g = play2048(31, { hint: true, undo: true });
    expect(g.over).toBe(true);
    const res = verify2048Result(session(), payloadOf(g), after(g.stats().gameTimeMs + 1000));
    expect(res).toMatchObject({ score: g.score, level: 1, difficulty: 1 });
    expect(res.details).toMatchObject({
      size: 3, target: 128, maxTile: g.maxTile, moves: g.moves, merges: g.merges, hintsUsed: 1, undosUsed: 1,
      won: g.won, gameOver: g.gameOver,
    });
  });

  it.each(["score", "maxTile", "moves", "merges", "hintsUsed", "undosUsed"] as const)("rejects a tampered %s", (field) => {
    const g = play2048();
    const p = payloadOf(g);
    p.claimed[field] += field === "maxTile" ? 1024 : 1;
    expect(() => verify2048Result(session(), p, after(600_000))).toThrow(/does not match/);
  });

  it("rejects a forged win, an unfinished game and another difficulty", () => {
    const g = play2048();
    const p = payloadOf(g);
    expect(() => verify2048Result(session(), { ...p, claimed: { ...p.claimed, won: !p.claimed.won } }, after(600_000))).toThrow();
    const partial = play2048(31, { maxMoves: 5 });
    expect(() => verify2048Result(session(), payloadOf(partial), after(600_000))).toThrow(/not finished/);
    expect(() => verify2048Result(session(31, { ...settings, difficulty: 2 }), p, after(600_000))).toThrow();
  });
});

describe("restore2048Progress", () => {
  it("summarises a valid unfinished log", () => {
    const g = play2048(31, { maxMoves: 6 });
    const summary = restore2048Progress(session(), game2048EventCodec.encode(g.events), g.t + 10, after(60_000));
    expect(summary).toMatchObject({ score: g.score, moves: g.moves, maxTile: g.maxTile, size: 3 });
  });

  it("refuses finished games, bad logs and impossible elapsed times", () => {
    const done = play2048();
    expect(() => restore2048Progress(session(), game2048EventCodec.encode(done.events), done.t, after(600_000))).toThrow(/finished/);
    expect(() => restore2048Progress(session(), "x1.y2", 0, after(60_000))).toThrow(/Malformed/);
    const g = play2048(31, { maxMoves: 6 });
    expect(() => restore2048Progress(session(), game2048EventCodec.encode(g.events), 0, after(60_000))).toThrow(/elapsed/);
    expect(() => restore2048Progress(session(), game2048EventCodec.encode(g.events), 3_600_000, after(60_000))).toThrow(/elapsed/);
  });
});

describe("resumable sessions in the service", () => {
  const makeQ = () => ({
    findUserIdByEmail: vi.fn().mockResolvedValue(7),
    insertSession: vi.fn().mockImplementation(async (row: Record<string, unknown>) => ({ id: SESSION_ID, ...row, startedAt })),
    abandonActiveSessions: vi.fn().mockResolvedValue(1),
    findActiveSession: vi.fn(),
    findSession: vi.fn(),
    saveProgress: vi.fn().mockResolvedValue({ id: SESSION_ID, progressUpdatedAt: after(5000) }),
    bestScore: vi.fn().mockResolvedValue(0),
    finishSessionWithResult: vi.fn().mockImplementation(async (_id: string, row: Record<string, unknown>) => ({
      result: { id: 1, ...row, createdAt: after(9000) }, unlocked: [],
    })),
  });
  const svcOf = (q: ReturnType<typeof makeQ>) => gamesService({} as never, q as unknown as GamesQueries);

  it("starting a 2048 game abandons the previous unfinished one; other games don't", async () => {
    const q = makeQ();
    await svcOf(q).startSession("me@x.co", "2048", { difficulty: 3 });
    expect(q.abandonActiveSessions).toHaveBeenCalledWith(7, "2048");
    expect(q.insertSession).toHaveBeenCalledWith(expect.objectContaining({ settings: { difficulty: 3, continueAfterWin: true, mode: "classic" } }));
    q.abandonActiveSessions.mockClear();
    await svcOf(q).startSession("me@x.co", "cube-lines", { startLevel: 1, autoLevel: true });
    expect(q.abandonActiveSessions).not.toHaveBeenCalled();
  });

  it("returns the active session with its saved progress", async () => {
    const q = makeQ();
    q.findActiveSession.mockResolvedValue({
      id: SESSION_ID, seed: 31, settings, startedAt, status: "started",
      progress: { events: "d0", elapsedMs: 500, summary: { score: 4 } }, progressUpdatedAt: after(600),
    });
    const res = await svcOf(q).getActiveSession("me@x.co", "2048", after(1000));
    expect(res).toMatchObject({ sessionId: SESSION_ID, seed: 31, progress: { events: "d0", elapsedMs: 500, summary: { score: 4 } } });
    // 30-day window for 2048.
    expect(q.findActiveSession.mock.calls[0]![2].getTime()).toBe(after(1000).getTime() - 30 * 24 * 3600_000);
  });

  it("saves validated progress only for the owner's active game", async () => {
    const q = makeQ();
    const g = play2048(31, { maxMoves: 6 });
    q.findSession.mockResolvedValue({ id: SESSION_ID, userId: 7, seed: 31, settings, startedAt, status: "started" });
    const body = { sessionId: SESSION_ID, events: game2048EventCodec.encode(g.events), elapsedMs: g.t + 50 };
    const res = await svcOf(q).saveProgress("me@x.co", "2048", body, after(60_000));
    expect(res.summary).toMatchObject({ score: g.score, moves: g.moves });
    expect(q.saveProgress).toHaveBeenCalledWith(SESSION_ID, 7, "2048", expect.objectContaining({ events: body.events, elapsedMs: body.elapsedMs }));

    q.findSession.mockResolvedValue(null);
    await expect(svcOf(q).saveProgress("me@x.co", "2048", body, after(60_000))).rejects.toMatchObject({ status: 404 });
    q.findSession.mockResolvedValue({ id: SESSION_ID, userId: 7, seed: 31, settings, startedAt, status: "finished" });
    await expect(svcOf(q).saveProgress("me@x.co", "2048", body, after(60_000))).rejects.toMatchObject({ status: 409 });
  });

  it("non-resumable games have no session endpoints", async () => {
    await expect(svcOf(makeQ()).getActiveSession("me@x.co", "snake")).rejects.toMatchObject({ status: 404 });
    await expect(svcOf(makeQ()).abandonActiveSession("me@x.co", "cube-lines")).rejects.toMatchObject({ status: 404 });
  });

  it("still accepts the finished result of an abandoned session, but never twice", async () => {
    const q = makeQ();
    const g = play2048();
    q.findSession.mockResolvedValue({ id: SESSION_ID, userId: 7, seed: 31, settings, startedAt, status: "abandoned" });
    const res = await svcOf(q).submitResult("me@x.co", "2048", payloadOf(g), after(g.stats().gameTimeMs + 1000));
    expect(res.result.score).toBe(g.score);
    q.findSession.mockResolvedValue({ id: SESSION_ID, userId: 7, seed: 31, settings, startedAt, status: "finished" });
    await expect(svcOf(q).submitResult("me@x.co", "2048", payloadOf(g), after(600_000))).rejects.toMatchObject({ status: 409 });
  });

  it("2048 sessions stay submittable for 30 days", async () => {
    const q = makeQ();
    const g = play2048();
    q.findSession.mockResolvedValue({ id: SESSION_ID, userId: 7, seed: 31, settings, startedAt, status: "started" });
    await expect(svcOf(q).submitResult("me@x.co", "2048", payloadOf(g), after(5 * 24 * 3600_000))).resolves.toBeTruthy();
    await expect(svcOf(q).submitResult("me@x.co", "2048", payloadOf(g), after(31 * 24 * 3600_000))).rejects.toMatchObject({ status: 400 });
  });
});
