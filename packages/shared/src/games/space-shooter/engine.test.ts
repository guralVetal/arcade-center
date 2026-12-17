import { describe, it, expect } from "vitest";
import {
  SPACE_HEIGHT,
  SPACE_PLAYER,
  SPACE_SCORING,
  SPACE_WEAPONS,
  SPACE_WIDTH,
  SpaceShooterGame,
  replaySpaceShooter,
  spaceComboMultiplier,
  spaceEventCodec,
  spaceLevelForWave,
  spaceMoveFor,
  spaceTickTime,
  spaceTicksAt,
  type SpaceAsteroid,
  type SpaceShooterSettings,
} from "./engine.js";
import { SPACE_SHOOTER_ACHIEVEMENTS, spaceWeaponCount } from "./achievements.js";

const settings = (o: Partial<SpaceShooterSettings> = {}): SpaceShooterSettings => ({
  seed: 1234, difficulty: 1, mode: "classic", progression: "manual", ...o,
});
/** Runs `n` ticks. */
const ticks = (g: SpaceShooterGame, n: number) => g.advance(spaceTickTime(g.tick + n));
/** Removes everything random from the field (keeps the player). */
const clearField = (g: SpaceShooterGame) => {
  g.asteroids.length = 0;
  g.enemies.length = 0;
  g.enemyBullets.length = 0;
  g.pickups.length = 0;
  g.hazards.length = 0;
  // Nothing else spawns during the test.
  (g as unknown as { plan: unknown[]; planIdx: number }).plan = [];
  (g as unknown as { planIdx: number }).planIdx = 0;
  g.phase = "boss"; // no director activity (and no boss present)
};
const asteroidAt = (g: SpaceShooterGame, x: number, y: number, type: SpaceAsteroid["type"] = "small", hp = 1): SpaceAsteroid => {
  const a: SpaceAsteroid = {
    cat: "asteroid", id: 9000 + g.asteroids.length, type, x, y, px: x, py: y, vx: 0, vy: 0, r: type === "small" ? 12 : 33,
    hp, maxHp: hp, armor: 0, flash: 0, dead: false, rot: 0, spin: 0, variant: 0,
  };
  g.asteroids.push(a);
  return a;
};

/**
 * A simple autopilot: always fires, dodges the closest threat in front of the ship and otherwise
 * follows the lowest enemy. Plays real games to exercise the whole engine.
 */
export function playBot(g: SpaceShooterGame, maxMs: number, decisionMs = 100, dodge = true) {
  let t = 0;
  g.input("fireOn", 0);
  while (!g.over && t < maxMs) {
    t += decisionMs;
    g.advance(t);
    if (g.over) break;
    const p = g.player;
    let dx = 0;
    let dy = 0;
    const threats = [...g.enemyBullets, ...g.asteroids, ...g.enemies]
      .filter((o) => o.y < p.y + 20 && o.y > p.y - 160 && Math.abs(o.x - p.x) < 60);
    if (dodge && threats.length > 0) {
      const avg = threats.reduce((s, o) => s + o.x, 0) / threats.length;
      dx = avg >= p.x ? -1 : 1;
      if (p.x < 40) dx = 1;
      if (p.x > SPACE_WIDTH - 40) dx = -1;
      dy = p.y < SPACE_HEIGHT - 60 ? 1 : 0;
    } else {
      const target = g.boss ?? [...g.enemies].sort((a, b) => b.y - a.y)[0] ?? g.pickups[0];
      if (target && Math.abs(target.x - p.x) > 12) dx = target.x > p.x ? 1 : -1;
      if (g.pickups[0] && g.pickups[0].y > p.y - 120) dy = g.pickups[0].y > p.y ? 1 : -1;
    }
    g.input(spaceMoveFor(dx, dy), t);
    if (g.player.weapons.missile > 0 && g.player.weapon !== "missile" && (t / decisionMs) % 50 === 0) g.input("nextWeapon", t);
    if (g.boss && g.player.bombs > 0 && g.boss.hp < g.boss.maxHp * 0.5) g.input("bomb", t);
  }
  return g;
}

describe("clock", () => {
  it("runs exactly 60 ticks per second of game time", () => {
    expect(spaceTickTime(60)).toBe(1000);
    expect(spaceTicksAt(1000)).toBe(60);
    expect(spaceTicksAt(999)).toBe(59);
    const g = new SpaceShooterGame(settings());
    g.advance(2000);
    expect(g.tick).toBe(120);
    expect(g.t).toBe(2000);
  });
});

