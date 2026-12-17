import { describe, expect, it } from "vitest";
import { ARCADE_ACHIEVEMENTS, type ArcadeTotals } from "@pkg/shared";
import { achievementCatalog, computeResultXp, describeAchievement, findAchievement, newlySatisfiedArcade, sumXp } from "./rewards.js";
import { XP_CONFIG } from "./xp-config.js";

const base = { gameCode: "cube-lines" as const, score: 0, difficulty: 1, durationSeconds: 120, outcome: null, newRecord: false };

describe("computeResultXp", () => {
  it("gives the completion reward for a finished game", () => {
    expect(computeResultXp(base)).toEqual([{ source: "game", label: "Завершена партія", amount: XP_CONFIG.gameCompleted }]);
  });

  it("adds win, capped performance, difficulty multiplier and record bonus", () => {
    const lines = computeResultXp({ ...base, gameCode: "minesweeper", score: 1_000_000, difficulty: 3, outcome: "win", newRecord: true });
    const by = Object.fromEntries(lines.map((l) => [l.source, l.amount]));
    const game = XP_CONFIG.gameCompleted + XP_CONFIG.win + XP_CONFIG.performance.cap;
    expect(by.performance).toBe(XP_CONFIG.performance.cap);
    expect(by.difficulty).toBe(Math.round(game * 1.3) - game);
    expect(by.record).toBe(XP_CONFIG.newRecord);
    expect(sumXp(lines)).toBe(Math.round(game * 1.3) + XP_CONFIG.newRecord);
  });

  it("gives no XP for a loss bonus and clamps difficulty to 1–5", () => {
    const loss = computeResultXp({ ...base, gameCode: "memory", outcome: "loss", difficulty: 99 });
    expect(loss.some((l) => l.source === "win")).toBe(false);
    expect(loss.find((l) => l.source === "difficulty")?.amount).toBe(Math.round(XP_CONFIG.gameCompleted * 1.6) - XP_CONFIG.gameCompleted);
  });

  it("does not reward instant zero-score games (XP farming)", () => {
    expect(computeResultXp({ ...base, durationSeconds: 3 })).toEqual([]);
    expect(computeResultXp({ ...base, durationSeconds: 3, score: 40 })).not.toEqual([]);
  });
});

const totals = (t: Partial<ArcadeTotals>): ArcadeTotals => ({
  gamesPlayed: 0, wins: 0, recordsSet: 0, perfectGames: 0, highScoreGames: 0, distinctGames: 0, achievements: 0, level: 1, ...t,
});

describe("Arcade achievements", () => {
  it("unlocks by lifetime totals and skips already unlocked ones", () => {
    expect(newlySatisfiedArcade(totals({ gamesPlayed: 10, wins: 1 }), new Set(["first_steps"])))
      .toEqual(["getting_started", "first_victory"]);
    expect(newlySatisfiedArcade(totals({ level: 25, achievements: 10 }), new Set())).toEqual(["collector", "champion", "master"]);
    expect(newlySatisfiedArcade(totals({}), new Set())).toEqual([]);
  });

  it("covers every general achievement from the spec", () => {
    expect(ARCADE_ACHIEVEMENTS.map((a) => a.code)).toEqual(expect.arrayContaining([
      "first_steps", "getting_started", "regular_player", "dedicated_gamer", "veteran", "collector", "champion", "master",
      "first_victory", "new_record", "perfect_game", "high_score",
    ]));
  });
});

describe("describeAchievement", () => {
  const veteran = findAchievement("arcade", "veteran")!;

  it("reports locked / in progress / unlocked with rarity and XP reward", () => {
    expect(describeAchievement(veteran, null, { gamesPlayed: 0 })).toMatchObject({ status: "locked", progress: { current: 0, target: 500 } });
    expect(describeAchievement(veteran, null, { gamesPlayed: 120 })).toMatchObject({
      key: "arcade:veteran", category: "general", gameCode: null, rarity: "legendary", xpReward: 250,
      status: "in_progress", progress: { current: 120, target: 500 },
    });
    const at = new Date("2026-11-01T00:00:00Z");
    expect(describeAchievement(veteran, at, { gamesPlayed: 600 })).toMatchObject({ status: "unlocked", unlockedAt: at.toISOString() });
  });

  it("lists game achievements of all five games with unique keys", () => {
    const catalog = achievementCatalog();
    const games = new Set(catalog.map((e) => e.gameCode).filter(Boolean));
    expect([...games].sort()).toEqual(["2048", "cube-lines", "dot-hunter", "memory", "minesweeper", "pinball", "simon-says", "snake", "space-shooter", "sudoku", "tennis-breakout", "tower-defense"]);
    const keys = catalog.map((e) => `${e.scope}:${e.def.code}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(describeAchievement(findAchievement("cube-lines", "cube_lines_master")!, null, { bestScore: 2500 }))
      .toMatchObject({ category: "game", gameCode: "cube-lines", rarity: "epic", status: "in_progress" });
  });
});
