import { describe, it, expect } from "vitest";
import {
  TB_BALL,
  TB_BONUS_INFO,
  TB_BONUS_RULES,
  TB_CLASSIC_LEVELS,
  TB_CLASSIC_LEVEL_COUNT,
  TB_GRID,
  TB_HEIGHT,
  TB_RACKET,
  TB_SCORING,
  TB_WIDTH,
  TennisBreakoutGame,
  generateTbLevel,
  parseTbRow,
  replayTennisBreakout,
  tbComboMultiplier,
  tbEventCodec,
  tbTickTime,
  tbTicksAt,
  type TbBall,
  type TbBonus,
  type TbLevelDef,
  type TennisBreakoutSettings,
} from "./engine.js";
import { TENNIS_BREAKOUT_ACHIEVEMENTS } from "./achievements.js";
import { createRng } from "../cube-lines/engine.js";

const settings = (o: Partial<TennisBreakoutSettings> = {}): TennisBreakoutSettings => ({
  seed: 1234, difficulty: 2, mode: "classic", ...o,
});
const RACKET_TOP = TB_RACKET.y - TB_RACKET.height / 2;

/** Runs `n` ticks. */
const ticks = (g: TennisBreakoutGame, n: number) => g.advance(tbTickTime(g.tick + n));
/** Applies an input at the current game time. */
const press = (g: TennisBreakoutGame, action: Parameters<TennisBreakoutGame["input"]>[0], x?: number) => g.input(action, g.t, x);

/** Replaces the level with a custom layout (keeps the game's counters). */
const layout = (g: TennisBreakoutGame, rows: string[]) => {
  const def: TbLevelDef = { name: "test", rows, parSeconds: 60 };
  (g as unknown as { buildBricks(d: TbLevelDef): void }).buildBricks(def);
  g.levelDef = def;
  g.levelBricksDestroyed = 0;
  g.levelBricksTotal += 1; // an unseen extra brick keeps the level going
};
/** A flying ball at (x, y) with velocity (vx, vy); replaces all balls and starts play. */
const ballAt = (g: TennisBreakoutGame, x: number, y: number, vx: number, vy: number): TbBall => {
  const b: TbBall = { id: 999, x, y, px: x, py: y, vx, vy, r: TB_BALL.radius, stuck: false, dead: false };
  g.balls = [b];
  g.phase = "playing";
  return b;
};
const brickCenter = (g: TennisBreakoutGame, row: number, col: number) => {
  const k = g.bricks.find((b) => b.row === row && b.col === col)!;
  return { x: k.x + k.w / 2, y: k.y + k.h / 2, k };
};
/** Removes every remaining brick so the level completes on the next tick. */
const clearLevel = (g: TennisBreakoutGame) => {
  for (const k of g.bricks) k.dead = true;
  g.levelBricksDestroyed = g.levelBricksTotal;
};

/** A bot that follows the lowest falling ball, meeting it at a random spot of the strings. */
export const playTennisBreakout = (s: Partial<TennisBreakoutSettings> = {}, maxMs = 20 * 60_000, sloppy = 0) => {
  const g = new TennisBreakoutGame(settings(s));
  const jitter = createRng(99);
  let offset = 0;
  for (let t = 0; !g.over && t < maxMs; t += 33) {
    if (g.phase === "ready" || g.phase === "levelComplete") g.input("launch", t + 200);
    const ball = g.balls.filter((b) => b.vy > 0).sort((a, b) => b.y - a.y)[0] ?? g.balls[0];
    if (!ball) continue;
    if (ball.vy < 0 || ball.y < 300) offset = Math.round((jitter() - 0.5) * 0.8 * g.racket.w);
    // A "sloppy" bot sometimes looks away.
    const miss = sloppy > 0 && jitter() < sloppy ? 300 : 0;
    g.input("aim", t, Math.max(0, Math.min(TB_WIDTH, Math.round(ball.x - offset + miss))));
  }
  g.advance(maxMs);
  return g;
};