describe("start", () => {
  it("starts with 3 lives, 100 health, the laser and wave 1", () => {
    const g = new SpaceShooterGame(settings());
    expect(g.player).toMatchObject({ lives: 3, health: 100, weapon: "laser", bombs: 1 });
    expect(g.player.weapons).toEqual({ laser: 1, double: 0, triple: 0, spread: 0, plasma: 0, missile: 0, beam: 0 });
    expect(g.wave).toBe(1);
    expect(g.phase).toBe("wave");
    expect(g.player.y).toBeGreaterThan(SPACE_HEIGHT * 0.8);
  });

  it("rejects unavailable modes", () => {
    expect(() => new SpaceShooterGame(settings({ mode: "bossRush" }))).toThrow();
  });
});

describe("movement", () => {
  it("accelerates smoothly up to the max speed and stays inside the field", () => {
    const g = new SpaceShooterGame(settings());
    clearField(g);
    g.input("right", 0);
    ticks(g, 1);
    expect(g.player.vx).toBeGreaterThan(0);
    expect(g.player.vx).toBeLessThan(SPACE_PLAYER.speed);
    ticks(g, 30);
    expect(g.player.vx).toBeCloseTo(SPACE_PLAYER.speed, 1);
    ticks(g, 200);
    expect(g.player.x).toBe(SPACE_WIDTH - SPACE_PLAYER.radius);
    g.input("upLeft", g.t);
    ticks(g, 400);
    expect(g.player.x).toBe(SPACE_PLAYER.radius);
    expect(g.player.y).toBe(SPACE_PLAYER.minY);
    g.input("down", g.t);
    ticks(g, 400);
    expect(g.player.y).toBe(SPACE_HEIGHT - SPACE_PLAYER.radius - 6);
  });

  it("maps key intents to the 8 directions", () => {
    expect(spaceMoveFor(0, 0)).toBe("stop");
    expect(spaceMoveFor(1, -1)).toBe("upRight");
    expect(spaceMoveFor(-3, 0)).toBe("left");
    expect(spaceMoveFor(0, 2)).toBe("down");
  });

  it("records only inputs that change something", () => {
    const g = new SpaceShooterGame(settings());
    expect(g.input("left", 10)).toBe(true);
    expect(g.input("left", 20)).toBe(false);
    expect(g.input("fireOn", 20)).toBe(true);
    expect(g.input("fireOn", 30)).toBe(false);
    expect(g.input("nextWeapon", 30)).toBe(false); // only one weapon
    expect(g.events.map((e) => e.action)).toEqual(["left", "fireOn"]);
  });
});

describe("shooting", () => {
  it("fires while the trigger is held, with a cooldown, and moves and shoots at once", () => {
    const g = new SpaceShooterGame(settings());
    clearField(g);
    g.input("fireOn", 0);
    g.input("left", 0);
    ticks(g, 1);
    expect(g.bullets).toHaveLength(1);
    ticks(g, 5);
    expect(g.bullets).toHaveLength(1);
    ticks(g, 7);
    expect(g.bullets).toHaveLength(2);
    expect(g.player.vx).toBeLessThan(0);
    g.input("fireOff", g.t);
    const n = g.bullets.length;
    ticks(g, 30);
    expect(g.bullets.length).toBeLessThanOrEqual(n);
    expect(g.stats().shotsFired).toBe(2);
  });

  it("destroys an asteroid hit by a laser and scores its points", () => {
    const g = new SpaceShooterGame(settings({ seed: 7 }));
    clearField(g);
    asteroidAt(g, g.player.x, g.player.y - 150);
    g.input("fireOn", 0);
    ticks(g, 30);
    expect(g.asteroidsDestroyed).toBe(1);
    expect(g.score).toBeGreaterThanOrEqual(10);
    expect(g.stats().scoreBreakdown.killPoints).toBe(10);
  });

  it("removes projectiles that leave the field", () => {
    const g = new SpaceShooterGame(settings());
    clearField(g);
    g.input("fireOn", 0);
    ticks(g, 1);
    g.input("fireOff", g.t);
    ticks(g, 120);
    expect(g.bullets).toHaveLength(0);
  });

  it("every weapon fires its own pattern", () => {
    const counts: Record<string, number> = {};
    for (const w of SPACE_WEAPONS) {
      const g = new SpaceShooterGame(settings());
      clearField(g);
      g.player.weapons[w] = 1;
      g.player.weapon = w;
      g.input("fireOn", 0);
      ticks(g, w === "beam" ? 30 : 1);
      counts[w] = w === "beam" ? Number(g.player.beamOn) : g.bullets.length;
    }
    expect(counts).toEqual({ laser: 1, double: 2, triple: 3, spread: 5, plasma: 1, missile: 2, beam: 1 });
  });

  it("the energy beam damages everything in its column after charging", () => {
    const g = new SpaceShooterGame(settings());
    clearField(g);
    g.player.weapons.beam = 1;
    g.player.weapon = "beam";
    const a = asteroidAt(g, g.player.x, 300, "large", 3);
    const b = asteroidAt(g, g.player.x + 4, 250, "large", 3);
    g.input("fireOn", 0);
    ticks(g, 17);
    expect(a.hp).toBe(3);
    ticks(g, 40);
    expect(a.dead && b.dead).toBe(true);
  });
});

