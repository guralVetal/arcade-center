import { describe, it, expect, vi } from "vitest";
import {
  SimonGame,
  SimonSaysSessionInput,
  simonEventCodec,
  type SimonMode,
} from "@pkg/shared";
import { simonSaysDefinition, verifySimonSaysResult } from "./simon-says.js";
import { gamesService } from "./service.js";
import type { GamesQueries } from "./queries.js";
import { computeResultXp, sumXp } from "../profile/rewards.js";
import { XP_CONFIG } from "../profile/xp-config.js";

const SESSION_ID = "99999999-9999-4999-8999-999999999999";
const SEED = 4242;
const startedAt = new Date("2026-11-15T10:00:00Z");
const settings = { difficulty: 1, mode: "classic" as SimonMode };
const session = (seed = SEED, s: Record<string, unknown> = settings) => ({ id: SESSION_ID, seed, settings: s, startedAt });
const after = (ms: number) => new Date(startedAt.getTime() + ms);

const toTurn = (g: SimonGame) => {
  while (!g.over && g.phase !== "repeat") g.advance(g.phaseEndsAt);
  return g;
};
const answer = (g: SimonGame) => {
  const seq = g.sequence.values.slice(0, g.round);
  return g.modeConfig.reverse ? [...seq].reverse() : [...seq];
};

/** Plays `rounds` rounds correctly (one press per `gapMs`), then presses a wrong button. */
export const playSimon = (rounds: number, opts: { s?: typeof settings; gapMs?: number; seed?: number; end?: "mistake" | "quit" | "wait" } = {}) => {
  const g = new SimonGame({ seed: opts.seed ?? SEED, ...(opts.s ?? settings) });
  const gap = opts.gapMs ?? 400;
  for (let i = 0; i < rounds; i++) {
    toTurn(g);
    for (const b of answer(g)) g.input("press", b, g.t + gap);
  }
  toTurn(g);
  if (opts.end === "quit") g.input("quit", 0, g.t + gap);
  else if (opts.end === "wait") g.advance(g.t + 10 * 60_000);
  else while (!g.over) { toTurn(g); g.input("press", (answer(g)[0]! + 1) % g.buttons, g.t + gap); }
  expect(g.over).toBe(true);
  return g;
};

const payloadOf = (g: SimonGame) => {
  const s = g.stats();
  return {
    sessionId: SESSION_ID,
    events: simonEventCodec.encode(g.events),
    claimed: {
      score: s.score, level: s.level, durationMs: s.durationMs, victory: s.victory, roundsCompleted: s.roundsCompleted,
      maxSequence: s.maxSequence, mistakes: s.mistakes, maxCombo: s.maxCombo, correctPresses: s.correctPresses,
      avgReactionMs: s.avgReactionMs, fastestReactionMs: s.fastestReactionMs,
    },
  };
};
const LATER = after(3_600_000);

