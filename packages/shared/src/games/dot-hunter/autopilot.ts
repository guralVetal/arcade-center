/**
 * A simple computer player: heads for the nearest dot (or a frightened ghost / bonus item nearby)
 * and steers away from dangerous ghosts. Used by the tests (engine, verifier, page) to play whole
 * games deterministically; it reads the engine state only.
 */
import { DH_COLS } from "./config.js";
import { dhWalkable } from "./mazes.js";
import { DH_DIRS, DH_UNREACHABLE, dhStep, type DhDir } from "./pathfinding.js";
import { dhTileOf, type DotHunterGame } from "./engine.js";

export function dhAutopilot(game: DotHunterGame, caution = 3): DhDir | null {
  const { maze, table } = game;
  const pac = dhTileOf(game.player);
  const nodeAt = (col: number, row: number) => table.node[row * DH_COLS + col]!;
  const dist = (a: number, b: number) => (a < 0 || b < 0 ? DH_UNREACHABLE : table.dist[a * table.size + b]!);

  const dangers: number[] = [];
  const prey: number[] = [];
  for (const g of game.ghosts) {
    if (g.state !== "active") continue;
    const t = dhTileOf(g);
    (g.frightened && game.frightTicks > 90 ? prey : dangers).push(nodeAt(t.col, t.row));
  }
  const goals: number[] = [];
  for (let i = 0; i < game.items.length; i++) if (game.items[i]! > 0) goals.push(table.node[i]!);
  if (game.bonus) goals.push(nodeAt(game.bonus.col, game.bonus.row));

  let best: DhDir | null = null;
  let bestScore = -Infinity;
  for (const d of DH_DIRS) {
    const n = dhStep(pac, d);
    if (!dhWalkable(maze, n.col, n.row)) continue;
    const node = nodeAt(n.col, n.row);
    let danger = DH_UNREACHABLE;
    for (const g of dangers) danger = Math.min(danger, dist(node, g));
    let goal = DH_UNREACHABLE;
    for (const g of prey) if (dist(node, g) <= 8) goal = Math.min(goal, dist(node, g));
    if (goal === DH_UNREACHABLE) for (const g of goals) goal = Math.min(goal, dist(node, g));
    const score = (danger <= 1 ? -10_000 : 0) - goal * 10 + Math.min(danger, caution + 3) * 15;
    if (score > bestScore) { bestScore = score; best = d; }
  }
  return best;
}

/** Plays a whole game with the autopilot, deciding every `everyMs`; returns the finished engine. */
export function dhPlayWithAutopilot(game: DotHunterGame, opts: { everyMs?: number; maxMs?: number; maxLevel?: number } = {}): DotHunterGame {
  const every = opts.everyMs ?? 50;
  const maxMs = opts.maxMs ?? 30 * 60_000;
  for (let t = every; !game.over && t < maxMs; t += every) {
    if (game.phase === "ready") game.input("start", t);
    else if (game.phase === "levelComplete") {
      if (opts.maxLevel && game.level >= opts.maxLevel) { game.input("quit", t); break; }
      game.input("start", t);
    } else {
      game.advance(t);
      const d = dhAutopilot(game);
      if (d) game.input(d, t);
    }
  }
  if (!game.over) game.input("quit", maxMs);
  return game;
}