describe("timing & codec", () => {
  it("maps game time to ticks exactly (60 Hz)", () => {
    expect([0, 1, 2, 3, 60].map(tbTickTime)).toEqual([0, 16, 33, 50, 1000]);
    expect(tbTicksAt(0)).toBe(0);
    expect(tbTicksAt(16)).toBe(1);
    expect(tbTicksAt(1000)).toBe(60);
    for (let k = 0; k < 500; k++) expect(tbTicksAt(tbTickTime(k))).toBe(k);
  });

  it("round-trips actions and pointer positions, rejects malformed tokens", () => {
    const events = [
      { t: 0, action: "launch" as const }, { t: 40, action: "aim" as const, x: 412 }, { t: 41, action: "left" as const },
      { t: 900, action: "stop" as const }, { t: 1500, action: "restartLevel" as const }, { t: 1600, action: "aim" as const, x: 0 },
    ];
    const encoded = tbEventCodec.encode(events);
    expect(encoded).toMatch(tbEventCodec.alphabet);
    expect(tbEventCodec.decode(encoded)).toEqual(events);
    expect(tbEventCodec.decode("")).toEqual([]);
    for (const bad of ["q1", "m5", "s5:3", "m1:zzz", "a"]) expect(() => tbEventCodec.decode(bad)).toThrow();
  });
});

describe("levels", () => {
  it("has 10 valid classic levels that grow from 3 to 8 rows", () => {
    expect(TB_CLASSIC_LEVEL_COUNT).toBe(10);
    const rows = TB_CLASSIC_LEVELS.map((l) => l.rows.length);
    expect(rows).toEqual([3, 4, 4, 5, 5, 6, 6, 7, 7, 8]);
    for (const l of TB_CLASSIC_LEVELS) {
      const parsed = l.rows.map(parseTbRow);
      expect(parsed.flatMap((r) => r.cells).some((c) => c && c !== "steel")).toBe(true);
    }
    expect(TB_CLASSIC_LEVELS.some((l) => l.rows.some((r) => r.startsWith(">")))).toBe(true);
    expect(() => parseTbRow("ggg")).toThrow();
    expect(() => parseTbRow("gggggggggggZ")).toThrow();
  });

  it("generates Endless levels deterministically from the seed, getting bigger", () => {
    const a = createRng(5);
    const b = createRng(5);
    const one = [1, 2, 3, 12, 30].map((n) => generateTbLevel(n, a));
    const two = [1, 2, 3, 12, 30].map((n) => generateTbLevel(n, b));
    expect(one).toEqual(two);
    expect(one[0]!.rows.length).toBeLessThan(one[4]!.rows.length);
    expect(one[4]!.rows.length).toBeLessThanOrEqual(TB_GRID.maxRows);
    for (const l of one) for (const r of l.rows) expect(() => parseTbRow(r)).not.toThrow();
  });
});

describe("racket", () => {
  it("moves with the keys and stays inside the field", () => {
    const g = new TennisBreakoutGame(settings());
    const x0 = g.racket.x;
    press(g, "left");
    ticks(g, 5);
    expect(g.racket.x).toBe(x0 - 5 * TB_RACKET.keySpeed);
    ticks(g, 200);
    expect(g.racket.x).toBe(g.racket.w / 2);
    press(g, "right");
    ticks(g, 200);
    expect(g.racket.x).toBe(TB_WIDTH - g.racket.w / 2);
    press(g, "stop");
    const x = g.racket.x;
    ticks(g, 10);
    expect(g.racket.x).toBe(x);
  });

  it("chases the pointer at a limited speed and the resting ball follows it", () => {
    const g = new TennisBreakoutGame(settings());
    press(g, "aim", 600);
    ticks(g, 1);
    expect(g.racket.x).toBe(400 + TB_RACKET.pointerSpeed);
    ticks(g, 30);
    expect(g.racket.x).toBe(600);
    expect(g.balls[0]!.x).toBe(600);
    expect(g.balls[0]!.stuck).toBe(true);
    // Same target again is a no-op and not recorded.
    expect(press(g, "aim", 600)).toBe(false);
  });

  it("keeps only the last pointer move of a tick in the log", () => {
    const g = new TennisBreakoutGame(settings());
    g.input("aim", 100, 300);
    g.input("aim", 101, 310);
    g.input("aim", 102, 320);
    expect(g.events).toEqual([{ t: 100, action: "aim", x: 320 }]);
  });
});

