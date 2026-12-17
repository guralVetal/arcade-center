import { describe, expect, it } from "vitest";
import {
  PB_BUMPERS,
  PB_COMBO,
  PB_EXTRA_BALL,
  PB_FLIPPER,
  PB_PHYSICS,
  PB_PLUNGER,
  PB_RULES,
  PB_SCORING,
  pbComboMultiplier,
} from "./config.js";
import { PinballGame, pbEventCodec, pbTicksAt, pbTickTime, replayPinball, type PinballSettings } from "./engine.js";
import { PB_MISSIONS, pbMissionTarget } from "./missions.js";
import { PB_BASE, PB_TABLES, PB_FLIPPER_PIVOTS } from "./tables.js";
import { closestOnSegment, dcos, dsin } from "./math.js";
import { playPinball } from "./autopilot.js";

const R = PB_PHYSICS.ballRadius;
const classic = (table = 1, seed = 42): PinballSettings => ({ seed, table, mode: "classic" });

/** Test access to engine internals that the UI never touches directly. */
interface Internals {
  action(base: number, x: number, y: number): void;
  award(base: number, x: number, y: number, withCombo: boolean): void;
  progress(kind: string, amount: number): void;
}
const internals = (g: PinballGame) => g as unknown as Internals;

/** Puts the ball in play at a position with a velocity (skipping the plunger). */
const place = (g: PinballGame, x: number, y: number, vx = 0, vy = 0) => {
  g.phase = "playing";
  Object.assign(g.ball, { x, y, px: x, py: y, vx, vy });
};

describe("deterministic math", () => {
  it("matches the platform sine / cosine closely", () => {
    for (let x = -10; x <= 10; x += 0.37) {
      expect(Math.abs(dsin(x) - Math.sin(x))).toBeLessThan(1e-9);
      expect(Math.abs(dcos(x) - Math.cos(x))).toBeLessThan(1e-9);
    }
  });

  it("maps ticks to game time and back", () => {
    for (let k = 0; k < 500; k++) expect(pbTicksAt(pbTickTime(k))).toBe(k);
    expect(pbTickTime(60)).toBe(1000);
  });
});