describe("damage, lives and shield", () => {
  it("a collision costs health once and grants short invulnerability", () => {
    const g = new SpaceShooterGame(settings({ difficulty: 3 }));
    clearField(g);
    g.player.invuln = 0;
    asteroidAt(g, g.player.x, g.player.y, "small");
    ticks(g, 1);
    expect(g.player.health).toBe(100 - 15);
    expect(g.player.invuln).toBeGreaterThan(0);
    asteroidAt(g, g.player.x, g.player.y, "small");
    ticks(g, 1);
    expect(g.player.health).toBe(85);
    expect(g.hitsTaken).toBe(1);
  });

  it("losing all health costs a life and respawns; no lives left ends the game", () => {
    const g = new SpaceShooterGame(settings({ difficulty: 3 }));
    clearField(g);
    for (let life = 3; life >= 1; life--) {
      g.player.invuln = 0;
      g.player.health = 10;
      asteroidAt(g, g.player.x, g.player.y, "large");
      ticks(g, 1);
      if (life > 1) {
        expect(g.player.lives).toBe(life - 1);
        expect(g.player.health).toBe(100);
        expect(g.player.invuln).toBe(SPACE_PLAYER.respawnInvulnTicks);
        expect(g.player.x).toBe(SPACE_WIDTH / 2);
      }
    }
    expect(g.over).toBe(true);
    expect(g.stats()).toMatchObject({ livesLost: 3, over: true });
    // A finished game takes no more input and doesn't advance.
    expect(g.input("left", g.t + 100)).toBe(false);
    const t = g.t;
    g.advance(t + 5000);
    expect(g.t).toBe(t);
  });

  it("the shield absorbs hits and destroys what it rams", () => {
    const g = new SpaceShooterGame(settings());
    clearField(g);
    g.player.invuln = 0;
    g.player.shieldTicks = 100;
    asteroidAt(g, g.player.x, g.player.y, "medium", 99);
    ticks(g, 1);
    expect(g.player.health).toBe(100);
    expect(g.asteroidsDestroyed).toBe(1);
  });
});

describe("bonuses", () => {
  const pickup = (g: SpaceShooterGame, type: SpaceShooterGame["pickups"][number]["type"], weapon: SpaceShooterGame["pickups"][number]["weapon"] = null) => {
    g.pickups.push({ id: 1, x: g.player.x, y: g.player.y, px: 0, py: 0, type, weapon, age: 0, dead: false });
    ticks(g, 1);
  };

  it("weapon upgrade unlocks/levels a weapon, switching cycles unlocked weapons", () => {
    const g = new SpaceShooterGame(settings());
    clearField(g);
    pickup(g, "weapon", "spread");
    expect(g.player.weapon).toBe("spread");
    expect(g.player.weapons.spread).toBe(1);
    pickup(g, "weapon", "spread");
    expect(g.player.weapons.spread).toBe(2);
    expect(g.input("nextWeapon", g.t)).toBe(true);
    expect(g.player.weapon).toBe("laser");
    expect(g.input("prevWeapon", g.t)).toBe(true);
    expect(g.player.weapon).toBe("spread");
    expect(g.bonusesCollected).toBe(2);
  });

  it("timed bonuses, health, life and bomb charges", () => {
    const g = new SpaceShooterGame(settings());
    clearField(g);
    g.player.health = 50;
    pickup(g, "health");
    expect(g.player.health).toBe(85);
    pickup(g, "shield");
    expect(g.player.shieldTicks).toBeGreaterThan(400);
    pickup(g, "rapid");
    pickup(g, "speed");
    pickup(g, "life");
    expect(g.player.lives).toBe(4);
    pickup(g, "bomb");
    expect(g.player.bombs).toBe(2);
    const before = g.score;
    pickup(g, "score");
    expect(g.score).toBe(before + 250);
  });

  it("a bomb destroys every regular enemy on screen", () => {
    const g = new SpaceShooterGame(settings());
    clearField(g);
    asteroidAt(g, 100, 100, "small");
    asteroidAt(g, 300, 200, "small");
    expect(g.input("bomb", 10)).toBe(true);
    expect(g.asteroids).toHaveLength(0);
    expect(g.asteroidsDestroyed).toBe(2);
    expect(g.player.bombs).toBe(0);
    expect(g.input("bomb", 20)).toBe(false);
  });
});

