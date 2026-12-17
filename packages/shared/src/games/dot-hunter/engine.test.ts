import { describe, expect, it } from "vitest";
import {
  DH_COLS,
  DH_DIFFICULTIES,
  DH_GHOSTS,
  DH_HOUSE_EXIT,
  DH_HOUSE_Y,
  DH_LEVELS,
  DH_LEVEL_COUNT,
  DH_MAZES,
  DH_MAZE_IDS,
  DH_ROWS,
  DH_SCORING,
  DH_TILE,
  DH_TIMING,
  DotHunterGame,
  msToTicks,
  parsePmMaze,
  dhCellType,
  dhChaseTarget,
  dhChooseDir,
  dhDifficulty,
  dhDistance,
  dhDistanceTable,
  dhEventCodec,
  dhGhostExits,
  dhGhostTarget,
  dhIndex,
  dhLevel,
  dhShortestPath,
  dhSnapTarget,
  dhTileOf,
  dhWalkable,
  replayDotHunter,
  validatePmMaze,
  type DhActor,
  type DhAiContext,
  type DhDir,
  type DhGhost,
} from "./engine.js";
import { dhPlayWithAutopilot } from "./autopilot.js";
import { createRng } from "../cube-lines/engine.js";

const T = DH_TILE;
const H = T / 2;
const centre = (col: number, row: number) => ({ x: col * T + H, y: row * T + H });

const newGame = (difficulty = 2, seed = 7) => new DotHunterGame({ seed, difficulty, mode: "classic" });
/** A game that is already running (Ready dismissed). */
const running = (difficulty = 2, seed = 7) => {
  const g = newGame(difficulty, seed);
  g.input("start", 0);
  return g;
};
const place = (a: DhActor, col: number, row: number, dir: DhDir) => {
  Object.assign(a, centre(col, row));
  a.px = a.x;
  a.py = a.y;
  a.dir = dir;
  a.moving = true;
};
/** Keeps every ghost resting in the house so a test can drive the player alone. */
const parkGhosts = (g: DotHunterGame) => {
  for (const gh of g.ghosts) {
    gh.state = "respawning";
    gh.stateTicks = 1e9;
    gh.frightened = false;
    gh.x = 14 * T;
    gh.y = DH_HOUSE_Y;
  }
};
const wait = (g: DotHunterGame, ms: number) => g.advance(g.t + ms);
const onLane = (a: DhActor) => (a.x - H) % T === 0 || (a.y - H) % T === 0;

describe("mazes", () => {
  it.each(DH_MAZE_IDS)("%s is 28×31, symmetric, has every spawn and no unreachable cell or dead end", (id) => {
    expect(validatePmMaze(DH_MAZES[id].rows)).toEqual([]);
    const maze = parsePmMaze(id);
    expect(maze.cols).toBe(28);
    expect(maze.rows).toBe(31);
    expect(maze.pellets).toHaveLength(4);
    expect(maze.dotCount).toBeGreaterThan(200);
    expect(dhCellType(maze, maze.playerSpawn.col, maze.playerSpawn.row)).toBe("playerSpawn");
    expect(dhCellType(maze, DH_HOUSE_EXIT.col, DH_HOUSE_EXIT.row)).toBe("ghostSpawn");
    expect(dhCellType(maze, maze.bonusSpawn.col, maze.bonusSpawn.row)).toBe("bonusSpawn");
    expect(dhCellType(maze, 13, 12)).toBe("ghostDoor");
    expect(dhCellType(maze, 13, 13)).toBe("ghostHouse");
    expect(dhCellType(maze, 0, 14)).toBe("tunnel");
    expect(dhCellType(maze, maze.pellets[0]!.col, maze.pellets[0]!.row)).toBe("powerPellet");
  });

  it.each(DH_MAZE_IDS)("every dot and pellet of %s is reachable from the player spawn", (id) => {
    const maze = parsePmMaze(id);
    const table = dhDistanceTable(maze);
    for (let row = 0; row < DH_ROWS; row++) {
      for (let col = 0; col < DH_COLS; col++) {
        if (maze.items[dhIndex(col, row)]! > 0) {
          expect(dhDistance(table, maze.playerSpawn, { col, row })).toBeLessThan(DH_COLS * DH_ROWS);
        }
      }
    }
    expect(dhDistance(table, maze.playerSpawn, maze.bonusSpawn)).toBeLessThan(100);
    expect(dhDistance(table, maze.playerSpawn, DH_HOUSE_EXIT)).toBeLessThan(100);
  });

  it("rejects broken layouts", () => {
    const rows = [...DH_MAZES.circuit.rows];
    expect(validatePmMaze(rows.slice(1))[0]).toMatch(/31 rows/);
    // Wall off a corridor cell completely → dead ends / unreachable cells.
    const broken = rows.map((r, i) => (i === 1 ? `#.#${r.slice(3)}` : r));
    expect(validatePmMaze(broken).join(" ")).toMatch(/dead end|unreachable|symmetric/);
    expect(validatePmMaze(rows.map((r) => r.replace("P", " "))).join(" ")).toMatch(/exactly one "P"/);
  });
});