describe("verifySimonSaysResult", () => {
  it("accepts an honest Classic game and stores the replayed details", () => {
    const g = playSimon(6);
    const s = g.stats();
    const res = verifySimonSaysResult(session(), payloadOf(g), after(s.durationMs + 1000));
    expect(res).toMatchObject({ score: s.score, level: 7, difficulty: 1, linesCleared: 0, durationSeconds: Math.round(s.durationMs / 1000) });
    expect(res.details).toMatchObject({
      mode: "classic", difficulty: 1, buttons: 4, endReason: "mistake", victory: false, roundReached: 7,
      roundsCompleted: 6, maxSequence: 6, mistakes: 1, timeouts: 0, maxCombo: 6, correctPresses: 21,
      avgReactionMs: 400, fastestReactionMs: 400, durationMs: s.durationMs, inputs: 22,
    });
  });

  it("takes score, rounds and reaction times from the replay, never from the client", () => {
    const g = playSimon(10, { s: { difficulty: 5, mode: "classic" }, gapMs: 300 });
    const res = verifySimonSaysResult(session(SEED, { difficulty: 5, mode: "classic" }), payloadOf(g), LATER);
    expect(res.details).toMatchObject({ buttons: 6, victory: true, roundsCompleted: 10, maxCombo: 10, avgReactionMs: 300 });
    expect(res.score).toBe(g.score);
    expect(res.difficulty).toBe(5);
  });

  it.each(["timeAttack", "survival", "reverse"] as const)("accepts an honest %s game", (mode) => {
    const s = { difficulty: 3, mode };
    const g = playSimon(5, { s });
    const res = verifySimonSaysResult(session(SEED, s), payloadOf(g), LATER);
    expect(res.details).toMatchObject({ mode, roundsCompleted: g.roundsCompleted });
    expect(res.score).toBe(g.score);
  });

  it("accepts games that ended by quitting or by a timer after the last press", () => {
    const quit = playSimon(3, { end: "quit" });
    expect(verifySimonSaysResult(session(), payloadOf(quit), LATER).details).toMatchObject({ endReason: "quit", mistakes: 0, roundsCompleted: 3 });
    const medium = { difficulty: 3, mode: "classic" as const };
    const timedOut = playSimon(3, { s: medium, end: "wait" });
    expect(verifySimonSaysResult(session(SEED, medium), payloadOf(timedOut), LATER).details).toMatchObject({ endReason: "timeout", timeouts: 1 });
    const ta = { difficulty: 1, mode: "timeAttack" as const };
    const timeUp = playSimon(2, { s: ta, end: "wait" });
    expect(verifySimonSaysResult(session(SEED, ta), payloadOf(timeUp), LATER).details).toMatchObject({ endReason: "timeUp", mode: "timeAttack" });
  });

  it.each(["score", "level", "durationMs", "roundsCompleted", "maxSequence", "mistakes", "maxCombo", "correctPresses", "avgReactionMs", "fastestReactionMs"])(
    "rejects a tampered %s", (field) => {
      const p = payloadOf(playSimon(5));
      const claimed = { ...p.claimed, [field]: (p.claimed as Record<string, number | boolean>)[field] as number + 1 };
      expect(() => verifySimonSaysResult(session(), { ...p, claimed }, LATER)).toThrow(/does not match|not finished|longer than/);
    },
  );

  it("rejects a claimed victory that the replay doesn't reach", () => {
    const p = payloadOf(playSimon(4));
    expect(() => verifySimonSaysResult(session(), { ...p, claimed: { ...p.claimed, victory: true } }, LATER)).toThrow(/does not match/);
  });

  it("rejects an unfinished game", () => {
    const g = new SimonGame({ seed: SEED, ...settings });
    toTurn(g);
    g.input("press", answer(g)[0]!, g.t + 400);
    expect(() => verifySimonSaysResult(session(), payloadOf(g), LATER)).toThrow(/not finished/);
  });

  it("rejects logs that break the rules: presses during the demonstration, after the end, bounced taps", () => {
    const honest = playSimon(3);
    const claimed = payloadOf(honest).claimed;
    const send = (events: Parameters<typeof simonEventCodec.encode>[0]) =>
      verifySimonSaysResult(session(), { sessionId: SESSION_ID, events: simonEventCodec.encode(events), claimed }, LATER);
    // The demonstration of round 1 is still running at 1 s.
    expect(() => send([{ t: 1000, action: "press", button: 0 }])).toThrow(/breaks the game rules/);
    expect(() => send([...honest.events, { t: honest.t + 100, action: "press", button: 0 }])).toThrow(/breaks the game rules|longer than/);
    const g = toTurn(new SimonGame({ seed: SEED, ...settings }));
    const b = answer(g)[0]!;
    expect(() => send([{ t: g.t + 300, action: "press", button: b }, { t: g.t + 310, action: "press", button: b }])).toThrow(/breaks the game rules/);
    expect(() => verifySimonSaysResult(session(), { sessionId: SESSION_ID, events: "z9:1", claimed }, LATER)).toThrow();
  });

  it("rejects a game longer than the session's wall time, a different seed, difficulty or mode", () => {
    const g = playSimon(8); // tens of seconds of game time
    expect(() => verifySimonSaysResult(session(), payloadOf(g), after(2000))).toThrow(/session|longer than/);
    expect(() => verifySimonSaysResult(session(SEED + 1), payloadOf(g), LATER)).toThrow();
    expect(() => verifySimonSaysResult(session(SEED, { difficulty: 2, mode: "classic" }), payloadOf(g), LATER)).toThrow();
    expect(() => verifySimonSaysResult(session(SEED, { difficulty: 1, mode: "reverse" }), payloadOf(g), LATER)).toThrow();
  });

  it("rejects an inhuman input rate", () => {
    // Honest games spend most of their time watching, so only a doctored log can be this dense.
    const dense = Array.from({ length: 400 }, (_, i) => ({ t: 6000 + i * 40, action: "resume" as const, button: 0 }));
    expect(() => verifySimonSaysResult(
      session(), { sessionId: SESSION_ID, events: simonEventCodec.encode(dense), claimed: payloadOf(playSimon(3)).claimed }, LATER,
    )).toThrow(/Implausible input rate/);
  });
});

describe("simon-says sessions", () => {
  it("accepts the five difficulties and the playable modes only", () => {
    expect(simonSaysDefinition.parseSessionSettings({ difficulty: 3 })).toEqual({ difficulty: 3, mode: "classic" });
    for (const mode of ["classic", "timeAttack", "survival", "reverse"]) {
      expect(SimonSaysSessionInput.parse({ difficulty: 5, mode })).toEqual({ difficulty: 5, mode });
    }
    expect(() => SimonSaysSessionInput.parse({ difficulty: 1, mode: "challenge" })).toThrow();
    expect(() => SimonSaysSessionInput.parse({ difficulty: 1, mode: "practice" })).toThrow();
    expect(() => SimonSaysSessionInput.parse({ difficulty: 0 })).toThrow();
    expect(() => SimonSaysSessionInput.parse({ difficulty: 6 })).toThrow();
  });

  it("exposes statistics, leaderboard columns and a per-difficulty score record", () => {
    expect(Object.keys(simonSaysDefinition.extraStats)).toEqual(expect.arrayContaining([
      "roundsCompleted", "maxRounds", "averageRounds", "maxSequence", "maxCombo", "correctPresses", "mistakes",
      "avgReactionMs", "fastestReactionMs", "victories", "bestClassicScore", "bestTimeAttackScore",
    ]));
    expect(Object.keys(simonSaysDefinition.leaderboardExtras)).toEqual(["maxSequence", "maxRounds", "maxCombo", "fastestReactionMs"]);
    expect(simonSaysDefinition.progression.record).toEqual({ metric: "score", perDifficulty: true });
    expect(simonSaysDefinition.progression.won).toBeDefined();
  });
});

