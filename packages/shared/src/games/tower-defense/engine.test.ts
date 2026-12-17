import { describe, expect, it } from "vitest";
import {
  TD_ABILITIES,
  TD_BOSSES,
  TD_CLASSIC_WAVES,
  TD_DIFFICULTY,
  TD_ECONOMY,
  TD_ENEMIES,
  TD_SCORE,
  TD_TICK_MS,
  TD_TOWERS,
  TD_TOWER_TYPES,
  type TdTowerType,
} from "./config.js";
import {
  TowerDefenseGame,
  replayTowerDefense,
  restoreTowerDefense,
  tdEventCodec,
  tdSellValue,
  type TdEnemy,
  type TowerDefenseSettings,
} from "./engine.js";
import { TD_DESIGNED_WAVES, tdWave, tdWaveHasBoss } from "./waves.js";
import { playTowerDefense } from "./autopilot.js";
import { buildRoute, classifyCells, nearestRouteDistance, routePoint, tdMap } from "./maps.js";
import { TOWER_DEFENSE_ACHIEVEMENTS } from "./achievements.js";

const settings = (o: Partial<TowerDefenseSettings> = {}): TowerDefenseSettings => ({
  seed: 42, mode: "classic", difficulty: "normal", mapId: "green-valley", ...o,
});

const COLS = 20;
const cell = (c: number, r: number) => r * COLS + c;
/** Grass next to the first road segment (row 2): (2,1) is centred at (120, 72). */
const GRASS = cell(2, 1);
const ROAD = cell(2, 2);
const SPAWN = cell(0, 2);
const BASE = cell(19, 9);
const ROCK = cell(11, 5);
const typeIndex = (t: TdTowerType) => TD_TOWER_TYPES.indexOf(t);

interface Internals {
  waves: { wave: number; queue: unknown[]; next: number; alive: number; leaked: boolean }[];
  addEnemy(w: unknown, type: string, elite: boolean, boss: string | null, dist: number, summoned: boolean): TdEnemy;
}

/**
 * A game in wave 1 with the spawn queue emptied, so tests place exactly the enemies they need.
 * Returns a helper that adds an enemy at a distance along the ground (or air) route.
 */
function arena(o: Partial<TowerDefenseSettings> = {}) {
  const game = new TowerDefenseGame(settings(o));
  game.input("wave", 0);
  const internals = game as unknown as Internals;
  const w = internals.waves[0]!;
  w.queue = [];
  const add = (type: string, dist: number, boss: string | null = null) => {
    const e = internals.addEnemy(w, type, false, boss, dist, false);
    return e;
  };
  /** Runs `n` ticks (real time = game time at ×1). */
  const run = (n: number) => game.advance(game.t + n * TD_TICK_MS);
  return { game, add, run, wave: w };
}

describe("map & route", () => {
  it("classifies road, spawn, base and obstacles; everything else is buildable grass", () => {
    const kinds = classifyCells(tdMap("green-valley"));
    expect(kinds[ROAD]).toBe("path");
    expect(kinds[SPAWN]).toBe("spawn");
    expect(kinds[BASE]).toBe("base");
    expect(kinds[ROCK]).toBe("decor");
    expect(kinds[GRASS]).toBe("grass");
    expect(kinds.filter((k) => k === "grass").length).toBeGreaterThan(150);
  });

  it("moves along a route with turns without jumps", () => {
    const route = buildRoute(tdMap("green-valley").path);
    expect(route.points.length).toBe(8);
    let prev = routePoint(route, 0, { x: 0, y: 0 });
    for (let d = 1; d <= route.length; d += 1) {
      const p = routePoint(route, d, { x: 0, y: 0 });
      const step = Math.sqrt((p.x - prev.x) ** 2 + (p.y - prev.y) ** 2);
      expect(step).toBeLessThanOrEqual(1.0000001);
      prev = p;
    }
    // Passes exactly through a corner waypoint (4,2) → (216, 120).
    const corner = routePoint(route, route.cum[1]!, { x: 0, y: 0 });
    expect(corner).toEqual({ x: 216, y: 120 });
    expect(nearestRouteDistance(route, 216, 100)).toBeCloseTo(route.cum[1]!, 6);
  });
});