describe("pathfinding (BFS)", () => {
  const maze = parsePmMaze("circuit");
  const table = dhDistanceTable(maze);

  it("finds shortest paths that only use corridors and adjacent steps", () => {
    const from = maze.playerSpawn;
    const to = { col: 1, row: 1 };
    const path = dhShortestPath(maze, from, to);
    expect(path[0]).toEqual(from);
    expect(path.at(-1)).toEqual(to);
    expect(path).toHaveLength(dhDistance(table, from, to) + 1);
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1]!;
      const b = path[i]!;
      const dc = Math.min(Math.abs(a.col - b.col), DH_COLS - Math.abs(a.col - b.col));
      expect(dc + Math.abs(a.row - b.row)).toBe(1);
      expect(dhWalkable(maze, b.col, b.row)).toBe(true);
    }
  });

  it("is symmetric and goes through the tunnel", () => {
    expect(dhDistance(table, { col: 0, row: 14 }, { col: 27, row: 14 })).toBe(1);
    expect(dhDistance(table, { col: 3, row: 14 }, { col: 24, row: 14 })).toBe(7);
    const a = { col: 1, row: 29 };
    const b = { col: 26, row: 1 };
    expect(dhDistance(table, a, b)).toBe(dhDistance(table, b, a));
  });

  it("snaps targets in walls or off the board to the nearest corridor", () => {
    const snapped = dhSnapTarget(table, { col: 40, row: -5 });
    expect(snapped).toBe(table.node[dhIndex(26, 1)]);
    expect(dhSnapTarget(table, { col: 0, row: 0 })).toBe(table.node[dhIndex(1, 1)]);
  });
});

describe("ghost AI", () => {
  const maze = parsePmMaze("circuit");
  const table = dhDistanceTable(maze);
  const ctx = (over: Partial<DhAiContext> = {}): DhAiContext => ({
    table, pac: { col: 13, row: 23 }, pacDir: "left", blaze: { col: 13, row: 11 }, mode: "chase",
    difficulty: dhDifficulty(2), cruise: false, ...over,
  });
  const [blaze, vexa, jinx, drift] = DH_GHOSTS;

  it("gives every ghost its own chase target", () => {
    expect(dhChaseTarget(blaze!, { col: 1, row: 1 }, ctx())).toEqual({ col: 13, row: 23 });
    // Ambusher: four tiles ahead of the player's facing.
    expect(dhChaseTarget(vexa!, { col: 1, row: 1 }, ctx())).toEqual({ col: 9, row: 23 });
    expect(dhChaseTarget(vexa!, { col: 1, row: 1 }, ctx({ pacDir: "up" }))).toEqual({ col: 13, row: 19 });
    expect(dhChaseTarget(vexa!, { col: 1, row: 1 }, ctx({ difficulty: dhDifficulty(1) }))).toEqual({ col: 11, row: 23 });
    // Flanker: pivot two ahead (11,23); vector from Blaze (13,11) doubled → (9,35).
    expect(dhChaseTarget(jinx!, { col: 1, row: 1 }, ctx())).toEqual({ col: 9, row: 35 });
    // Wanderer: far → chases, close → retreats to its corner.
    expect(dhChaseTarget(drift!, { col: 1, row: 1 }, ctx())).toEqual({ col: 13, row: 23 });
    expect(dhChaseTarget(drift!, { col: 12, row: 23 }, ctx())).toEqual(drift!.corner);
  });

  it("scatters to its own corner, except a cruising chaser", () => {
    const corners = DH_GHOSTS.map((g) => dhGhostTarget(g, { col: 13, row: 11 }, ctx({ mode: "scatter" })));
    expect(new Set(corners).size).toBe(4);
    expect(corners[0]).toBe(table.node[dhIndex(26, 1)]);
    expect(dhGhostTarget(blaze!, { col: 13, row: 11 }, ctx({ mode: "scatter", cruise: true }))).toBe(table.node[dhIndex(13, 23)]);
  });

  it("takes the exit with the shortest path and never reverses at a junction", () => {
    const rnd = createRng(1);
    // At (6,1)... heading right towards a target down the left side: must not go back left.
    const exits = dhGhostExits(maze, { col: 4, row: 1 }, "right");
    expect(exits).not.toContain("left");
    const target = table.node[dhIndex(4, 4)]!;
    expect(dhChooseDir(maze, table, { col: 4, row: 1 }, "right", target, { rnd, randomChance: 0 })).toBe("down");
    // Reversing is forbidden even when the target is straight behind.
    const behind = table.node[dhIndex(1, 1)]!;
    expect(dhChooseDir(maze, table, { col: 4, row: 1 }, "right", behind, { rnd, randomChance: 0 })).not.toBe("left");
    // Frightened: run away from the player.
    const pac = table.node[dhIndex(4, 4)]!;
    expect(dhChooseDir(maze, table, { col: 4, row: 1 }, "right", -1, { rnd, randomChance: 0, fleeFrom: pac })).toBe("right");
  });
});