describe("ball physics", () => {
  it("launches from the racket and bounces off the side and top walls", () => {
    const g = new TennisBreakoutGame(settings());
    expect(g.phase).toBe("ready");
    press(g, "launch");
    expect(g.phase).toBe("playing");
    const b = g.balls[0]!;
    expect(b.vy).toBeLessThan(0);
    expect(Math.sqrt(b.vx * b.vx + b.vy * b.vy)).toBeCloseTo(5, 6);

    layout(g, ["............"]);
    g.levelBricksTotal = 1; // keep the level running
    const left = ballAt(g, 12, 300, -5, -2);
    ticks(g, 2);
    expect(left.vx).toBeGreaterThan(0);
    expect(left.x).toBeGreaterThanOrEqual(left.r);
    const top = ballAt(g, 400, 12, 1, -5);
    ticks(g, 2);
    expect(top.vy).toBeGreaterThan(0);
    const right = ballAt(g, TB_WIDTH - 12, 300, 5, 2);
    ticks(g, 2);
    expect(right.vx).toBeLessThan(0);
  });

  it("returns the ball at an angle set by the contact point on the racket", () => {
    const angleAt = (dx: number) => {
      const g = new TennisBreakoutGame(settings());
      layout(g, ["............"]);
      g.levelBricksTotal = 1;
      const b = ballAt(g, 400 + dx, RACKET_TOP - 20, 0, 5);
      ticks(g, 6);
      expect(b.vy).toBeLessThan(0);
      expect(g.racketHits).toBe(1);
      expect(g.racket.hitTick).toBeGreaterThan(0);
      return b.vx / Math.sqrt(b.vx * b.vx + b.vy * b.vy);
    };
    expect(Math.abs(angleAt(0))).toBeLessThan(0.01);
    expect(angleAt(30)).toBeGreaterThan(0.3);
    expect(angleAt(-30)).toBeLessThan(-0.3);
    expect(angleAt(60)).toBeGreaterThan(angleAt(30));
  });

  it("never lets the ball fly almost horizontally", () => {
    const g = new TennisBreakoutGame(settings());
    layout(g, ["............"]);
    g.levelBricksTotal = 1;
    const b = ballAt(g, 400, 300, 5, -0.1);
    ticks(g, 1);
    expect(Math.abs(b.vy) / g.ballSpeed).toBeGreaterThanOrEqual(TB_BALL.minVertical - 1e-9);
  });

  it("does not tunnel through a brick or the racket at the top speed", () => {
    const g = new TennisBreakoutGame(settings({ difficulty: 3 }));
    g.level = 40; // far beyond the speed cap
    expect(g.ballSpeed).toBe(TB_BALL.maxSpeed);
    layout(g, ["g...........", "............"]);
    const { x, y } = brickCenter(g, 0, 0);
    const b = ballAt(g, x, y + 60, 0, -TB_BALL.maxSpeed);
    ticks(g, 8);
    expect(g.bricks[0]!.dead).toBe(true);
    expect(b.vy).toBeGreaterThan(0);
    const g2 = new TennisBreakoutGame(settings({ difficulty: 3 }));
    g2.level = 40;
    layout(g2, ["g..........."]);
    const b2 = ballAt(g2, 400, RACKET_TOP - 30, 0, TB_BALL.maxSpeed);
    ticks(g2, 5);
    expect(b2.vy).toBeLessThan(0);
    expect(b2.y).toBeLessThan(RACKET_TOP);
  });
});