describe("simon-says XP (server-side)", () => {
  it("grants XP from the verified result: completion, performance, difficulty, win and record", () => {
    const xp = (over: Partial<Parameters<typeof computeResultXp>[0]>) => sumXp(computeResultXp({
      gameCode: "simon-says", score: 0, difficulty: 1, durationSeconds: 60, outcome: "loss", newRecord: false, ...over,
    }));
    expect(xp({})).toBe(XP_CONFIG.gameCompleted);
    expect(xp({ score: 1500 })).toBe(XP_CONFIG.gameCompleted + 10);
    expect(xp({ score: 1_000_000 })).toBe(XP_CONFIG.gameCompleted + XP_CONFIG.performance.cap);
    expect(xp({ score: 1500, outcome: "win" })).toBe(XP_CONFIG.gameCompleted + XP_CONFIG.win + 10);
    expect(xp({ score: 1500, difficulty: 5 })).toBeGreaterThan(xp({ score: 1500, difficulty: 1 }));
    expect(xp({ score: 1500, newRecord: true })).toBe(xp({ score: 1500 }) + XP_CONFIG.newRecord);
    // Starting and failing instantly farms nothing.
    expect(xp({ durationSeconds: 3 })).toBe(0);
  });
});

describe("simon-says achievements via the service", () => {
  const queries = (status = "started", s: Record<string, unknown> = settings) => {
    const unlockedAt = new Date("2026-11-15T10:10:00Z");
    return {
      findUserIdByEmail: vi.fn().mockResolvedValue(7),
      findSession: vi.fn().mockResolvedValue({ id: SESSION_ID, userId: 7, gameCode: "simon-says", seed: SEED, settings: s, status, startedAt }),
      bestScore: vi.fn().mockResolvedValue(0),
      finishSessionWithResult: vi.fn().mockImplementation(async (_id: string, row: Record<string, unknown>, _e: unknown, evaluate: (t: Record<string, number>) => string[]) => ({
        result: { id: 1, ...row, createdAt: unlockedAt },
        unlocked: evaluate({ roundsCompleted: 10, maxRounds: 10 }).map((achievementCode) => ({ achievementCode, unlockedAt })),
      })),
    };
  };

  it("unlocks medals from the verified result; the user comes from the token, not the body", async () => {
    const s = { difficulty: 5, mode: "classic" as const };
    const g = playSimon(10, { s, gapMs: 300 });
    expect(g.score).toBeLessThan(25_000);
    const q = queries("started", s);
    const svc = gamesService({} as never, q as unknown as GamesQueries);
    const res = await svc.submitResult("me@x.co", "simon-says", { ...payloadOf(g), userId: 999 }, LATER);
    expect(q.finishSessionWithResult.mock.calls[0]![1]).toMatchObject({ userId: 7, gameCode: "simon-says", score: g.score });
    expect(res.newAchievements.map((a) => a.code).sort()).toEqual([
      "first_sequence", "memory_master", "memory_starter", "perfect_memory", "six_colors", "speed_demon",
    ]);
    expect(res.isPersonalBest).toBe(true);
  });

  it("refuses a second submit for the same session and a result for somebody else's session", async () => {
    const p = payloadOf(playSimon(2));
    const finished = gamesService({} as never, queries("finished") as unknown as GamesQueries);
    await expect(finished.submitResult("me@x.co", "simon-says", p, LATER)).rejects.toThrow(/already submitted/);
    const q = { ...queries(), findSession: vi.fn().mockResolvedValue(null) };
    const foreign = gamesService({} as never, q as unknown as GamesQueries);
    await expect(foreign.submitResult("me@x.co", "simon-says", p, LATER)).rejects.toThrow(/not found/);
  });

  it("refuses a result once the concurrent submit won the race, and an expired session", async () => {
    const p = payloadOf(playSimon(2));
    const q = { ...queries(), finishSessionWithResult: vi.fn().mockResolvedValue(null) };
    await expect(gamesService({} as never, q as unknown as GamesQueries).submitResult("me@x.co", "simon-says", p, LATER)).rejects.toThrow(/already submitted/);
    await expect(gamesService({} as never, queries() as unknown as GamesQueries).submitResult("me@x.co", "simon-says", p, after(25 * 3_600_000))).rejects.toThrow(/expired/);
  });
});
