import { describe, it, expect } from "vitest";
import { createRng } from "../cube-lines/engine.js";
import {
  SNAKE_BONUS_LIFETIME_MS,
  SNAKE_COLS,
  SNAKE_DIRECTIONS,
  SNAKE_ROWS,
  SnakeGame,
  replaySnake,
  snakeComboBonus,
  snakeEventCodec,
  snakeIntervalMs,
  snakeLevelFor,
  type SnakeDirection,
  type SnakeSettings,
} from "./engine.js";
import { SNAKE_ACHIEVEMENTS } from "./achievements.js";

const settings = (o: Partial<SnakeSettings> = {}): SnakeSettings => ({
  seed: 42, startLevel: 1, autoLevel: true, mode: "classic", ...o,
});
const FAR = { x: SNAKE_COLS - 1, y: 0 };

/** Game with food parked far away so random placement doesn't interfere. */
const newGame = (o: Partial<SnakeSettings> = {}) => {
  const g = new SnakeGame(settings(o));
  g.food = { ...FAR };
  return g;
};
/** Advances exactly `n` steps. */
const steps = (g: SnakeGame, n: number) => g.advance(g.t + n * g.intervalMs);

describe("start", () => {
  it("starts with a 3-segment snake moving right, food on a free cell", () => {
    const g = new SnakeGame(settings());
    expect(g.snake).toEqual([{ x: 10, y: 10 }, { x: 9, y: 10 }, { x: 8, y: 10 }]);
    expect(g.direction).toBe("right");
    expect(g.food).not.toBeNull();
    expect(g.snake.some((s) => s.x === g.food!.x && s.y === g.food!.y)).toBe(false);
    expect(g.food!.x).toBeGreaterThanOrEqual(0);
    expect(g.food!.x).toBeLessThan(SNAKE_COLS);
    expect(g.food!.y).toBeLessThan(SNAKE_ROWS);
  });

  it("rejects unavailable modes", () => {
    expect(() => new SnakeGame(settings({ mode: "obstacles" }))).toThrow();
  });
});

describe("movement & turning", () => {
  it("moves one cell per interval and the body follows", () => {
    const g = newGame();
    g.advance(179);
    expect(g.head).toEqual({ x: 10, y: 10 });
    g.advance(180);
    expect(g.snake).toEqual([{ x: 11, y: 10 }, { x: 10, y: 10 }, { x: 9, y: 10 }]);
  });

  it("forbids a 180° reversal", () => {
    const g = newGame();
    expect(g.input("left", 0)).toBe(false);
    steps(g, 1);
    expect(g.direction).toBe("right");
    expect(g.head).toEqual({ x: 11, y: 10 });
  });

  it("applies at most one turn per step and blocks reversal through the queue", () => {
    const g = newGame();
    expect(g.input("up", 0)).toBe(true);
    expect(g.input("down", 0)).toBe(false); // reverse of the queued "up"
    expect(g.input("left", 0)).toBe(true); // up, then left — a quick U-turn over two steps
    expect(g.input("down", 0)).toBe(false); // queue full
    steps(g, 1);
    expect(g.head).toEqual({ x: 10, y: 9 });
    steps(g, 1);
    expect(g.head).toEqual({ x: 9, y: 9 });
    expect(g.over).toBe(false);
  });

  it("ignores repeated presses of the current direction", () => {
    const g = newGame();
    expect(g.input("right", 0)).toBe(false);
    expect(g.events).toHaveLength(0);
  });
});