describe("player movement", () => {
  it("keeps moving in the chosen direction, on the lane, and stops at a wall", () => {
    const g = running();
    parkGhosts(g);
    const start = { ...g.player };
    wait(g, 300);
    expect(g.player.x).toBeLessThan(start.x);
    expect(g.player.y).toBe(start.y);
    wait(g, 3000);
    // Circuit row 23: open from column 10 to the spawn, a wall at column 9.
    expect(dhTileOf(g.player)).toEqual({ col: 10, row: 23 });
    expect(g.player.x).toBe(centre(10, 23).x);
    expect(g.player.moving).toBe(false);
  });

  it("buffers a turn pressed early and takes it at the next open junction", () => {
    const g = running();
    parkGhosts(g);
    wait(g, 100);
    expect(g.input("down", g.t)).toBe(true);
    expect(g.player.dir).toBe("left"); // can't turn down here yet
    wait(g, 2000);
    expect(dhTileOf(g.player).col).toBe(10);
    expect(dhTileOf(g.player).row).toBeGreaterThan(23);
    expect(g.player.want).toBeNull();
  });

  it("reverses instantly between tiles", () => {
    const g = running();
    parkGhosts(g);
    wait(g, 100);
    const x = g.player.x;
    g.input("right", g.t);
    expect(g.player.dir).toBe("right");
    wait(g, 100);
    expect(g.player.x).toBeGreaterThan(x);
  });

  it("never walks through walls and never leaves its lane (random inputs)", () => {
    const g = running(1, 3);
    const rnd = createRng(99);
    const dirs: DhDir[] = ["up", "down", "left", "right"];
    for (let t = 0; t < 90_000 && !g.over; t += 17) {
      if (rnd() < 0.08) g.input(dirs[Math.floor(rnd() * 4)]!, t);
      g.advance(t);
      const tile = dhTileOf(g.player);
      expect(dhWalkable(g.maze, tile.col, tile.row)).toBe(true);
      expect(onLane(g.player)).toBe(true);
      for (const gh of g.ghosts) if (gh.state === "active" || gh.state === "eaten") expect(onLane(gh)).toBe(true);
      if (g.phase === "levelComplete") g.input("start", t);
    }
  });

  it("wraps through the tunnel to the other side", () => {
    const g = running();
    parkGhosts(g);
    place(g.player, 2, 14, "left");
    wait(g, 600);
    expect(dhTileOf(g.player).col).toBeGreaterThan(20);
    expect(dhTileOf(g.player).row).toBe(14);
  });
});

