import { describe, it, expect } from "vitest";
import { SnakeGame, snakeEventCodec, type SnakeDirection, type SnakeSettings } from "@pkg/shared";
import { verifySnakeResult } from "./snake.js";
import { BadRequestError } from "../../lib/http-errors.js";

const SESSION_ID = "33333333-3333-4333-8333-333333333333";
const startedAt = new Date("2026-11-01T10:00:00Z");
const settings = { startLevel: 1, autoLevel: true, mode: "classic" as const };
const session = (seed = 4242) => ({ id: SESSION_ID, seed, settings, startedAt });
const after = (ms: number) => new Date(startedAt.getTime() + ms);

/** A real game: steer toward the food until it ends by hitting a wall or the body. */
export const playSnake = (seed = 4242, s: Omit<SnakeSettings, "seed"> = settings) => {
  const g = new SnakeGame({ seed, ...s });
  let t = 0;
  const vec: Record<SnakeDirection, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  const opposite: Record<SnakeDirection, SnakeDirection> = { up: "down", down: "up", left: "right", right: "left" };
  for (let i = 0; i < 5000 && !g.over; i++) {
    t += g.intervalMs;
    g.advance(t - 1);
    if (g.over) break;
    const f = g.food ?? g.head;
    // Pick the safe (in-bounds, not into the body, not a reversal) move closest to the food.
    const options = (Object.keys(vec) as SnakeDirection[])
      .filter((d) => d !== opposite[g.direction])
      .map((d) => ({ d, x: g.head.x + vec[d][0], y: g.head.y + vec[d][1] }))
      .filter((o) => o.x >= 0 && o.x < 30 && o.y >= 0 && o.y < 20 && !g.snake.slice(0, -1).some((s) => s.x === o.x && s.y === o.y))
      .sort((a, b) => Math.abs(a.x - f.x) + Math.abs(a.y - f.y) - (Math.abs(b.x - f.x) + Math.abs(b.y - f.y)));
    if (options[0] && options[0].d !== g.direction) g.input(options[0].d, t - 1);
    if (g.foodEaten >= 12) break; // long enough; let it run into a wall
  }
  g.advance(t + 60_000);
  expect(g.over).toBe(true);
  return g;
};

const payloadOf = (g: SnakeGame) => {
  const s = g.stats();
  return {
    sessionId: SESSION_ID,
    events: snakeEventCodec.encode(g.events),
    claimed: {
      score: s.score, level: s.level, durationMs: s.durationMs,
      foodEaten: s.foodEaten, bonusEaten: s.bonusEaten, maxLength: s.maxLength,
    },
  };
};

describe("verifySnakeResult", () => {
  it("accepts an honest game and stores replayed snake stats in details", () => {
    const g = playSnake();
    const res = verifySnakeResult(session(), payloadOf(g), after(g.stats().durationMs + 1000));
    expect(res).toMatchObject({ score: g.score, level: g.level, difficulty: 1, linesCleared: 0 });
    expect(res.details).toMatchObject({
      mode: "classic", foodEaten: g.foodEaten, bonusEaten: g.bonusEaten, maxLength: g.maxLength,
      comboPoints: g.comboPoints, milestonePoints: g.milestonePoints,
    });
    expect(g.foodEaten).toBeGreaterThan(0);
  });

  it.each([
    ["score", 100], ["foodEaten", 3], ["bonusEaten", 1], ["maxLength", 5], ["level", 1],
  ] as const)("rejects a tampered %s", (field, delta) => {
    const g = playSnake();
    const p = payloadOf(g);
    p.claimed = { ...p.claimed, [field]: p.claimed[field] + delta };
    // Level must stay within 1..5 to pass schema validation and reach the replay comparison.
    if (field === "level") p.claimed.level = g.level === 5 ? 4 : g.level + 1;
    expect(() => verifySnakeResult(session(), p, after(30 * 60_000))).toThrow(/does not match/);
  });

  it("rejects a game claimed faster than wall-clock time allows", () => {
    const g = playSnake();
    expect(() => verifySnakeResult(session(), payloadOf(g), after(500))).toThrow(BadRequestError);
  });

  it("rejects a log replayed against another seed", () => {
    const g = playSnake(1);
    expect(() => verifySnakeResult(session(2), payloadOf(g), after(30 * 60_000))).toThrow(BadRequestError);
  });

  it("rejects unavailable modes and cube-lines logs", () => {
    const g = playSnake();
    expect(() => verifySnakeResult({ ...session(), settings: { ...settings, mode: "endless" } }, payloadOf(g), after(30 * 60_000))).toThrow();
    expect(() => verifySnakeResult(session(), { ...payloadOf(g), events: "h1.c2" }, after(30 * 60_000))).toThrow();
  });
});