describe("combo and scoring", () => {
  it("raises the multiplier every 8 kills, up to ×5", () => {
    expect([0, 7, 8, 16, 24, 32, 100].map(spaceComboMultiplier)).toEqual([1, 1, 2, 3, 4, 5, 5]);
  });

  it("a hit resets the combo", () => {
    const g = new SpaceShooterGame(settings());
    clearField(g);
    g.comboKills = 20;
    g.player.invuln = 0;
    asteroidAt(g, g.player.x, g.player.y);
    ticks(g, 1);
    expect(g.comboKills).toBe(0);
    expect(g.comboMultiplier).toBe(1);
  });
});

describe("waves, difficulty and bosses", () => {
  it("completes a wave once its enemies are gone, then starts the next one", () => {
    const g = new SpaceShooterGame(settings());
    const internal = g as unknown as { planIdx: number; plan: unknown[] };
    internal.planIdx = internal.plan.length;
    g.enemies.length = 0;
    ticks(g, 1);
    expect(g.phase).toBe("cleared");
    expect(g.wavesCompleted).toBe(1);
    expect(g.score).toBe(SPACE_SCORING.wavePoints + SPACE_SCORING.perfectWavePoints);
    expect(g.banner?.text).toBe("Wave Completed");
    ticks(g, 160);
    expect(g.wave).toBe(2);
    expect(g.phase).toBe("wave");
  });

  it("brings a boss after wave 5 and scores 1000 × level for it; progressive raises the level", () => {
    const g = new SpaceShooterGame(settings({ difficulty: 2, progression: "progressive" }));
    const internal = g as unknown as { planIdx: number; plan: unknown[] };
    for (let w = 1; w <= 5; w++) {
      internal.planIdx = internal.plan.length;
      g.enemies.length = 0;
      ticks(g, 1);
      expect(g.phase).toBe("cleared");
      ticks(g, 160);
    }
    expect(g.phase).toBe("bossWarning");
    ticks(g, 160);
    expect(g.phase).toBe("boss");
    expect(g.boss?.type).toBe("cruiser");
    ticks(g, 200);
    expect(g.boss?.entering).toBe(false);
    const before = g.score;
    g.boss!.hp = 0.1;
    g.player.invuln = 999;
    g.player.x = g.boss!.x;
    g.player.y = SPACE_PLAYER.minY;
    g.input("fireOn", g.t);
    ticks(g, 30);
    expect(g.bossesDefeated).toBe(1);
    expect(g.score - before).toBeGreaterThanOrEqual(2000);
    expect(g.phase).toBe("bossDefeated");
    ticks(g, 250);
    expect(g.wave).toBe(6);
    expect(g.level).toBe(3);
    expect(g.stats().level).toBe(3);
  });

  it("manual mode keeps the level; progressive caps at 5", () => {
    expect(spaceLevelForWave(2, 30, "manual")).toBe(2);
    expect(spaceLevelForWave(2, 6, "progressive")).toBe(3);
    expect(spaceLevelForWave(4, 30, "progressive")).toBe(5);
  });

  it("later waves bring more enemies", () => {
    const g = new SpaceShooterGame(settings({ difficulty: 3 }));
    const plan = (n: number) => {
      (g as unknown as { buildPlan(n: number): void }).buildPlan(n);
      return (g as unknown as { plan: { kind: string; count: number }[] }).plan
        .filter((e) => e.kind !== "asteroid").reduce((s, e) => s + e.count, 0);
    };
    expect(plan(10)).toBeGreaterThan(plan(1));
  });

  it("survival ramps up in stages without wave breaks", () => {
    const g = new SpaceShooterGame(settings({ mode: "survival", difficulty: 1, progression: "manual" }));
    expect(g.settings.progression).toBe("progressive");
    g.player.invuln = 1e9;
    g.advance(85_000);
    expect(g.wave).toBe(3);
    expect(g.level).toBe(2);
    expect(g.stats().scoreBreakdown.survivalPoints).toBeGreaterThan(0);
  });
});