describe("ball physics", () => {
  it("falls under gravity and accelerates downwards", () => {
    const g = new PinballGame(classic());
    place(g, 300, 520);
    g.advance(250);
    const expectedV = PB_PHYSICS.gravity * 0.25;
    expect(g.ball.vy).toBeGreaterThan(expectedV * 0.95);
    expect(g.ball.vy).toBeLessThan(expectedV * 1.01);
    expect(g.ball.y - 520).toBeGreaterThan(0.5 * PB_PHYSICS.gravity * 0.25 * 0.25 * 0.9);
    expect(Math.abs(g.ball.vx)).toBeLessThan(1e-9);
  });

  it("bounces off a wall keeping most of its speed", () => {
    const g = new PinballGame(classic());
    place(g, 60, 520, -1200, 0);
    g.advance(100);
    expect(g.ball.vx).toBeGreaterThan(1200 * PB_PHYSICS.surfaces.wall.restitution * 0.95);
    expect(g.ball.vx).toBeLessThan(1200);
    expect(g.ball.x).toBeGreaterThanOrEqual(20 + R - 0.01);
  });

  it("caps the speed", () => {
    const g = new PinballGame(classic());
    place(g, 300, 520, 9000, -9000);
    g.advance(17);
    expect(Math.hypot(g.ball.vx, g.ball.vy)).toBeLessThanOrEqual(PB_PHYSICS.maxSpeed + 1e-6);
  });

  it("kicks the ball off a bumper and scores the hit once per contact", () => {
    const g = new PinballGame(classic(1));
    const bumper = g.bumpers.find((b) => b.type === "standard")!;
    place(g, bumper.x, bumper.y - bumper.r - R - 6, 0, 300);
    g.advance(50);
    expect(g.bumpersHit).toBe(1);
    expect(g.score).toBe(PB_SCORING.standardBumper);
    expect(g.ball.vy).toBeLessThan(-PB_BUMPERS.standard.kick * 0.8);
    // Still flying away: no further points without a new contact.
    g.advance(70);
    expect(g.bumpersHit).toBe(1);
  });

  it("gives the explosive bumper its strong kick and explosion only after the cooldown", () => {
    const g = new PinballGame(classic(1));
    const bumper = g.bumpers.find((b) => b.type === "explosive")!;
    place(g, bumper.x, bumper.y + bumper.r + R + 4, 0, -400);
    g.advance(60);
    expect(g.explosions).toBe(1);
    expect(g.score).toBe(PB_SCORING.explosiveBumper);
    expect(Math.hypot(g.ball.vx, g.ball.vy)).toBeGreaterThan(PB_BUMPERS.explosive.kick * 0.8);
    // Hit again immediately: still bounces, but recharging — no points.
    place(g, bumper.x, bumper.y + bumper.r + R + 4, 0, -400);
    g.advance(120);
    expect(g.explosions).toBe(1);
    expect(g.bumpersHit).toBe(1);
  });

  it("launches a ball resting on a flipper upwards when the flipper swings", () => {
    const g = new PinballGame(classic());
    const pivot = PB_FLIPPER_PIVOTS.left;
    const a = PB_FLIPPER.restAngle;
    const u = 0.65;
    const rf = PB_FLIPPER.pivotRadius + (PB_FLIPPER.tipRadius - PB_FLIPPER.pivotRadius) * u;
    const px = pivot.x + Math.cos(a) * PB_FLIPPER.length * u;
    const py = pivot.y + Math.sin(a) * PB_FLIPPER.length * u;
    place(g, px + Math.sin(a) * (rf + R + 0.5), py - Math.cos(a) * (rf + R + 0.5));
    g.input("leftDown", 0);
    g.advance(120);
    expect(g.flippers[0].angle).toBeCloseTo(PB_FLIPPER.upAngle, 5);
    expect(g.ball.vy).toBeLessThan(-900);
    expect(Math.hypot(g.ball.vx, g.ball.vy)).toBeLessThanOrEqual(PB_PHYSICS.maxSpeed + 1e-6);
  });

  it("moves flippers with acceleration (not a teleport) and lets them fall back", () => {
    const g = new PinballGame(classic());
    g.input("rightDown", 0);
    g.advance(17);
    const f = g.flippers[1];
    expect(f.angle).toBeLessThan(PB_FLIPPER.restAngle);
    expect(f.angle).toBeGreaterThan(PB_FLIPPER.upAngle);
    g.advance(200);
    expect(f.angle).toBe(PB_FLIPPER.upAngle);
    g.input("rightUp", 200);
    g.advance(217);
    expect(f.angle).toBeGreaterThan(PB_FLIPPER.upAngle);
    expect(f.angle).toBeLessThan(PB_FLIPPER.restAngle);
    g.advance(600);
    expect(f.angle).toBe(PB_FLIPPER.restAngle);
  });

  it("knocks down a drop target and completes the bank", () => {
    const g = new PinballGame(classic(1));
    const hit = (i: number, t: number) => {
      const s = g.dropTargets[i]!.seg;
      place(g, (s.a.x + s.b.x) / 2, s.a.y + 30, 0, -900);
      g.advance(t);
    };
    hit(0, 60);
    expect(g.dropTargets[0]!.down).toBe(true);
    expect(g.score).toBe(PB_SCORING.dropTarget);
    hit(1, 120);
    hit(2, 180);
    expect(g.targetGroups).toBe(1);
    expect(g.targetsHit).toBe(3);
    // 150 + 150×1 + 150×2 (combo ×2 from the 3rd action) + group 1000×2 + combo record 1000.
    expect(g.score).toBe(150 + 150 + 300 + 2000 + PB_SCORING.comboRecord);
    // The bank pops back up after the reset delay.
    place(g, 300, 300);
    g.advance(180 + (PB_RULES.dropResetTicks + 2) * (50 / 3));
    expect(g.dropTargets.every((d) => !d.down)).toBe(true);
  });

  it("rides a ramp with a strong shot and rolls back with a weak one", () => {
    const strong = new PinballGame(classic());
    const e = PB_BASE.ramps[0]!.path[0]!;
    const n = PB_BASE.ramps[0]!.path[1]!;
    const len = Math.hypot(n.x - e.x, n.y - e.y);
    const d = { x: (n.x - e.x) / len, y: (n.y - e.y) / len };
    place(strong, e.x - d.x * 12, e.y - d.y * 12, d.x * 1800, d.y * 1800);
    strong.advance(50);
    expect(strong.onRamp).not.toBeNull();
    while (strong.onRamp && strong.t < 3000) strong.advance(strong.t + 17);
    expect(strong.rampsCompleted).toBe(1);
    expect(strong.score).toBe(PB_SCORING.ramp);
    expect(strong.ball.vy).toBeGreaterThan(0);
    // Released at the end of the track into the left inlane, moving down.
    expect(strong.onRamp).toBeNull();

    const weak = new PinballGame(classic());
    place(weak, e.x - d.x * 12, e.y - d.y * 12, d.x * 500, d.y * 500);
    weak.advance(1500);
    expect(weak.rampsCompleted).toBe(0);
    expect(weak.onRamp).toBeNull();
    expect(weak.ball.y).toBeGreaterThan(e.y);
  });

  it("never tunnels through walls or sinks into round objects (fuzz)", () => {
    for (const table of PB_TABLES) {
      const g = new PinballGame(classic(table.id, 9));
      let seed = table.id * 7919;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (let trial = 0; trial < 60; trial++) {
        const ang = rnd() * Math.PI * 2;
        const speed = 600 + rnd() * 1700;
        place(g, 120 + rnd() * 320, 480 + rnd() * 120, Math.cos(ang) * speed, Math.sin(ang) * speed);
        g.onRamp = null;
        for (let k = 0; k < 90 && g.phase === "playing"; k++) {
          g.advance(g.t + 17);
          if (g.onRamp || g.phase !== "playing") break;
          const b = g.ball;
          expect(b.x).toBeGreaterThanOrEqual(20 + R - 1);
          if (b.y < 880) expect(b.x).toBeLessThanOrEqual(580 - R + 1);
          // Inside the top arc.
          if (b.y < 300) expect(Math.hypot(b.x - 300, b.y - 300)).toBeLessThanOrEqual(280 - R + 1);
          for (const bm of g.bumpers) expect(Math.hypot(b.x - bm.x, b.y - bm.y)).toBeGreaterThan(bm.r + R - 2.5);
          expect(Math.hypot(b.vx, b.vy)).toBeLessThanOrEqual(PB_PHYSICS.maxSpeed + 1e-6);
        }
      }
    }
  });
});