describe("bricks", () => {
  it("breaks a basic brick, reflects the ball and scores its points", () => {
    const g = new TennisBreakoutGame(settings());
    layout(g, ["g...........", "............"]);
    const { x, y } = brickCenter(g, 0, 0);
    const b = ballAt(g, x, y + 40, 0, -5);
    ticks(g, 10);
    expect(g.bricks[0]!.dead).toBe(true);
    expect(b.vy).toBeGreaterThan(0);
    expect(g.score).toBe(10);
    expect(g.bricksDestroyed).toBe(1);
  });

  it("multi-hit bricks lose strength per hit; strength depends on difficulty", () => {
    const hpOf = (difficulty: number, type: string) => {
      const g = new TennisBreakoutGame(settings({ difficulty }));
      layout(g, [`${type}...........`]);
      return g.bricks[0]!.maxHp;
    };
    expect([1, 2, 3].map((d) => hpOf(d, "o"))).toEqual([1, 2, 3]);
    expect([1, 2, 3].map((d) => hpOf(d, "r"))).toEqual([2, 3, 4]);
    expect([1, 2, 3].map((d) => hpOf(d, "g"))).toEqual([1, 1, 1]);

    const g = new TennisBreakoutGame(settings());
    layout(g, ["o...........", "............"]);
    const { x, y, k } = brickCenter(g, 0, 0);
    ballAt(g, x, y + 40, 0, -5);
    ticks(g, 10);
    expect(k.hp).toBe(1);
    expect(k.dead).toBe(false);
    expect(g.score).toBe(0);
    ballAt(g, x, y + 40, 0, -5);
    ticks(g, 10);
    expect(k.dead).toBe(true);
    expect(g.score).toBe(30);
  });

  it("steel resists a normal ball but a Fire Ball breaks through everything", () => {
    const g = new TennisBreakoutGame(settings());
    layout(g, ["s...........", "g...........", "............"]);
    const steel = brickCenter(g, 0, 0);
    const basic = brickCenter(g, 1, 0);
    g.levelBricksTotal = 2;
    ballAt(g, steel.x, steel.y + 15, 0, -5);
    ticks(g, 5);
    expect(steel.k.dead).toBe(false);

    g.effects.fire = 600;
    const b = ballAt(g, basic.x, basic.y + 40, 0, -5);
    ticks(g, 15);
    expect(basic.k.dead).toBe(true);
    expect(steel.k.dead).toBe(true);
    expect(g.steelDestroyed).toBe(1);
    expect(b.vy).toBeLessThan(0); // no bounce on the bricks — only the top wall turns it
  });

  it("an explosive brick takes its neighbours with it and scores the blast", () => {
    const g = new TennisBreakoutGame(settings());
    layout(g, ["ggg.........", "gxg.........", "ggg.........", "...g........", "............"]);
    const { x, y } = brickCenter(g, 1, 1);
    ballAt(g, x, y + 40, 0, -5);
    // The ball has to pass the bottom row first: drop it in from the side instead.
    g.bricks.filter((k) => k.row === 2).forEach((k) => { k.dead = true; });
    g.levelBricksDestroyed = 3;
    g.score = 0;
    ticks(g, 10);
    const alive = g.bricks.filter((k) => !k.dead).map((k) => `${k.row}:${k.col}`);
    expect(alive).toEqual(["3:3"]);
    expect(g.explosions).toBe(1);
    expect(g.breakdown.explosionPoints).toBe(5 * TB_SCORING.explosionNeighbourPoints);
  });

  it("moving rows slide between the walls as a group", () => {
    const g = new TennisBreakoutGame(settings());
    layout(g, [">gg.........."]);
    press(g, "launch");
    const xs: number[] = [];
    for (let i = 0; i < 1200; i++) {
      ticks(g, 1);
      xs.push(g.bricks[0]!.x);
      expect(g.bricks[1]!.x - g.bricks[0]!.x).toBeCloseTo(TB_GRID.brickWidth + TB_GRID.gap, 9);
    }
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(8);
    expect(Math.max(...xs) + 2 * TB_GRID.brickWidth + TB_GRID.gap).toBeLessThanOrEqual(TB_WIDTH - 8);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(300);
  });
});