describe("replay", () => {
  it("encodes and decodes the input log", () => {
    const g = new SpaceShooterGame(settings());
    g.input("left", 5);
    g.input("fireOn", 5);
    g.input("upRight", 900);
    g.input("fireOff", 1500);
    const encoded = spaceEventCodec.encode(g.events);
    expect(spaceEventCodec.decode(encoded)).toEqual(g.events);
    expect(spaceEventCodec.alphabet.test(encoded)).toBe(true);
  });

  it("replaying a bot game reproduces it exactly", () => {
    for (const [seed, difficulty, mode] of [[12, 2, "classic"], [99, 3, "classic"], [8, 1, "survival"]] as const) {
      const g = playBot(new SpaceShooterGame(settings({ seed, difficulty, mode })), 30 * 60_000, 100, false);
      const s = g.stats();
      expect(s.over).toBe(true);
      expect(s.enemiesDestroyed + s.asteroidsDestroyed).toBeGreaterThan(0);
      const events = spaceEventCodec.decode(spaceEventCodec.encode(g.events));
      expect(replaySpaceShooter(g.settings, events, s.durationMs)).toEqual(s);
    }
  });

  it("a different seed is a different game", () => {
    const a = playBot(new SpaceShooterGame(settings({ seed: 1, difficulty: 3 })), 60_000).stats();
    const b = playBot(new SpaceShooterGame(settings({ seed: 2, difficulty: 3 })), 60_000).stats();
    expect(a).not.toEqual(b);
  });

  it("a replay cut short is not finished", () => {
    const g = playBot(new SpaceShooterGame(settings({ seed: 3, difficulty: 4 })), 30 * 60_000, 100, false);
    const s = g.stats();
    expect(replaySpaceShooter(g.settings, g.events, s.durationMs - 1000).over).toBe(false);
  });

  it("replays a long game quickly (server cost)", () => {
    const g = new SpaceShooterGame(settings({ seed: 21, difficulty: 5, mode: "survival" }));
    g.player.invuln = Number.MAX_SAFE_INTEGER; // immortal: a 10-minute crowded game
    playBot(g, 10 * 60_000);
    // Same work as `replaySpaceShooter`, with the same immortal player.
    const started = performance.now();
    const replay = new SpaceShooterGame(g.settings);
    replay.player.invuln = Number.MAX_SAFE_INTEGER;
    for (const e of g.events) replay.input(e.action, e.t);
    replay.advance(g.t);
    const elapsed = performance.now() - started;
    expect(replay.stats()).toEqual(g.stats());
    expect(replay.stats().durationMs).toBe(10 * 60_000);
    expect(replay.stats().enemiesDestroyed).toBeGreaterThan(40); // the bot chases targets across the wide field
    expect(elapsed).toBeLessThan(3000);
  });
});

describe("achievements", () => {
  const ctx = (game: Record<string, unknown>, totals: Record<string, number> = {}) => ({ game: { score: 0, level: 1, ...game }, totals });
  const unlocked = (game: Record<string, unknown>, totals?: Record<string, number>) =>
    SPACE_SHOOTER_ACHIEVEMENTS.filter((a) => a.isUnlocked(ctx(game, totals))).map((a) => a.code);

  it("unlock from the game and lifetime totals", () => {
    expect(unlocked({ enemiesDestroyed: 1 })).toEqual(["first_kill"]);
    expect(unlocked({}, { asteroidsDestroyed: 100, aliensDestroyed: 100, bossesDefeated: 10 }))
      .toEqual(["asteroid_hunter", "alien_hunter", "boss_slayer", "boss_destroyer"]);
    expect(unlocked({ maxWave: 25, perfectWaves: 5, maxCombo: 5, score: 50_000 }))
      .toEqual(["survival_expert", "space_legend", "perfect_pilot", "combo_master", "galactic_hero"]);
    expect(unlocked({}, { weaponsMask: 0b1111111 })).toEqual(["weapon_master"]);
    expect(unlocked({}, { weaponsMask: 0b0111111 })).toEqual([]);
  });

  it("counts used weapons from the bit mask", () => {
    expect(spaceWeaponCount(0)).toBe(0);
    expect(spaceWeaponCount(0b1010011)).toBe(4);
    const wm = SPACE_SHOOTER_ACHIEVEMENTS.find((a) => a.code === "weapon_master")!;
    expect(wm.progress!({ weaponsMask: 0b111 })).toEqual({ current: 3, target: 7 });
  });
});
