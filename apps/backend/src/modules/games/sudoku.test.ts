import { describe, it, expect, vi } from "vitest";
import {
  SudokuGame,
  SUDOKU_ACHIEVEMENTS,
  countSudokuSolutions,
  parseSudoku,
  sudokuDailySeed,
  sudokuEventCodec,
  type SudokuSettings,
} from "@pkg/shared";
import { prepareSudokuSession, restoreSudokuProgress, verifySudokuResult } from "./sudoku.js";
import { gamesService, satisfiedAchievements } from "./service.js";
import type { GamesQueries } from "./queries.js";

const SESSION_ID = "66666666-6666-4666-8666-666666666666";
const PUZZLE = "530070000600195000098000060800060003400803001700020006060000280000419005000080079";
const SOLUTION = "534678912672195348198342567859761423426853791713924856961537284287419635345286179";
const startedAt = new Date("2026-11-16T10:00:00Z"); // a Monday (daily = Easy)
const after = (ms: number) => new Date(startedAt.getTime() + ms);
const stored = (over: Record<string, unknown> = {}) => ({
  difficulty: 2, mode: "classic", checkMode: "instant", autoRemoveNotes: true, puzzle: PUZZLE, givens: 30, tier: 2, ...over,
});
const session = (s: Record<string, unknown> = stored()) => ({ id: SESSION_ID, seed: 1, settings: s, startedAt });
const empties = [...PUZZLE].map((ch, i) => (ch === "0" ? i : -1)).filter((i) => i >= 0);

/** Plays the stored puzzle: optional wrong digits / hints first, then solves every cell. */
const play = (s = stored(), opts: { wrong?: number; hints?: number; stopAfter?: number } = {}) => {
  const g = new SudokuGame(s as unknown as SudokuSettings);
  let t = 2000;
  empties.slice(0, opts.wrong ?? 0).forEach((c) => g.input("value", (t += 900), c, (Number(SOLUTION[c]) % 9) + 1));
  empties.slice(10, 10 + (opts.hints ?? 0)).forEach((c) => g.input("hint", (t += 900), c));
  for (const c of empties) {
    if (g.over || (opts.stopAfter !== undefined && g.events.length >= opts.stopAfter)) break;
    if (g.values[c] !== Number(SOLUTION[c])) g.input("value", (t += 900), c, Number(SOLUTION[c]));
  }
  return g;
};

const payloadOf = (g: SudokuGame) => {
  const s = g.stats();
  return {
    sessionId: SESSION_ID,
    events: sudokuEventCodec.encode(g.events),
    claimed: { score: s.score, level: s.level, durationMs: s.durationMs, won: s.won, mistakes: s.mistakes, hintsUsed: s.hintsUsed, moves: s.moves },
  };
};