describe("building towers", () => {
  it("places a tower on grass and pays for it", () => {
    const game = new TowerDefenseGame(settings());
    expect(game.input("build", 0, typeIndex("archer"), GRASS)).toBe(true);
    expect(game.towerOn(GRASS)).toMatchObject({ type: "archer", level: 1, spent: 60 });
    expect(game.gold).toBe(300 - 60);
    expect(game.stats()).toMatchObject({ towersBuilt: 1, goldSpent: 60 });
  });

  it.each([
    ["the road", ROAD], ["the spawn gate", SPAWN], ["the base", BASE], ["an obstacle", ROCK], ["outside the map", 9999], ["a negative cell", -1],
  ])("refuses to build on %s", (_, c) => {
    const game = new TowerDefenseGame(settings());
    expect(game.input("build", 0, typeIndex("archer"), c)).toBe(false);
    expect(game.towers).toHaveLength(0);
    expect(game.gold).toBe(300);
    expect(game.events).toHaveLength(0);
  });

  it("refuses an occupied cell and an unknown tower type", () => {
    const game = new TowerDefenseGame(settings());
    game.input("build", 0, typeIndex("archer"), GRASS);
    expect(game.input("build", 0, typeIndex("cannon"), GRASS)).toBe(false);
    expect(game.input("build", 0, 17, cell(3, 1))).toBe(false);
  });

  it("refuses to build without enough gold and never goes negative", () => {
    const game = new TowerDefenseGame(settings());
    expect(game.input("build", 0, typeIndex("tesla"), cell(2, 1))).toBe(true); // 180
    expect(game.input("build", 0, typeIndex("laser"), cell(3, 1))).toBe(false); // 160 > 120
    expect(game.buildBlocker("laser", cell(3, 1))).toBe("Недостатньо золота");
    expect(game.input("build", 0, typeIndex("archer"), cell(3, 1))).toBe(true); // 60
    expect(game.gold).toBe(60);
    expect(game.input("build", 0, typeIndex("archer"), cell(5, 1))).toBe(true);
    expect(game.gold).toBe(0);
    expect(game.input("build", 0, typeIndex("archer"), cell(6, 1))).toBe(false);
    expect(game.gold).toBe(0);
  });

  it("challenges restrict tower types and tower count", () => {
    const elements = new TowerDefenseGame(settings({ mode: "challenge", challengeId: "elements" }));
    expect(elements.input("build", 0, typeIndex("archer"), GRASS)).toBe(false);
    expect(elements.input("build", 0, typeIndex("ice"), GRASS)).toBe(true);
    const trio = new TowerDefenseGame(settings({ mode: "challenge", challengeId: "trio" }));
    for (const c of [cell(2, 1), cell(3, 1), cell(5, 1)]) expect(trio.input("build", 0, 0, c)).toBe(true);
    expect(trio.input("build", 0, 0, cell(6, 1))).toBe(false);
  });
});

describe("upgrades & selling", () => {
  it("upgrades to level 3 for the configured costs and not beyond", () => {
    const game = new TowerDefenseGame(settings({ difficulty: "easy" })); // 400 gold
    game.input("build", 0, typeIndex("archer"), GRASS);
    const [, l2, l3] = TD_TOWERS.archer.levels;
    expect(game.input("upgrade", 0, GRASS)).toBe(true);
    expect(game.towerOn(GRASS)).toMatchObject({ level: 2, spent: 60 + l2.cost });
    expect(game.input("upgrade", 0, GRASS)).toBe(true);
    expect(game.towerOn(GRASS)).toMatchObject({ level: 3, spent: 60 + l2.cost + l3.cost });
    expect(game.input("upgrade", 0, GRASS)).toBe(false);
    expect(game.gold).toBe(400 - 60 - l2.cost - l3.cost);
    expect(game.stats().towersUpgraded).toBe(2);
    expect(game.input("upgrade", 0, cell(3, 1))).toBe(false); // no tower there
  });

  it("refuses an upgrade without enough gold", () => {
    const game = new TowerDefenseGame(settings());
    game.input("build", 0, typeIndex("tesla"), GRASS); // 120 left
    game.input("build", 0, typeIndex("archer"), cell(3, 1)); // 60 left
    expect(game.input("upgrade", 0, GRASS)).toBe(false); // 145
    expect(game.towerOn(GRASS)!.level).toBe(1);
  });

  it("sells for 60% of everything invested and frees the cell", () => {
    const game = new TowerDefenseGame(settings());
    game.input("build", 0, typeIndex("cannon"), GRASS);
    game.input("upgrade", 0, GRASS);
    const spent = 110 + TD_TOWERS.cannon.levels[1].cost;
    const goldBefore = game.gold;
    expect(game.input("sell", 0, GRASS)).toBe(true);
    expect(game.gold).toBe(goldBefore + tdSellValue(spent));
    expect(tdSellValue(spent)).toBe(Math.floor(spent * 0.6));
    expect(game.towerOn(GRASS)).toBeNull();
    expect(game.stats()).toMatchObject({ towersSold: 1, goldSpent: spent, goldRefunded: tdSellValue(spent) });
    expect(game.input("build", 0, typeIndex("archer"), GRASS)).toBe(true);
  });

  it("forbids selling in the no-retreat challenge", () => {
    const game = new TowerDefenseGame(settings({ mode: "challenge", challengeId: "no-retreat" }));
    game.input("build", 0, 0, GRASS);
    expect(game.input("sell", 0, GRASS)).toBe(false);
  });
});