describe("food & growth", () => {
  it("grows by one and scores 10 for regular food", () => {
    const g = newGame();
    g.food = { x: 11, y: 10 };
    steps(g, 1);
    expect(g.snake).toHaveLength(4);
    expect(g.score).toBe(10);
    expect(g.foodEaten).toBe(1);
    expect(g.maxLength).toBe(4);
    expect(g.lastEat).toMatchObject({ kind: "food", points: 10 });
  });

  it("places new food on a free cell after eating", () => {
    const g = newGame();
    g.food = { x: 11, y: 10 };
    steps(g, 1);
    expect(g.food).not.toBeNull();
    expect(g.snake.some((s) => s.x === g.food!.x && s.y === g.food!.y)).toBe(false);
    expect(g.bonus === null || !(g.bonus.x === g.food!.x && g.bonus.y === g.food!.y)).toBe(true);
  });

  it("bonus fruit scores 30, does not grow the snake and counts separately", () => {
    const g = newGame();
    g.bonus = { x: 11, y: 10, expiresAt: 10_000 };
    steps(g, 1);
    expect(g.score).toBe(30);
    expect(g.bonusEaten).toBe(1);
    expect(g.foodEaten).toBe(0);
    expect(g.snake).toHaveLength(3);
    expect(g.bonus).toBeNull();
  });

  it("bonus fruit expires after its lifetime", () => {
    const g = newGame();
    // (Short expiry so the snake doesn't reach the wall first.)
    g.bonus = { x: 0, y: 0, expiresAt: 1000 };
    g.advance(999);
    expect(g.bonus).not.toBeNull();
    g.advance(1000 + 180);
    expect(g.bonus).toBeNull();
    expect(g.over).toBe(false);
  });

  it("spawns bonus fruit sometimes (seeded) with a limited lifetime", () => {
    let spawned = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const g = newGame({ seed });
      g.food = { x: 11, y: 10 };
      steps(g, 1);
      if (g.bonus) {
        spawned++;
        expect(g.bonus.expiresAt).toBe(g.t + SNAKE_BONUS_LIFETIME_MS);
      }
    }
    expect(spawned).toBeGreaterThan(3);
    expect(spawned).toBeLessThan(25);
  });

  it("never double-counts one fruit", () => {
    const g = newGame();
    g.food = { x: 11, y: 10 };
    steps(g, 1);
    const score = g.score;
    g.food = { ...FAR };
    g.bonus = null;
    steps(g, 1);
    expect(g.score).toBe(score);
    expect(g.foodEaten).toBe(1);
  });
});

describe("streaks & milestones", () => {
  it("adds streak bonus for fruit eaten in quick succession", () => {
    expect([1, 2, 3, 6, 10].map(snakeComboBonus)).toEqual([0, 5, 10, 25, 25]);
    const g = newGame();
    g.food = { x: 11, y: 10 };
    steps(g, 1);
    g.food = { x: 12, y: 10 };
    g.bonus = null;
    steps(g, 1);
    expect(g.combo).toBe(2);
    expect(g.comboPoints).toBe(5);
    expect(g.score).toBe(10 + 10 + 5);
  });

  it("awards a one-off bonus when reaching length 10", () => {
    const g = newGame();
    g.snake = Array.from({ length: 9 }, (_, i) => ({ x: 15 - i, y: 5 }));
    g.food = { x: 16, y: 5 };
    steps(g, 1);
    expect(g.snake).toHaveLength(10);
    expect(g.milestonePoints).toBe(50);
    expect(g.score).toBe(10 + 50);
    expect(g.lastMilestone).toMatchObject({ length: 10 });
  });
});

describe("levels", () => {
  it("uses the documented intervals", () => {
    expect([1, 2, 3, 4, 5].map(snakeIntervalMs)).toEqual([180, 150, 120, 90, 65]);
  });

  it("levels up every 5 regular fruits in auto mode, capped at 5", () => {
    expect(snakeLevelFor(1, 4, true)).toBe(1);
    expect(snakeLevelFor(1, 5, true)).toBe(2);
    expect(snakeLevelFor(3, 100, true)).toBe(5);
    expect(snakeLevelFor(2, 100, false)).toBe(2);
  });

  it("speeds up after the fifth fruit and records the level-up", () => {
    const g = newGame({ startLevel: 1 });
    g.foodEaten = 4;
    g.food = { x: 11, y: 10 };
    steps(g, 1);
    expect(g.level).toBe(2);
    expect(g.intervalMs).toBe(150);
    expect(g.lastLevelUp).toMatchObject({ level: 2 });
  });

  it("keeps the chosen level in manual mode", () => {
    const g = newGame({ startLevel: 4, autoLevel: false });
    g.foodEaten = 9;
    g.food = { x: 11, y: 10 };
    steps(g, 1);
    expect(g.level).toBe(4);
    expect(g.intervalMs).toBe(90);
  });
});