describe("dots, pellets and ghosts", () => {
  it("scores each dot once", () => {
    const g = running();
    parkGhosts(g);
    wait(g, 1000);
    expect(g.dotsCollected).toBe(3); // columns 12, 11, 10
    expect(g.score).toBe(3 * DH_SCORING.dot);
    g.input("right", g.t);
    wait(g, 300);
    expect(dhTileOf(g.player).col).toBeLessThan(13);
    expect(g.score).toBe(3 * DH_SCORING.dot); // back over the eaten tiles: nothing new
    expect(g.dotsCollected).toBe(3);
  });

  it("a power pellet frightens every ghost, which then flees and can be eaten for 200-400-800-1600", () => {
    const g = running(1);
    wait(g, 3000); // let some ghosts out
    place(g.player, 1, 5, "up");
    for (const gh of g.ghosts) { place(gh, 26, 29, "left"); gh.state = "active"; }
    wait(g, 200);
    expect(g.powerPelletsCollected).toBe(1);
    expect(g.frightTicks).toBeGreaterThan(0);
    expect(g.frightTotal).toBe(msToTicks(8000 * 1.5));
    expect(g.ghosts.every((gh) => g.ghostStatus(gh) === "frightened")).toBe(true);

    const before = g.score;
    const points: number[] = [];
    for (const gh of g.ghosts) {
      Object.assign(gh, { x: g.player.x, y: g.player.y });
      const s = g.breakdown.ghostPoints;
      wait(g, 20);
      points.push(g.breakdown.ghostPoints - s);
      wait(g, DH_TIMING.eatFreezeMs + 20);
    }
    expect(points).toEqual([200, 400, 800, 1600]);
    expect(g.score - before).toBeGreaterThanOrEqual(3000);
    expect(g.maxGhostCombo).toBe(4);
    expect(g.ghostsEaten).toBe(4);
    expect(g.lives).toBe(3);
  });

  it("an eaten ghost goes back to the house, respawns and comes out again", () => {
    const g = running(2);
    wait(g, 1500);
    place(g.player, 1, 5, "up");
    const gh = g.ghosts[0]!;
    place(gh, 26, 29, "left");
    wait(g, 300);
    expect(gh.frightened).toBe(true);
    Object.assign(gh, { x: g.player.x, y: g.player.y });
    wait(g, 20);
    expect(gh.state).toBe("eaten");
    expect(g.ghostStatus(gh)).toBe("eaten");
    parkOthers(g, gh);
    place(g.player, 26, 29, "left");
    const seen = new Set<string>();
    for (let i = 0; i < 400 && !(seen.has("leaving") && gh.state === "active"); i++) {
      wait(g, 50);
      seen.add(gh.state);
      g.player.want = null;
    }
    expect([...seen]).toEqual(expect.arrayContaining(["eaten", "entering", "respawning", "leaving", "active"]));
    expect(gh.frightened).toBe(false);
  });

  it("frightened mode ends after its time and resets the ghost chain", () => {
    const g = running(3);
    place(g.player, 1, 5, "up");
    wait(g, 200);
    expect(g.frightTotal).toBe(msToTicks(8000 * 0.6));
    wait(g, 8000 * 0.6 + 100);
    expect(g.frightTicks).toBe(0);
    expect(g.ghostChain).toBe(0);
    expect(g.ghosts.some((gh) => gh.frightened)).toBe(false);
  });
});

/** Parks every ghost except `keep`. */
const parkOthers = (g: DotHunterGame, keep: DhGhost) => {
  for (const gh of g.ghosts) if (gh !== keep) { gh.state = "respawning"; gh.stateTicks = 1e9; gh.x = 14 * T; gh.y = DH_HOUSE_Y; }
};