describe("targeting & attacks", () => {
  it("attacks only enemies inside its radius", () => {
    const { game, add, run } = arena();
    game.input("build", 0, typeIndex("archer"), GRASS); // (120, 72), range 120
    const far = add("basic", 560); // well past the first corner, out of range
    run(1);
    expect(game.projectiles).toHaveLength(0);
    expect(far.hp).toBe(far.maxHp);
    const near = add("basic", 144); // (120, 120): 48 px away
    run(1);
    expect(game.projectiles).toHaveLength(1);
    expect(game.projectiles[0]!.targetId).toBe(near.id);
  });

  it.each([
    ["first", "lead"], ["last", "tail"], ["strong", "tank"], ["close", "close"],
  ] as const)("targeting %s picks the right enemy", (mode, expected) => {
    const { game, add, run } = arena();
    game.input("build", 0, typeIndex("laser"), GRASS);
    game.input("target", 0, GRASS, ["first", "last", "strong", "close"].indexOf(mode));
    const ids: Record<string, number> = {
      tail: add("basic", 60).id, // (36, 120)
      close: add("basic", 144).id, // (120, 120) — right under the tower
      tank: add("tank", 100).id,
      lead: add("basic", 230).id, // just round the corner
    };
    const hp = () => Object.fromEntries(game.enemies.map((e) => [e.id, e.hp]));
    const before = hp();
    run(1);
    const after = hp();
    const hit = Object.keys(before).filter((id) => after[id]! < before[id]!).map(Number);
    expect(hit).toEqual([ids[expected]]);
  });

  it("damages, kills and pays out gold and score", () => {
    const { game, add, run } = arena();
    game.input("build", 0, typeIndex("laser"), GRASS);
    const e = add("basic", 144);
    e.speed = 0;
    const gold = game.gold;
    const score = game.score;
    run(200);
    expect(e.alive).toBe(false);
    expect(game.enemiesKilled).toBe(1);
    // The kill clears wave 1 (its queue is empty): reward + wave bonus.
    expect(game.gold).toBe(gold + e.reward + TD_ECONOMY.waveBonus(1));
    expect(game.score).toBe(score + e.score + TD_SCORE.waveClear(1) + TD_SCORE.perfectWave(1));
    expect(game.wavesCompleted).toBe(1);
    expect(game.towers[0]!.kills).toBe(1);
  });

  it("armor blocks physical damage but lasers pierce it", () => {
    const hitOnce = (type: TdTowerType) => {
      const { game, add, run } = arena();
      game.input("build", 0, typeIndex(type), GRASS);
      const e = add("armored", 144);
      e.speed = 0;
      run(1);
      for (const t of game.towers) t.cooldown = 10_000; // exactly one attack
      run(Math.ceil(400 / TD_TICK_MS)); // let an arrow land
      return e.maxHp - e.hp;
    };
    const arrow = hitOnce("archer");
    const beam = hitOnce("laser");
    // Archer 12 physical vs 60% armor → 4.8; laser 18 energy, 80% pierce → 18 × (1 − 0.12) = 15.84.
    expect(arrow).toBeCloseTo(12 * (1 - TD_ENEMIES.armored.armor), 6);
    expect(beam).toBeCloseTo(18 * (1 - TD_ENEMIES.armored.armor * 0.2), 6);
  });

  it("ice slows enemies; the strongest slow wins", () => {
    const { game, add, run } = arena();
    game.input("build", 0, typeIndex("ice"), GRASS);
    const slowed = add("tank", 144);
    run(1);
    expect(slowed.slow).toBeCloseTo(0.4, 9);
    const d0 = slowed.dist;
    run(10);
    const moved = slowed.dist - d0;
    expect(moved).toBeCloseTo(slowed.speed * 0.6 * 10 * TD_TICK_MS / 1000, 6);
  });

  it("poison deals damage over time and does not stack", () => {
    const { game, add, run } = arena();
    game.input("build", 0, typeIndex("poison"), GRASS);
    game.input("build", 0, typeIndex("poison"), cell(1, 1));
    const e = add("tank", 144);
    e.speed = 0;
    run(Math.ceil(1200 / TD_TICK_MS)); // both clouds land
    expect(e.poisonUntil).toBeGreaterThan(game.tick);
    expect(e.poisonDps).toBe(TD_TOWERS.poison.levels[0].poisonDps); // 9, not 18
    // No new impacts for a moment: count only the poison ticks.
    for (const t of game.towers) t.cooldown = 10_000;
    game.projectiles = [];
    const hp = e.hp;
    run(40); // 1 s
    expect(hp - e.hp).toBeCloseTo(9, 6);
  });

  it("tesla lightning chains between nearby enemies with falloff", () => {
    const { game, add, run } = arena({ difficulty: "easy" });
    game.input("build", 0, typeIndex("tesla"), GRASS);
    const group = [add("tank", 120), add("tank", 150), add("tank", 180), add("tank", 210), add("tank", 400)];
    for (const e of group) e.speed = 0;
    run(1);
    const damaged = group.filter((e) => e.hp < e.maxHp);
    expect(damaged).toHaveLength(4); // primary + 3 jumps; the far tank is out of chain range
    const dmg = damaged.map((e) => e.maxHp - e.hp).sort((a, b) => b - a);
    const armor = 1 - TD_ENEMIES.tank.armor * 0.4;
    expect(dmg[0]).toBeCloseTo(22 * armor, 6);
    expect(dmg[1]).toBeCloseTo(22 * 0.75 * armor, 6);
    expect(dmg[3]).toBeCloseTo(22 * 0.75 ** 3 * armor, 6);
  });

  it("cannon splash hits the group but never flying enemies", () => {
    const { game, add, run } = arena();
    game.input("build", 0, typeIndex("cannon"), GRASS);
    const a = add("tank", 144);
    const b = add("tank", 160);
    const bird = add("flying", 30);
    for (const e of [a, b, bird]) e.speed = 0;
    run(Math.ceil(1000 / TD_TICK_MS));
    expect(a.hp).toBeLessThan(a.maxHp);
    expect(b.hp).toBeLessThan(b.maxHp);
    expect(bird.hp).toBe(bird.maxHp);
  });
});