describe("game over", () => {
  it("ends on hitting a wall (no wrap-around)", () => {
    const g = newGame();
    steps(g, SNAKE_COLS);
    expect(g.over).toBe(true);
    expect(g.deathReason).toBe("wall");
    expect(g.head.x).toBe(SNAKE_COLS - 1);
  });

  it("ends on hitting its own body", () => {
    const g = newGame();
    g.snake = [{ x: 10, y: 10 }, { x: 9, y: 10 }, { x: 8, y: 10 }, { x: 8, y: 11 }, { x: 9, y: 11 }, { x: 10, y: 11 }, { x: 11, y: 11 }];
    g.input("down", 0);
    steps(g, 1);
    expect(g.over).toBe(true);
    expect(g.deathReason).toBe("self");
  });

  it("may move into the cell the tail is leaving", () => {
    const g = newGame();
    // A 2×2 loop: head moves into the tail cell, which moves away on the same step.
    g.snake = [{ x: 10, y: 10 }, { x: 10, y: 11 }, { x: 11, y: 11 }, { x: 11, y: 10 }];
    g.direction = "up";
    g.input("right", 0);
    steps(g, 1);
    expect(g.over).toBe(false);
    expect(g.head).toEqual({ x: 11, y: 10 });
  });

  it("stops after game over and ignores input", () => {
    const g = newGame();
    steps(g, SNAKE_COLS + 5);
    const ended = g.endedAt;
    expect(g.input("up", g.t + 1000)).toBe(false);
    g.advance(g.t + 10_000);
    expect(g.endedAt).toBe(ended);
    expect(g.stats().durationMs).toBe(ended);
  });
});

describe("replay & encoding", () => {
  const playRandom = (seed: number) => {
    const g = new SnakeGame(settings({ seed, startLevel: 2 }));
    const rnd = createRng(seed + 7);
    let t = 0;
    for (let i = 0; i < 3000 && !g.over; i++) {
      t += Math.floor(rnd() * 200);
      if (rnd() < 0.4) g.advance(t);
      // Steer toward the food most of the time so the games get long.
      const f = g.food ?? g.head;
      const want: SnakeDirection = rnd() < 0.2
        ? SNAKE_DIRECTIONS[Math.floor(rnd() * 4)]!
        : f.x > g.head.x ? "right" : f.x < g.head.x ? "left" : f.y > g.head.y ? "down" : "up";
      g.input(want, t);
    }
    g.advance(t + 60_000);
    return g;
  };

  it("round-trips the event log", () => {
    const events = [{ t: 0, action: "up" as const }, { t: 200, action: "left" as const }];
    expect(snakeEventCodec.encode(events)).toBe("u0.l5k");
    expect(snakeEventCodec.decode("u0.l5k")).toEqual(events);
    expect(() => snakeEventCodec.decode("x1")).toThrow();
  });

  it("replays recorded games to identical stats", () => {
    for (const seed of [1, 2, 3, 77, 9999]) {
      const g = playRandom(seed);
      expect(g.over).toBe(true);
      const replayed = replaySnake(g.settings, snakeEventCodec.decode(snakeEventCodec.encode(g.events)));
      expect(replayed).toEqual(g.stats());
    }
  });

  it("a different seed gives a different game", () => {
    const g = playRandom(5);
    expect(g.foodEaten).toBeGreaterThan(0);
    expect(replaySnake({ ...g.settings, seed: 6 }, g.events)).not.toEqual(g.stats());
  });
});

describe("achievements", () => {
  const unlocked = (game: Record<string, unknown>, totals: Record<string, number> = {}) =>
    SNAKE_ACHIEVEMENTS.filter((a) => a.isUnlocked({ game: { score: 0, level: 1, ...game }, totals })).map((a) => a.code);

  it("unlocks the documented achievements", () => {
    expect(unlocked({})).toEqual([]);
    expect(unlocked({ foodEaten: 1 })).toEqual(["first_apple"]);
    expect(unlocked({ foodEaten: 45, bonusEaten: 5 })).toEqual(["first_apple", "hungry_snake"]);
    expect(unlocked({ maxLength: 50 })).toEqual(["long_snake", "giant_snake"]);
    expect(unlocked({ level: 5 })).toEqual(["speed_master"]);
    expect(unlocked({}, { bonusEaten: 10 })).toEqual(["golden_hunter"]);
    expect(unlocked({ score: 1000 })).toEqual(["snake_master"]);
  });
});