describe("lives", () => {
  it("a ghost touch costs a life, resets positions and grants a short protection", () => {
    const g = running(2);
    const gh = g.ghosts[0]!;
    Object.assign(gh, { x: g.player.x, y: g.player.y, state: "active" });
    wait(g, 20);
    expect(g.phase).toBe("dying");
    wait(g, DH_TIMING.dyingMs + 20);
    expect(g.lives).toBe(2);
    expect(g.livesLost).toBe(1);
    expect(g.phase).toBe("respawn");
    expect(g.player.x).toBe(centre(13, 23).x);
    expect(g.ghosts.slice(1).every((x) => x.state === "house")).toBe(true);
    wait(g, dhDifficulty(2).readyMs + 20);
    expect(g.phase).toBe("playing");
    expect(g.invulnerableTicks).toBeGreaterThan(0);
    // Protected: touching a ghost right away does nothing.
    Object.assign(gh, { x: g.player.x, y: g.player.y });
    wait(g, 20);
    expect(g.phase).toBe("playing");
    expect(g.lives).toBe(2);
  });

  it("losing the last life ends the game", () => {
    const g = running(3);
    expect(g.lives).toBe(2);
    for (let i = 0; i < 2; i++) {
      wait(g, 2000);
      const gh = g.ghosts[0]!;
      g.invulnerableTicks = 0;
      Object.assign(gh, { x: g.player.x, y: g.player.y, state: "active", frightened: false });
      wait(g, DH_TIMING.dyingMs + 100);
    }
    expect(g.over).toBe(true);
    expect(g.phase).toBe("over");
    expect(g.stats()).toMatchObject({ over: true, livesRemaining: 0, livesLost: 2 });
  });

  it("awards one extra life at 10 000 points", () => {
    const g = running(2);
    parkGhosts(g);
    g.score = DH_SCORING.extraLifeAt - 10;
    wait(g, 400);
    expect(g.lives).toBe(4);
    expect(g.extraLifeAwarded).toBe(true);
  });
});

describe("scatter / chase", () => {
  it("alternates on the difficulty's schedule and pauses while frightened", () => {
    const g = running(2);
    expect(g.mode).toBe("scatter");
    wait(g, 7000 + 50);
    expect(g.mode).toBe("chase");
    place(g.player, 1, 5, "up");
    wait(g, 300);
    const left = g.modeTicks;
    wait(g, 1000);
    expect(g.frightTicks).toBeGreaterThan(0);
    expect(g.modeTicks).toBe(left);
  });
});

describe("bonus items", () => {
  it("appear after a share of the dots, vanish after their time and score when eaten", () => {
    const g = running(2);
    parkGhosts(g);
    g.levelDotsEaten = Math.ceil(0.3 * g.levelDotsTotal);
    wait(g, 20);
    expect(g.bonus).toMatchObject({ kind: "cherry", col: 13, row: 17 });
    wait(g, dhDifficulty(2).bonusMs + 50);
    expect(g.bonus).toBeNull();

    g.levelDotsEaten = Math.ceil(0.7 * g.levelDotsTotal);
    wait(g, 20);
    expect(g.bonus).not.toBeNull();
    place(g.player, 11, 17, "right");
    const s = g.score;
    wait(g, 400);
    expect(g.score - s).toBe(100);
    expect(g.bonusesCollected).toBe(1);
    expect(g.bonus).toBeNull();
  });

  it("the first item also appears after a while without enough dots", () => {
    const g = running(2);
    parkGhosts(g);
    g.player.moving = false;
    g.player.dir = "up"; // stays put against the wall
    place(g.player, 13, 23, "up");
    wait(g, DH_LEVELS[0]!.bonusAtMs + 100);
    expect(g.bonus?.kind).toBe("cherry");
  });
});