describe("combo & scoring", () => {
  it("multiplies points for quick successive breaks up to ×5", () => {
    expect([0, 1, 2, 3, 4, 5, 9].map(tbComboMultiplier)).toEqual([1, 1, 2, 3, 4, 5, 5]);
    const g = new TennisBreakoutGame(settings());
    layout(g, ["gggggggggggg", "g..........."]);
    press(g, "launch");
    const destroy = (k: (typeof g.bricks)[number]) =>
      (g as unknown as { destroyBrick(k: unknown): void }).destroyBrick(k);
    for (let i = 0; i < 6; i++) { destroy(g.bricks[i]!); ticks(g, 10); }
    // 10×1 + 10×2 + 10×3 + 10×4 + 10×5 + 10×5
    expect(g.breakdown.brickPoints + g.breakdown.comboPoints).toBe(200);
    expect(g.maxCombo).toBe(5);
    expect(g.combo).toBe(5);
    ticks(g, TB_SCORING.comboWindow + 1);
    expect(g.combo).toBe(1);
    const before = g.score;
    destroy(g.bricks[6]!);
    expect(g.score - before).toBe(10);
  });
});

describe("bonuses", () => {
  const dropOnRacket = (g: TennisBreakoutGame, kind: TbBonus) => {
    g.drops.push({ id: 1, kind, x: g.racket.x, y: RACKET_TOP - 10, py: RACKET_TOP - 10, dead: false });
    ticks(g, 4);
  };
  const playing = (o: Partial<TennisBreakoutSettings> = {}) => {
    const g = new TennisBreakoutGame(settings(o));
    layout(g, ["g..........."]);
    g.levelBricksTotal = 2;
    ballAt(g, 700, 300, 0, -4);
    return g;
  };

  it("falls and is caught by the racket; missed capsules disappear", () => {
    const g = playing();
    dropOnRacket(g, "score");
    expect(g.bonusesCollected).toBe(1);
    expect(g.score).toBe(TB_SCORING.scoreBonus);
    g.drops.push({ id: 2, kind: "life", x: 30, y: TB_HEIGHT - 5, py: 0, dead: false });
    ticks(g, 10);
    expect(g.drops).toHaveLength(0);
    expect(g.bonusesCollected).toBe(1);
  });

  it("Wide Racket grows the racket for 15 s, Small Racket cancels it", () => {
    const g = playing();
    const base = g.racket.w;
    dropOnRacket(g, "wide");
    ticks(g, 60);
    expect(g.racket.w).toBe(Math.round(base * TB_BONUS_RULES.wideFactor));
    dropOnRacket(g, "small");
    expect(g.effects.wide).toBe(0);
    ticks(g, 60);
    expect(g.racket.w).toBe(Math.round(base * TB_BONUS_RULES.smallFactor));
    ticks(g, TB_BONUS_INFO.small.ticks);
    expect(g.racket.w).toBe(base);
  });

  it("Slow / Fast Ball change the speed while active", () => {
    const g = playing();
    const base = g.ballSpeed;
    dropOnRacket(g, "slow");
    expect(g.ballSpeed).toBeCloseTo(base * TB_BONUS_RULES.slowFactor, 6);
    dropOnRacket(g, "fast");
    expect(g.effects.slow).toBe(0);
    expect(g.ballSpeed).toBeCloseTo(base * TB_BONUS_RULES.fastFactor, 6);
  });

  it("limits the number of timed bonuses at once", () => {
    const g = playing();
    dropOnRacket(g, "wide");
    dropOnRacket(g, "slow");
    dropOnRacket(g, "laser");
    dropOnRacket(g, "fire");
    const active = Object.values(g.effects).filter((v) => v > 0);
    expect(active).toHaveLength(TB_BONUS_RULES.maxActive);
    expect(g.effects.slow).toBe(0); // the one closest to expiry made room
    expect(g.effects.wide).toBeGreaterThan(0);
  });

  it("Multi Ball splits up to the ball limit; Extra Life adds a life", () => {
    const g = playing();
    dropOnRacket(g, "multi");
    expect(g.balls).toHaveLength(3);
    dropOnRacket(g, "multi");
    expect(g.balls).toHaveLength(TB_BALL.maxBalls);
    const lives = g.lives;
    dropOnRacket(g, "life");
    expect(g.lives).toBe(lives + 1);
  });

  it("Laser Racket shoots bolts that break bricks", () => {
    const g = playing();
    g.balls[0]!.x = 700;
    layout(g, ["gggggggggggg"]);
    g.racket.x = 400;
    dropOnRacket(g, "laser");
    ticks(g, 120);
    expect(g.bricksDestroyed).toBeGreaterThanOrEqual(2);
  });

  it("Shield saves one falling ball", () => {
    const g = playing();
    dropOnRacket(g, "shield");
    expect(g.shield).toBe(1);
    const b = ballAt(g, 30, TB_HEIGHT - 40, 0, 5);
    ticks(g, 10);
    expect(b.vy).toBeLessThan(0);
    expect(g.shield).toBe(0);
    expect(g.livesLost).toBe(0);
  });
});