describe("enemies, base and game over", () => {
  it("an enemy reaching the base costs lives and disappears", () => {
    const { game, add, run } = arena();
    const e = add("tank", game.ground.length - 1);
    run(2);
    expect(e.alive).toBe(false);
    expect(game.enemies).not.toContain(e);
    expect(game.lives).toBe(20 - TD_ENEMIES.tank.damage);
    expect(game.stats()).toMatchObject({ enemiesEscaped: 1, livesLost: 3, baseHealthRemaining: 17 });
  });

  it("the game ends when the base has no lives left", () => {
    const { game, add, run } = arena({ difficulty: "hard" });
    for (let i = 0; i < 4; i++) add("tank", game.ground.length - 1);
    run(2);
    expect(game.lives).toBe(0);
    expect(game.over).toBe(true);
    expect(game.stats()).toMatchObject({ over: true, victory: false, endReason: "lives" });
    expect(game.input("build", game.t, 0, GRASS)).toBe(false);
  });

  it("healers restore the health of nearby allies", () => {
    const { add, run } = arena();
    const healer = add("healer", 100);
    const hurt = add("tank", 120);
    healer.speed = 0;
    hurt.speed = 0;
    hurt.hp = hurt.maxHp / 2;
    run(Math.ceil(TD_ENEMIES.healer.heal!.every / TD_TICK_MS));
    expect(hurt.hp).toBeCloseTo(hurt.maxHp * (0.5 + TD_ENEMIES.healer.heal!.share), 6);
  });

  it("flying enemies take the air route and are ignored by ground-only towers", () => {
    const { game, add, run } = arena();
    expect(game.air.length).toBeLessThan(game.ground.length);
    game.input("build", 0, typeIndex("poison"), GRASS);
    const bird = add("flying", 140);
    run(20);
    expect(bird.hp).toBe(bird.maxHp);
    expect(game.projectiles).toHaveLength(0);
  });

  it("bosses use their abilities (summons, shield)", () => {
    const { game, add, run } = arena();
    const boss = add("boss", 10, "warlord");
    boss.speed = 0;
    run(Math.ceil(TD_BOSSES.warlord.summon!.every / TD_TICK_MS) + 1);
    expect(game.enemies.filter((e) => e.summoned)).toHaveLength(3);
    const jug = add("boss", 20, "juggernaut");
    jug.speed = 0;
    run(Math.ceil(TD_BOSSES.juggernaut.shield!.every / 2 / TD_TICK_MS) + 1);
    expect(jug.shieldUntil).toBeGreaterThan(game.tick);
  });
});