describe("levels", () => {
  /** Clears the board except the dot in front of the player, then lets him eat it. */
  const finishLevel = (g: DotHunterGame) => {
    parkGhosts(g);
    g.items.fill(0);
    place(g.player, 13, 23, "left");
    g.player.want = null;
    g.items[dhIndex(12, 23)] = 1;
    g.dotsLeft = 1;
    wait(g, 300);
  };

  it("clearing every dot completes the level with bonuses, then loads the next maze faster", () => {
    const g = running(2);
    finishLevel(g);
    expect(g.phase).toBe("levelComplete");
    expect(g.levelsCompleted).toBe(1);
    expect(g.lastLevel).toMatchObject({ level: 1, perfect: true, clearBonus: 600, perfectBonus: 1000, collectorBonus: 0 });
    const score = g.score;
    wait(g, 2000); // waits for the player
    expect(g.phase).toBe("levelComplete");
    expect(g.input("start", g.t)).toBe(true);
    expect(g.level).toBe(2);
    expect(g.maze.id).toBe("crossroads");
    expect(g.phase).toBe("respawn");
    expect(g.score).toBe(score);
    wait(g, dhDifficulty(2).readyMs + 50);
    expect(g.phase).toBe("playing");
    expect(g.levelDef.ghostSpeed).toBeGreaterThan(DH_LEVELS[0]!.ghostSpeed);
  });

  it("ten cleared levels are a victory and the game goes on", () => {
    const g = running(1);
    for (let i = 0; i < DH_LEVEL_COUNT; i++) {
      finishLevel(g);
      expect(g.phase).toBe("levelComplete");
      g.input("start", g.t);
      wait(g, 3000);
    }
    expect(g.victory).toBe(true);
    expect(g.level).toBe(11);
    expect(g.over).toBe(false);
    expect(g.stats().levelsCompleted).toBe(10);
  });

  it("has ten levels with rising speed and shrinking frightened time, then endless ones", () => {
    expect(DH_LEVELS).toHaveLength(10);
    for (let i = 1; i < DH_LEVELS.length; i++) {
      expect(DH_LEVELS[i]!.ghostSpeed).toBeGreaterThan(DH_LEVELS[i - 1]!.ghostSpeed);
      expect(DH_LEVELS[i]!.pacSpeed).toBeGreaterThanOrEqual(DH_LEVELS[i - 1]!.pacSpeed);
      expect(DH_LEVELS[i]!.frightenedMs).toBeLessThan(DH_LEVELS[i - 1]!.frightenedMs);
    }
    expect(new Set(DH_LEVELS.map((l) => l.maze)).size).toBe(4);
    expect(dhLevel(12).ghostSpeed).toBe(134);
    expect(dhLevel(40).ghostSpeed).toBe(140);
    expect(DH_MAZE_IDS).toContain(dhLevel(13).maze);
  });

  it("late levels keep only the bottom power pellets", () => {
    const g = running();
    for (let i = 0; i < 7; i++) { finishLevel(g); g.input("start", g.t); wait(g, 3000); }
    expect(g.level).toBe(8);
    const pellets = [...g.items].filter((v) => v === 2).length;
    expect(pellets).toBe(2);
  });
});

describe("difficulties", () => {
  it("scale lives, ghost speed and frightened time", () => {
    expect(DH_DIFFICULTIES.map((d) => d.lives)).toEqual([3, 3, 2]);
    const speeds = [1, 2, 3].map((d) => {
      const g = running(d);
      wait(g, 300);
      return Math.abs(g.ghosts[0]!.x - g.ghosts[0]!.px);
    });
    expect(speeds[0]).toBeLessThan(speeds[1]!);
    expect(speeds[1]).toBeLessThan(speeds[2]!);
    expect(dhDifficulty(1).frightened).toBeGreaterThan(dhDifficulty(3).frightened);
  });
});

describe("inputs, replay and quitting", () => {
  it("records only inputs that change something", () => {
    const g = newGame();
    expect(g.input("up", 10)).toBe(true); // buffered before the start
    expect(g.input("up", 20)).toBe(false);
    expect(g.input("left", 25)).toBe(true); // replaces the buffered turn
    expect(g.input("start", 30)).toBe(true);
    expect(g.input("start", 40)).toBe(false);
    expect(g.events.map((e) => e.action)).toEqual(["up", "left", "start"]);
  });

  it("the codec round-trips and a replay reproduces the game exactly", () => {
    const g = dhPlayWithAutopilot(newGame(2, 4242));
    const s = g.stats();
    expect(s.over).toBe(true);
    expect(s.dotsCollected).toBeGreaterThan(100);
    const decoded = dhEventCodec.decode(dhEventCodec.encode(g.events));
    expect(decoded).toEqual(g.events);
    expect(replayDotHunter(g.settings, decoded, s.durationMs)).toEqual(s);
    // A different seed plays differently.
    expect(replayDotHunter({ ...g.settings, seed: 1 }, decoded, s.durationMs)).not.toEqual(s);
  });

  it("quit ends the game at once", () => {
    const g = running();
    wait(g, 2000);
    expect(g.input("quit", g.t)).toBe(true);
    expect(g.over).toBe(true);
    expect(g.stats().durationMs).toBe(g.events.at(-1)!.t);
    expect(g.stats().durationMs).toBeGreaterThanOrEqual(g.t);
    expect(g.input("left", g.t + 10)).toBe(false);
  });
});