describe("table geometry", () => {
  it.each(PB_TABLES.map((t) => [t.name, t] as const))("%s leaves room for the ball around every round object", (_name, table) => {
    const circles: { x: number; y: number; r: number; tag: string }[] = [
      ...table.laneTargets.map((p, i) => ({ ...p, r: 10, tag: `lane${i}` })),
      { ...table.special, r: 11, tag: "special" },
      ...table.posts.map((p, i) => ({ ...p, tag: `post${i}` })),
    ];
    table.bumpers.forEach((b, i) => {
      const r = PB_BUMPERS[b.type].radius;
      const steps = b.move ? 8 : 0;
      for (let s = -steps; s <= steps; s++) {
        const f = steps ? s / steps : 0;
        circles.push({ x: b.x + (b.move?.dx ?? 0) * f, y: b.y + (b.move?.dy ?? 0) * f, r, tag: `bumper${i}` });
      }
    });
    const segments = [...PB_BASE.walls, ...table.dropTargets, ...table.standups];
    const minGap = 2 * R + 2;
    for (let i = 0; i < circles.length; i++) {
      const c = circles[i]!;
      for (let j = i + 1; j < circles.length; j++) {
        const o = circles[j]!;
        if (o.tag === c.tag) continue;
        expect(Math.hypot(c.x - o.x, c.y - o.y) - c.r - o.r, `${c.tag} ↔ ${o.tag}`).toBeGreaterThanOrEqual(minGap);
      }
      for (const s of segments) {
        const q = closestOnSegment(c.x, c.y, s.a.x, s.a.y, s.b.x, s.b.y);
        expect(Math.hypot(c.x - q.x, c.y - q.y) - c.r - (s.r ?? 0), `${c.tag} ↔ wall`).toBeGreaterThanOrEqual(minGap);
      }
    }
  });

  it("defines five themed tables with missions from the mission list", () => {
    expect(PB_TABLES.map((t) => t.name)).toEqual(["Neon City", "Space Adventure", "Wild West", "Cyber Arena", "Treasure Island"]);
    expect(PB_TABLES.map((t) => t.id)).toEqual([1, 2, 3, 4, 5]);
    for (const t of PB_TABLES) {
      expect(t.missions.every((m) => PB_MISSIONS[m])).toBe(true);
      expect(t.bumpers.map((b) => b.type)).toEqual(expect.arrayContaining(["standard", "super", "multiplier", "explosive", "moving"]));
    }
    expect(PB_TABLES[0]!.unlockLevel).toBe(1);
  });
});