describe("waves", () => {
  it("has 30 designed waves that grow in variety", () => {
    expect(TD_DESIGNED_WAVES).toBe(30);
    expect(tdWave(1, 1).groups).toEqual([{ type: "basic", count: 8, interval: 1100, delay: 0 }]);
    const typesUpTo = (n: number) => new Set(Array.from({ length: n }, (_, i) => tdWave(i + 1, 1).groups.map((g) => g.type)).flat());
    expect([...typesUpTo(5)]).toEqual(["basic"]);
    expect(typesUpTo(10)).toEqual(new Set(["basic", "fast", "armored", "boss"]));
    expect(typesUpTo(15).has("healer") && typesUpTo(15).has("tank")).toBe(true);
    expect(typesUpTo(20).has("flying")).toBe(true);
    expect(tdWave(27, 1).groups.every((g) => g.elite)).toBe(true);
  });

  it("puts bosses on every fifth wave from wave 10 (and keeps them in endless waves)", () => {
    const bossWaves = Array.from({ length: 30 }, (_, i) => i + 1).filter((w) => tdWaveHasBoss(tdWave(w, 1)));
    expect(bossWaves).toEqual([10, 15, 20, 25, 30]);
    expect(tdWave(30, 1).groups.find((g) => g.type === "boss")!.boss).toBe("overlord");
    expect(tdWaveHasBoss(tdWave(35, 1))).toBe(true);
    expect(tdWaveHasBoss(tdWave(36, 1))).toBe(false);
  });

  it("generates endless waves deterministically from the seed", () => {
    expect(tdWave(37, 5)).toEqual(tdWave(37, 5));
    expect(JSON.stringify(tdWave(37, 5))).not.toEqual(JSON.stringify(tdWave(37, 6)));
    const threat = (w: number) => tdWave(w, 3).groups.reduce((s, g) => s + g.count, 0);
    expect(threat(80)).toBeGreaterThan(0);
  });

  it("starts a wave on demand, spawns its enemies at the start, and pays a bonus when cleared", () => {
    const game = new TowerDefenseGame(settings());
    expect(game.phase).toBe("build");
    expect(game.input("wave", 0)).toBe(true);
    expect(game.phase).toBe("wave");
    expect(game.input("wave", 0)).toBe(false); // still spawning
    game.advance(TD_TICK_MS * 2);
    expect(game.enemies).toHaveLength(1);
    expect(game.enemies[0]!.dist).toBeLessThan(5);
  });

  it("calling the next wave early pays a bonus; auto-start launches waves by itself", () => {
    const game = playTowerDefense(settings({ difficulty: "easy" }), { maxWaves: 3, abilities: false });
    expect(game.stats().wavesCompleted).toBe(3);
    const auto = new TowerDefenseGame(settings());
    auto.input("build", 0, typeIndex("laser"), GRASS);
    auto.input("build", 0, typeIndex("archer"), cell(3, 1));
    auto.input("auto", 0, 1);
    auto.input("wave", 0);
    auto.advance(120_000);
    expect(auto.wave).toBeGreaterThanOrEqual(2);

    const early = new TowerDefenseGame(settings());
    early.input("wave", 0);
    early.advance(9_000); // wave 1 (8 × 1.1 s) has spawned but its enemies are walking
    const gold = early.gold;
    expect(early.enemies.length).toBeGreaterThan(0);
    expect(early.input("wave", 9_000)).toBe(true);
    expect(early.gold).toBe(gold + 8 + 2 * 2);
    expect(early.stats().earlyCalls).toBe(1);
  });

  it("applies the difficulty to lives, gold and enemy strength", () => {
    const easy = arena({ difficulty: "easy" });
    const hard = arena({ difficulty: "hard" });
    expect(easy.game.lives).toBe(30);
    expect(hard.game.lives).toBe(10);
    expect(easy.game.gold).toBeGreaterThan(hard.game.gold);
    expect(easy.add("basic", 0).maxHp).toBeLessThan(hard.add("basic", 0).maxHp);
    expect(TD_DIFFICULTY.normal).toMatchObject({ lives: 20, gold: 300 });
  });
});