describe("verifySudokuResult", () => {
  it("accepts an honest solve and stores the replayed details", () => {
    const g = play(stored(), { wrong: 2, hints: 1 });
    expect(g.won).toBe(true);
    const res = verifySudokuResult(session(), payloadOf(g), after(g.stats().durationMs + 1000));
    expect(res).toMatchObject({ score: g.stats().score, difficulty: 2, level: 2 });
    expect(res.score).toBeGreaterThan(0);
    expect(res.details).toMatchObject({ mode: "classic", won: true, mistakes: 2, hintsUsed: 1, moves: g.moves, tier: 2 });
  });

  it.each(["score", "mistakes", "hintsUsed", "moves", "durationMs"] as const)("rejects a tampered %s", (field) => {
    const g = play();
    const p = payloadOf(g);
    const claimed = { ...p.claimed, [field]: Number(p.claimed[field]) + (field === "mistakes" || field === "hintsUsed" ? 1 : -1) };
    expect(() => verifySudokuResult(session(), { ...p, claimed }, after(3_600_000))).toThrow(/does not match/);
  });

  it("rejects a claimed win the replay doesn't produce, and unfinished games", () => {
    const g = play(stored(), { stopAfter: 10 });
    expect(g.over).toBe(false);
    const p = payloadOf(g);
    expect(() => verifySudokuResult(session(), p, after(3_600_000))).toThrow(/not finished/);
    expect(() => verifySudokuResult(session(), { ...p, claimed: { ...p.claimed, won: true } }, after(3_600_000))).toThrow();
  });

  it("rejects logs that break the rules (writing over givens) or outrun the session", () => {
    const forged = { sessionId: SESSION_ID, events: "v9:1", claimed: { score: 0, level: 2, durationMs: 1, won: false, mistakes: 0, hintsUsed: 0, moves: 0 } };
    expect(() => verifySudokuResult(session(), forged, after(60_000))).toThrow(/rules/);
    const g = play();
    expect(() => verifySudokuResult(session(), payloadOf(g), after(5_000))).toThrow(/longer than the session|exceeds/);
  });

  it("uses the server's puzzle — a different board can't be smuggled in", () => {
    const g = play();
    // Same log against another stored puzzle (all givens shifted) breaks the replay.
    const other = stored({ puzzle: SOLUTION.slice(0, 40) + "0".repeat(41) });
    expect(() => verifySudokuResult(session(other), payloadOf(g), after(3_600_000))).toThrow();
  });

  it("a loss by the mistake limit is stored with zero score", () => {
    const g = play(stored({ difficulty: 5 }), { wrong: 2 });
    expect(g.lost).toBe(true);
    const res = verifySudokuResult(session(stored({ difficulty: 5 })), payloadOf(g), after(3_600_000));
    expect(res.score).toBe(0);
    expect(res.details).toMatchObject({ won: false, mistakeLimitReached: true });
  });
});

describe("restoreSudokuProgress", () => {
  it("summarises a valid unfinished game and refuses finished ones", () => {
    const g = play(stored(), { stopAfter: 5 });
    const summary = restoreSudokuProgress(session(), sudokuEventCodec.encode(g.events), g.t + 100, after(60_000));
    expect(summary).toMatchObject({ difficulty: 2, mode: "classic", mistakes: 0, moves: 5 });
    const done = play();
    expect(() => restoreSudokuProgress(session(), sudokuEventCodec.encode(done.events), done.t, after(3_600_000))).toThrow(/finished/);
  });
});

describe("prepareSudokuSession", () => {
  const q = (previous: { status: string }[] = []) => ({
    findSessionsBySetting: vi.fn().mockResolvedValue(previous),
  }) as unknown as GamesQueries;

  it("classic: the server generates a unique puzzle of the chosen level and never stores the solution", async () => {
    const res = await prepareSudokuSession({ userId: 7, seed: 12345, settings: { difficulty: 1, mode: "classic" }, now: startedAt, q: q() });
    const s = res.settings as Record<string, unknown>;
    expect(s).toMatchObject({ difficulty: 1, mode: "classic", checkMode: "instant", autoRemoveNotes: true });
    expect(String(s.puzzle)).toMatch(/^[0-9]{81}$/);
    expect(countSudokuSolutions(parseSudoku(String(s.puzzle)))).toBe(1);
    expect(Object.keys(s)).not.toContain("solution");
    expect(s.dailyDate).toBeUndefined();
  });

  it("ignores a puzzle sent by the client", async () => {
    const res = await prepareSudokuSession({ userId: 7, seed: 1, settings: { difficulty: 1, puzzle: PUZZLE }, now: startedAt, q: q() });
    expect((res.settings as Record<string, unknown>).puzzle).not.toBe(PUZZLE);
  });

  it("daily: today's UTC puzzle, seed and difficulty — the same for everybody", async () => {
    const a = await prepareSudokuSession({ userId: 7, seed: 1, settings: { mode: "daily", difficulty: 5 }, now: startedAt, q: q() });
    const b = await prepareSudokuSession({ userId: 8, seed: 999, settings: { mode: "daily", difficulty: 1 }, now: after(3_600_000), q: q() });
    expect(a.settings).toMatchObject({ mode: "daily", dailyDate: "2026-11-16", difficulty: 2 });
    expect((b.settings as Record<string, unknown>).puzzle).toBe((a.settings as Record<string, unknown>).puzzle);
    expect(a.seed).toBe(sudokuDailySeed("2026-11-16"));
  }, 30_000);

  it.each([["started", /in progress/], ["finished", /completed/], ["abandoned", /used/]])("daily: one attempt per day (%s)", async (status, msg) => {
    await expect(prepareSudokuSession({ userId: 7, seed: 1, settings: { mode: "daily" }, now: startedAt, q: q([{ status }]) }))
      .rejects.toMatchObject({ status: 409, message: expect.stringMatching(msg) });
  });
});