describe("plunger, flippers and balls", () => {
  it("charges the plunger while held and launches with that power", () => {
    const g = new PinballGame(classic());
    expect(g.phase).toBe("ready");
    g.input("plungerDown", 0);
    g.advance(500);
    expect(g.plungerPower).toBeCloseTo(30 / PB_PLUNGER.fullPowerTicks, 5);
    expect(g.ball.y).toBeGreaterThan(PB_PLUNGER.restY);
    g.input("plungerUp", 500);
    expect(g.phase).toBe("playing");
    const nominal = PB_PLUNGER.minSpeed + (PB_PLUNGER.maxSpeed - PB_PLUNGER.minSpeed) * 0.5;
    expect(-g.ball.vy).toBeGreaterThanOrEqual(nominal * (1 - PB_PLUNGER.speedJitter));
    expect(-g.ball.vy).toBeLessThanOrEqual(nominal * (1 + PB_PLUNGER.speedJitter));
    expect(Math.abs(g.ball.vx)).toBeLessThanOrEqual(PB_PLUNGER.sideJitter);
    expect(g.ballSaveTicks).toBe(PB_RULES.ballSaveTicks);
  });

  it("does not launch while a ball is in play, and a weak launch falls back onto the plunger", () => {
    const g = new PinballGame(classic());
    g.input("plungerDown", 0);
    g.input("plungerUp", 10);
    // Minimum power: the ball doesn't clear the gate and comes back to the plunger.
    g.advance(3000);
    expect(g.phase).toBe("ready");
    expect(g.ballsLost).toBe(0);
    g.input("plungerDown", 3000);
    g.input("plungerUp", 4100);
    g.advance(4200);
    expect(g.phase).toBe("playing");
    const power = g.lastLaunchPower;
    g.input("plungerDown", 4200);
    g.input("plungerUp", 4300);
    expect(g.phase).toBe("playing");
    expect(g.lastLaunchPower).toBe(power);
    expect(g.ball.y).toBeLessThan(PB_PLUNGER.restY - 100);
  });

  it("records only real button changes and supports both flippers at once", () => {
    const g = new PinballGame(classic());
    expect(g.input("leftDown", 10)).toBe(true);
    expect(g.input("leftDown", 20)).toBe(false);
    expect(g.input("rightDown", 20)).toBe(true);
    g.advance(200);
    expect(g.flippers.every((f) => f.angle === PB_FLIPPER.upAngle)).toBe(true);
    expect(g.input("leftUp", 210)).toBe(true);
    expect(g.input("next", 220)).toBe(false);
    expect(g.events.map((e) => e.action)).toEqual(["leftDown", "rightDown", "leftUp"]);
    expect(g.flipperPresses).toBe(2);
  });

  it("loses balls, serves the next one and ends after the last", () => {
    const g = new PinballGame(classic());
    expect(g.balls).toBe(3);
    g.ballSaveTicks = 0;
    place(g, 280, 900, 0, 600);
    g.advance(100);
    expect(g.phase).toBe("ballLost");
    expect(g.balls).toBe(2);
    expect(g.ballsLost).toBe(1);
    expect(g.input("next", 120)).toBe(true);
    expect(g.phase).toBe("ready");
    expect(g.ballsPlayed).toBe(2);
    // The lost-ball pause also ends on its own.
    place(g, 280, 900, 0, 600);
    g.advance(300);
    expect(g.phase).toBe("ballLost");
    g.advance(300 + PB_RULES.ballLostTicks * (50 / 3) + 20);
    expect(g.phase).toBe("ready");
    place(g, 280, 900, 0, 600);
    g.advance(g.t + 200);
    expect(g.over).toBe(true);
    expect(g.endReason).toBe("balls");
    expect(g.stats()).toMatchObject({ ballsLost: 3, ballsPlayed: 3, over: true });
  });

  it("saves a ball that drains right after the launch", () => {
    const g = new PinballGame(classic());
    g.input("plungerDown", 0);
    g.input("plungerUp", 900);
    place(g, 280, 900, 0, 600);
    g.advance(1100);
    expect(g.ballSaves).toBe(1);
    expect(g.ballsLost).toBe(0);
    expect(g.phase).toBe("ready");
    // Only once per ball.
    g.input("plungerDown", 1100);
    g.input("plungerUp", 1900);
    place(g, 280, 900, 0, 600);
    g.advance(2100);
    expect(g.ballsLost).toBe(1);
  });

  it("awards extra balls by score, capped per game", () => {
    const g = new PinballGame(classic());
    internals(g).award(PB_EXTRA_BALL.scoreThresholds[0]!, 0, 0, false);
    expect(g.extraBalls).toBe(1);
    expect(g.balls).toBe(4);
    internals(g).award(10_000_000, 0, 0, false);
    expect(g.extraBalls).toBe(PB_EXTRA_BALL.maxPerGame);
    expect(g.balls).toBe(3 + PB_EXTRA_BALL.maxPerGame);
  });
});