describe("lives, levels and modes", () => {
  it("losing the ball costs a life and serves again; the last life ends the game", () => {
    const g = new TennisBreakoutGame(settings({ difficulty: 3 }));
    expect(g.lives).toBe(2);
    g.effects.wide = 300;
    ballAt(g, 30, TB_HEIGHT - 20, 0, 6);
    ticks(g, 10);
    expect(g.lives).toBe(1);
    expect(g.livesLost).toBe(1);
    expect(g.phase).toBe("ready");
    expect(g.effects.wide).toBe(0);
    expect(g.balls[0]!.stuck).toBe(true);
    ballAt(g, 30, TB_HEIGHT - 20, 0, 6);
    ticks(g, 10);
    expect(g.over).toBe(true);
    expect(g.victory).toBe(false);
    expect(g.stats()).toMatchObject({ livesRemaining: 0, livesLost: 2 });
  });

  it("completes a level with life, time and perfect bonuses, then waits for Next Level", () => {
    const g = new TennisBreakoutGame(settings());
    press(g, "launch");
    ticks(g, 30);
    g.levelTicks = 60 * 10 - 1; // ten seconds of play
    const before = g.score;
    clearLevel(g);
    ticks(g, 1);
    expect(g.phase).toBe("levelComplete");
    const s = g.lastLevel!;
    expect(s.level).toBe(1);
    expect(s.perfect).toBe(true);
    expect(s.lifeBonus).toBe(3 * TB_SCORING.lifeBonus);
    expect(s.timeBonus).toBe((60 - 10) * TB_SCORING.timeBonusPerSecond);
    expect(s.perfectBonus).toBe(TB_SCORING.perfectBonus + TB_SCORING.perfectPerLevel);
    expect(g.score - before).toBe(s.lifeBonus + s.timeBonus + s.perfectBonus);
    expect(g.stats()).toMatchObject({ levelsCompleted: 1, perfectLevels: 1, fastestLevelMs: s.durationMs });
    const speed = g.ballSpeed;
    ticks(g, 100); // the summary screen waits
    expect(g.phase).toBe("levelComplete");
    press(g, "launch");
    expect(g.level).toBe(2);
    expect(g.phase).toBe("ready");
    expect(g.ballSpeed).toBeGreaterThan(speed);
    expect(g.bricks.length).toBeGreaterThan(0);
  });

  it("Classic ends in victory after level 10", () => {
    const g = new TennisBreakoutGame(settings());
    for (let l = 1; l <= TB_CLASSIC_LEVEL_COUNT; l++) {
      expect(g.level).toBe(l);
      press(g, "launch");
      ticks(g, 30);
      clearLevel(g);
      ticks(g, 1);
      if (l < TB_CLASSIC_LEVEL_COUNT) { expect(g.phase).toBe("levelComplete"); press(g, "launch"); }
    }
    expect(g.over).toBe(true);
    expect(g.victory).toBe(true);
    expect(g.stats()).toMatchObject({ level: 10, levelsCompleted: 10, victory: true });
  });

  it("Endless keeps generating levels past 10", () => {
    const g = new TennisBreakoutGame(settings({ mode: "endless" }));
    for (let l = 1; l <= 12; l++) {
      press(g, "launch");
      ticks(g, 30);
      clearLevel(g);
      ticks(g, 1);
      press(g, "launch");
    }
    expect(g.over).toBe(false);
    expect(g.level).toBe(13);
    expect(g.levelDef.name).toBe("Endless 13");
  });

  it("restart level restores the counters from the start of the level", () => {
    const g = new TennisBreakoutGame(settings());
    press(g, "launch");
    ticks(g, 5);
    g.score = 777;
    g.bricksDestroyed = 9;
    ballAt(g, 30, TB_HEIGHT - 20, 0, 6);
    ticks(g, 10);
    expect(g.lives).toBe(2);
    press(g, "restartLevel");
    expect(g).toMatchObject({ score: 0, bricksDestroyed: 0, lives: 3, livesLost: 0, levelRestarts: 1, phase: "ready" });
    expect(g.bricks.every((k) => !k.dead)).toBe(true);
  });

  it("difficulties set lives, racket width and ball speed", () => {
    const of = (difficulty: number) => {
      const g = new TennisBreakoutGame(settings({ difficulty }));
      return [g.lives, g.racket.w, g.ballSpeed];
    };
    expect(of(1)).toEqual([5, 130, 4.5]);
    expect(of(2)).toEqual([3, 110, 5]);
    expect(of(3)).toEqual([2, 90, 6]);
  });
});