describe("sudoku sessions in the service", () => {
  const makeQ = () => ({
    findUserIdByEmail: vi.fn().mockResolvedValue(7),
    insertSession: vi.fn().mockImplementation(async (row: Record<string, unknown>) => ({ id: SESSION_ID, ...row, startedAt })),
    abandonActiveSessions: vi.fn().mockResolvedValue(0),
    findActiveSession: vi.fn().mockResolvedValue(null),
    findSessionsBySetting: vi.fn().mockResolvedValue([]),
  });
  const svcOf = (q: ReturnType<typeof makeQ>) => gamesService({} as never, q as unknown as GamesQueries);

  it("a new Classic game only replaces the unfinished Classic one (Daily is a separate slot)", async () => {
    const q = makeQ();
    const res = await svcOf(q).startSession("me@x.co", "sudoku", { difficulty: 1 }, startedAt);
    expect(q.abandonActiveSessions).toHaveBeenCalledWith(7, "sudoku", { key: "mode", value: "classic" });
    expect(res.settings.puzzle).toMatch(/^[0-9]{81}$/);
    await svcOf(q).getActiveSession("me@x.co", "sudoku", startedAt, "daily");
    expect(q.findActiveSession).toHaveBeenCalledWith(7, "sudoku", expect.any(Date), { key: "mode", value: "daily" });
  });

  it("a lost race on the daily unique index is a conflict", async () => {
    const q = makeQ();
    q.insertSession.mockRejectedValue(Object.assign(new Error("dup"), { code: "23505" }));
    await expect(svcOf(q).startSession("me@x.co", "sudoku", { mode: "daily" }, startedAt)).rejects.toMatchObject({ status: 409 });
  }, 30_000);
});

describe("sudoku achievements", () => {
  const verified = (details: Record<string, unknown>) => ({ score: 100, level: 3, linesCleared: 0, difficulty: 3, durationSeconds: 60, details });
  const codes = (details: Record<string, unknown>, totals: Record<string, number> = {}) =>
    satisfiedAchievements(SUDOKU_ACHIEVEMENTS, verified(details), totals);

  it("unlocks by level, accuracy, hints and speed only for solved puzzles", () => {
    const won = codes({ won: true, difficulty: 3, mistakes: 0, hintsUsed: 0, durationMs: 8 * 60_000 });
    expect(won).toEqual(expect.arrayContaining(["first_puzzle", "sudoku_master", "perfect_solution", "no_hints", "speed_solver"]));
    expect(won).not.toContain("sudoku_grandmaster");
    expect(codes({ won: false, difficulty: 5, mistakes: 0, hintsUsed: 0, durationMs: 1000 })).toEqual([]);
    expect(codes({ won: true, difficulty: 3, mistakes: 1, hintsUsed: 2, durationMs: 20 * 60_000 })).not.toEqual(
      expect.arrayContaining(["perfect_solution"]),
    );
  });

  it("cumulative ones come from the server totals", () => {
    const totals = { wins: 100, dailyWins: 30, currentStreak: 10 };
    expect(codes({ won: true, difficulty: 1, mistakes: 1, hintsUsed: 1, durationMs: 3_600_000 }, totals))
      .toEqual(expect.arrayContaining(["daily_player", "daily_champion", "unstoppable", "sudoku_legend"]));
  });
});