describe("scoring, combo, missions and modes", () => {
  it("raises the combo multiplier at 3, 5, 8 and 12 actions and drops it after the window", () => {
    expect([1, 2, 3, 4, 5, 7, 8, 11, 12, 30].map(pbComboMultiplier)).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
    const g = new PinballGame(classic());
    for (let i = 0; i < 12; i++) internals(g).action(100, 0, 0);
    expect(g.combo).toBe(5);
    expect(g.maxCombo).toBe(5);
    expect(g.maxComboChain).toBe(12);
    // Points: 100+100+200+200+300+300+300+400×4+500 + combo records 4×1000.
    expect(g.score).toBe(100 + 100 + 200 + 200 + 300 + 300 + 300 + 400 * 4 + 500 + 4 * PB_SCORING.comboRecord);
    g.advance(pbTickTime(PB_COMBO.windowTicks + 2));
    expect(g.combo).toBe(1);
    const before = g.score;
    internals(g).action(100, 0, 0);
    expect(g.score - before).toBe(100);
  });

  it("applies Bonus X from the multiplier bumper and resets it with the ball", () => {
    const g = new PinballGame(classic(1));
    const bumper = g.bumpers.find((b) => b.type === "multiplier")!;
    for (let i = 0; i < PB_RULES.multiplierHitsPerStep; i++) {
      place(g, bumper.x, bumper.y + bumper.r + R + 3, 0, -300);
      g.advance(g.t + 300);
    }
    expect(g.bonusX).toBe(2);
    expect(g.maxBonusX).toBe(2);
    g.ballSaveTicks = 0;
    place(g, 280, 900, 0, 500);
    g.advance(g.t + 100);
    expect(g.bonusX).toBe(1);
  });

  it("completes missions in order, pays the bonus and starts the next one", () => {
    const g = new PinballGame(classic(1));
    expect(g.mission.code).toBe("bumper");
    const target = pbMissionTarget(PB_MISSIONS.bumper!, 1);
    internals(g).progress("bumpers", target - 1);
    expect(g.missionsCompleted).toBe(0);
    internals(g).progress("ramps", 5);
    expect(g.missionProgress).toBe(target - 1);
    internals(g).progress("bumpers", 1);
    expect(g.missionsCompleted).toBe(1);
    expect(g.score).toBe(PB_SCORING.mission);
    expect(g.mission.code).toBe("ramp");
    expect(g.missionProgress).toBe(0);
  });

  it("cycles missions in Classic with growing targets", () => {
    const g = new PinballGame(classic(1));
    for (const code of PB_TABLES[0]!.missions) {
      const def = PB_MISSIONS[code]!;
      if (def.kind === "combo") for (let i = 0; i < 12; i++) internals(g).action(10, 0, 0);
      else if (def.kind === "bonusX") { g.bonusX = def.target; internals(g).progress("bonusX", 0); }
      else internals(g).progress(def.kind, g.missionTarget);
    }
    expect(g.missionsCompleted).toBe(PB_TABLES[0]!.missions.length);
    expect(g.missionCycle).toBe(2);
    expect(g.stats().perfectTable).toBe(true);
    expect(g.missionTarget).toBe(PB_MISSIONS.bumper!.target * 2);
  });

  it("wins Mission Mode when every mission is done", () => {
    const g = new PinballGame({ seed: 1, table: 1, mode: "mission" });
    for (const code of PB_TABLES[0]!.missions) {
      const def = PB_MISSIONS[code]!;
      if (def.kind === "combo") for (let i = 0; i < 12; i++) internals(g).action(10, 0, 0);
      else if (def.kind === "bonusX") { g.bonusX = def.target; internals(g).progress("bonusX", 0); }
      else internals(g).progress(def.kind, def.target);
    }
    expect(g.over).toBe(true);
    expect(g.victory).toBe(true);
    expect(g.stats()).toMatchObject({ endReason: "missions", victory: true, perfectTable: true });
  });

  it("ends Time Attack on time, never runs out of balls and adds time per mission", () => {
    const g = new PinballGame({ seed: 3, table: 1, mode: "timeAttack" });
    expect(g.timeLeftMs).toBe(150_000);
    g.ballSaveTicks = 0;
    place(g, 280, 900, 0, 600);
    g.advance(200);
    expect(g.over).toBe(false);
    expect(g.phase).toBe("ballLost");
    internals(g).progress("bumpers", 100);
    expect(g.timeLeftMs).toBe(150_000 + 15_000 - g.t);
    g.advance(170_000);
    expect(g.over).toBe(true);
    expect(g.endReason).toBe("time");
    expect(g.stats().durationMs).toBeGreaterThanOrEqual(165_000);
    expect(g.stats().durationMs).toBeLessThan(165_100);
  });

  it("pausing is invisible to the simulation: one big advance equals many small ones", () => {
    const a = new PinballGame(classic(2, 5));
    const b = new PinballGame(classic(2, 5));
    for (const g of [a, b]) { g.input("plungerDown", 0); g.input("plungerUp", 1000); }
    a.advance(8000);
    for (let t = 1000; t <= 8000; t += 7) b.advance(t);
    expect(b.ball).toEqual(a.ball);
    expect(b.stats()).toEqual(a.stats());
  });
});

describe("replay", () => {
  it("encodes the input log and replays a whole game to identical numbers", () => {
    for (const table of [1, 3, 5]) {
      const g = playPinball(classic(table, 1234 + table));
      expect(g.over).toBe(true);
      const stats = g.stats();
      expect(stats.bumpersHit).toBeGreaterThan(0);
      const decoded = pbEventCodec.decode(pbEventCodec.encode(g.events));
      expect(decoded).toEqual(g.events);
      expect(replayPinball(g.settings, decoded, stats.durationMs)).toEqual(stats);
    }
  });

  it("plays a different game for every server seed with the same inputs", () => {
    const g = playPinball(classic(1, 600));
    const other = replayPinball({ ...g.settings, seed: 601 }, g.events, g.stats().durationMs);
    expect(other).not.toEqual(g.stats());
  });

  it("autopilot games end — the ball never stays stuck", () => {
    for (const table of PB_TABLES) {
      const g = playPinball(classic(table.id, 77), { missRate: 0.3 });
      expect(g.over).toBe(true);
      expect(g.stats().nudges).toBeLessThan(10);
    }
  });

  it("rejects an unknown mode", () => {
    expect(() => new PinballGame({ seed: 1, table: 1, mode: "zen" as never })).toThrow();
  });
});