describe("determinism", () => {
  it("plays identically at any frame rate (fixed timestep)", () => {
    const run = (fps: number) => {
      const g = new TennisBreakoutGame(settings({ seed: 77 }));
      const frame = 1000 / fps;
      const inputs: [number, Parameters<TennisBreakoutGame["input"]>[0], number?][] = [
        [100, "launch"], [400, "aim", 300], [900, "aim", 520], [2000, "right"], [2600, "stop"], [5000, "aim", 410],
      ];
      let i = 0;
      for (let t = 0; t <= 30_000; t += frame) {
        while (i < inputs.length && inputs[i]![0] <= t) { const [at, a, x] = inputs[i++]!; g.input(a, at, x); }
        g.advance(t);
      }
      g.advance(30_000);
      return { stats: g.stats(), balls: g.balls.map((b) => [b.x, b.y]), racket: g.racket.x, tick: g.tick };
    };
    const at30 = run(30);
    expect(run(60)).toEqual(at30);
    expect(run(144)).toEqual(at30);
    expect(run(240)).toEqual(at30);
  });

  it("a bot game replays from its log to the same stats", () => {
    const g = playTennisBreakout({ seed: 4242, difficulty: 3 }, 30 * 60_000, 0.03);
    expect(g.over).toBe(true);
    const s = g.stats();
    expect(s.bricksDestroyed).toBeGreaterThan(30);
    expect(s.levelsCompleted).toBeGreaterThan(0);
    const replayed = replayTennisBreakout(g.settings, tbEventCodec.decode(tbEventCodec.encode(g.events)), s.durationMs);
    expect(replayed).toEqual(s);
  });

  it("a good player can clear all ten Classic levels", () => {
    const g = playTennisBreakout({ seed: 11, difficulty: 1 }, 60 * 60_000);
    expect(g.stats()).toMatchObject({ victory: true, levelsCompleted: 10 });
  });
});

describe("achievements", () => {
  const unlocked = (game: Record<string, unknown>, totals: Record<string, number> = {}) =>
    TENNIS_BREAKOUT_ACHIEVEMENTS.filter((a) => a.isUnlocked({ game: { score: 0, level: 1, ...game }, totals })).map((a) => a.code);

  it("unlocks from a game's details and lifetime totals", () => {
    expect(unlocked({})).toEqual(["first_rally"]);
    expect(unlocked({}, { bricksDestroyed: 150 })).toContain("brick_breaker");
    expect(unlocked({}, { bricksDestroyed: 1000 })).toContain("brick_destroyer");
    expect(unlocked({ perfectLevels: 1, maxCombo: 5, fastestLevelMs: 25_000, levelsCompleted: 10 }))
      .toEqual(expect.arrayContaining(["perfect_level", "combo_master", "speed_player", "tennis_champion"]));
    expect(unlocked({ fastestLevelMs: 0 })).not.toContain("speed_player");
    expect(unlocked({ mode: "endless", score: 100_000 })).toContain("unstoppable");
    expect(unlocked({ mode: "endless", score: 99_999 })).not.toContain("unstoppable");
    expect(unlocked({ mode: "classic", score: 500_000 })).not.toContain("unstoppable");
  });
});