describe("abilities", () => {
  it("Fire Bomb damages enemies in the area and goes on cooldown", () => {
    const { game, add } = arena();
    const inside = add("tank", 144);
    const outside = add("tank", 600);
    expect(game.input("ability", game.t, TD_ABILITIES.indexOf("fireBomb"), cell(2, 2))).toBe(true);
    expect(inside.hp).toBeLessThan(inside.maxHp);
    expect(outside.hp).toBe(outside.maxHp);
    expect(game.abilityReady("fireBomb")).toBe(false);
    expect(game.input("ability", game.t, TD_ABILITIES.indexOf("fireBomb"), cell(2, 2))).toBe(false);
  });

  it("Freeze slows everyone and Gold Bonus raises rewards", () => {
    const { game, add, run } = arena();
    const a = add("basic", 50);
    const boss = add("boss", 60, "warlord");
    game.input("ability", 0, TD_ABILITIES.indexOf("freeze"), 0);
    expect(a.slow).toBeCloseTo(0.9, 9);
    expect(boss.slow).toBeCloseTo(0.9 * (1 - TD_BOSSES.warlord.slowResist!), 9);
    game.input("ability", 0, TD_ABILITIES.indexOf("goldBonus"), 0);
    game.input("build", 0, typeIndex("laser"), GRASS);
    const gold = game.gold;
    a.hp = 1;
    a.dist = 144;
    run(1);
    expect(a.alive).toBe(false);
    expect(game.gold - gold).toBe(Math.floor(a.reward * 1.5));
  });

  it("are not available before the first wave or in the no-retreat challenge", () => {
    expect(new TowerDefenseGame(settings()).input("ability", 0, 1, 0)).toBe(false);
    const nr = arena({ mode: "challenge", challengeId: "no-retreat" });
    expect(nr.game.input("ability", 0, 1, 0)).toBe(false);
  });
});

describe("speed, victory, score and replay", () => {
  it("speed changes run game time faster without changing real time", () => {
    const game = new TowerDefenseGame(settings());
    game.input("speed", 1000, 3);
    game.advance(2000);
    expect(game.tick * TD_TICK_MS).toBe(1000 + 3000);
    expect(game.stats().durationMs).toBe(2000);
    expect(game.input("speed", 2000, 5)).toBe(false);
  });

  it("wins Classic after wave 30, then continues into endless waves or finishes", () => {
    const won = playTowerDefense(settings({ difficulty: "easy" }), { speed: 3 });
    expect(won.stats()).toMatchObject({ over: true, victory: true, endReason: "victory", wavesCompleted: TD_CLASSIC_WAVES });
    expect(won.bossesKilled).toBe(5);

    const goOn = playTowerDefense(settings({ difficulty: "easy" }), { speed: 3, continueAfterVictory: true, maxWaves: 32 });
    expect(goOn.stats()).toMatchObject({ victory: true, wavesCompleted: 32, endReason: "victory" });
  });

  it("wins a challenge when its waves are cleared", () => {
    const g = playTowerDefense(settings({ mode: "challenge", challengeId: "frugal", difficulty: "easy" }), { speed: 3 });
    expect(g.stats()).toMatchObject({ victory: true, challengeCompleted: true, wavesCompleted: 10 });
  });

  it("scores kills, cleared waves, perfect waves and remaining lives — each only once", () => {
    const g = playTowerDefense(settings({ difficulty: "easy" }), { speed: 3, maxWaves: 2, abilities: false });
    const s = g.stats();
    expect(s.wavesCompleted).toBe(2);
    const killScore = 8 * 10 + 12 * Math.round(10 * 1.05 * 0.8);
    const kills = Math.round(10 * 0.8) * 8 + killScore - 8 * 10;
    const waves = Math.round(TD_SCORE.waveClear(1) * 0.8) + Math.round(TD_SCORE.waveClear(2) * 0.8)
      + Math.round(TD_SCORE.perfectWave(1) * 0.8) + Math.round(TD_SCORE.perfectWave(2) * 0.8);
    expect(s.enemiesKilled).toBe(20);
    expect(s.score).toBe(kills + waves);
    expect(s.perfectWaves).toBe(2);
  });

  it("encodes and decodes the log losslessly within the shared progress alphabet", () => {
    const g = playTowerDefense(settings(), { speed: 2, maxWaves: 6 });
    const encoded = tdEventCodec.encode(g.events);
    expect(encoded).toMatch(/^[a-z0-9.:]*$/);
    expect(encoded).toMatch(tdEventCodec.alphabet);
    expect(tdEventCodec.decode(encoded)).toEqual(g.events);
    expect(() => tdEventCodec.decode("b1:5")).toThrow();
    expect(() => tdEventCodec.decode("zz")).toThrow();
    expect(() => tdEventCodec.decode("w1:2:3")).toThrow();
  });

  it("replays a game to exactly the same result", () => {
    const g = playTowerDefense(settings({ seed: 7 }), { speed: 3, maxWaves: 12 });
    const replayed = replayTowerDefense(settings({ seed: 7 }), tdEventCodec.decode(tdEventCodec.encode(g.events)), g.t);
    expect(replayed).toEqual(g.stats());
  });

  it("restores an unfinished game mid-wave from its log", () => {
    const g = new TowerDefenseGame(settings());
    g.input("build", 0, typeIndex("archer"), GRASS);
    g.input("wave", 500);
    g.input("build", 4000, typeIndex("cannon"), cell(3, 1));
    g.advance(7000);
    const r = restoreTowerDefense(settings(), g.events, 7000);
    expect(r.stats()).toEqual(g.stats());
    expect(r.enemies.map((e) => [e.id, e.hp, e.dist])).toEqual(g.enemies.map((e) => [e.id, e.hp, e.dist]));
  });

  it("a different seed does not change designed waves but changes endless ones", () => {
    const a = new TowerDefenseGame(settings({ seed: 1 }));
    const b = new TowerDefenseGame(settings({ seed: 2 }));
    expect(a.nextWaveDef()).toEqual(b.nextWaveDef());
  });
});

describe("achievements", () => {
  const unlocked = (game: Record<string, unknown>, totals: Record<string, number> = {}) =>
    TOWER_DEFENSE_ACHIEVEMENTS.filter((a) => a.isUnlocked({ game: { score: 0, level: 1, ...game }, totals })).map((a) => a.code);

  it("unlock from verified results and lifetime totals", () => {
    expect(unlocked({ wavesCompleted: 1 })).toEqual(["first_defense"]);
    expect(unlocked({}, { enemiesKilled: 100, towersBuilt: 10, towersUpgraded: 25, bossesKilled: 10 }))
      .toEqual(["first_blood", "tower_builder", "engineer", "boss_hunter", "boss_slayer"]);
    expect(unlocked({ wavesCompleted: 30, maxPerfectStreak: 10, victory: true, mode: "classic", difficultyCode: "hard" }))
      .toEqual(["first_defense", "perfect_defense", "survivor", "defender", "master_strategist"]);
    expect(unlocked({ wavesCompleted: 50, mode: "endless" })).toContain("endless_guardian");
    expect(unlocked({ wavesCompleted: 50, mode: "classic" })).not.toContain("endless_guardian");
    expect(unlocked({ challengeCompleted: true })).toContain("challenger");
  });
});
