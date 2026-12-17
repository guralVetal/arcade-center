/**
 * Ghost AI: where each ghost wants to go (its target) and which exit it takes at a junction.
 *
 *  • Blaze  — Direct Chaser: targets the player's tile; in Cruise mode (few dots left) it keeps
 *             chasing even during scatter.
 *  • Vexa   — Ambusher: targets N tiles ahead of the player's facing direction, cutting him off.
 *  • Jinx   — Flanker: takes the tile two ahead of the player, then doubles the vector from Blaze
 *             to it — the further Blaze is, the wider Jinx swings round, closing a pincer.
 *  • Drift  — Wanderer: chases while far away (path distance), retreats to its corner when close,
 *             and takes the odd random turn.
 *
 * Targets are snapped to the nearest corridor and routes come from the BFS distance table, so a
 * ghost always takes a real shortest path (tunnels included) rather than a straight-line guess.
 * At a junction a ghost never reverses (unless it is a dead end); frightened ghosts maximise their
 * path distance from the player instead, with a dash of panic.
 */
import { DH_GHOSTS, type DhDifficulty, type DhGhostInfo } from "./config.js";
import { dhWalkable, type DhMaze, type DhTile } from "./mazes.js";
import {
  DH_DIRS,
  DH_DIR_VEC,
  DH_OPPOSITE,
  DH_UNREACHABLE,
  dhDistance,
  dhSnapTarget,
  dhStep,
  type DhDir,
  type DhDistanceTable,
} from "./pathfinding.js";

export type DhGlobalMode = "scatter" | "chase";

export interface DhAiContext {
  table: DhDistanceTable;
  pac: DhTile;
  /** The way the player faces (last movement direction). */
  pacDir: DhDir;
  /** Blaze's tile (the Flanker's reference point). */
  blaze: DhTile;
  mode: DhGlobalMode;
  difficulty: DhDifficulty;
  /** Blaze is in Cruise mode. */
  cruise: boolean;
}

/** Raw chase target of a personality (may lie in a wall or off the board). */
export function dhChaseTarget(info: DhGhostInfo, ghost: DhTile, ctx: DhAiContext): DhTile {
  switch (info.personality) {
    case "chaser":
      return ctx.pac;
    case "ambusher":
      return dhStepRaw(ctx.pac, ctx.pacDir, ctx.difficulty.ambushAhead);
    case "flanker": {
      const pivot = dhStepRaw(ctx.pac, ctx.pacDir, 2);
      return { col: pivot.col * 2 - ctx.blaze.col, row: pivot.row * 2 - ctx.blaze.row };
    }
    case "wanderer": {
      const d = dhDistance(ctx.table, ghost, ctx.pac);
      return d !== DH_UNREACHABLE && d <= ctx.difficulty.wandererRadius ? info.corner : ctx.pac;
    }
    default:
      return ctx.pac;
  }
}

/** Target node (snapped corridor cell) of a roaming ghost in the current global mode. */
export function dhGhostTarget(info: DhGhostInfo, ghost: DhTile, ctx: DhAiContext): number {
  const chasing = ctx.mode === "chase" || (info.personality === "chaser" && ctx.cruise);
  return dhSnapTarget(ctx.table, chasing ? dhChaseTarget(info, ghost, ctx) : info.corner);
}

/** A tile `n` steps along `d`, without wrapping (targets may point past the board edge). */
const dhStepRaw = (t: DhTile, d: DhDir, n: number): DhTile =>
  ({ col: t.col + DH_DIR_VEC[d].dx * n, row: t.row + DH_DIR_VEC[d].dy * n });

export interface DhChoiceOptions {
  /** Flee from this node (frightened) instead of approaching `target`. */
  fleeFrom?: number;
  /** Seeded RNG (the only randomness, so replays stay identical). */
  rnd: () => number;
  /** Chance of a random turn at a junction. */
  randomChance: number;
}

/** Exits a ghost may take from `tile` while heading `dir` (no reversing unless it's a dead end). */
export function dhGhostExits(maze: DhMaze, tile: DhTile, dir: DhDir): DhDir[] {
  const exits = DH_DIRS.filter((d) => d !== DH_OPPOSITE[dir] && dhWalkable(maze, dhStep(tile, d).col, dhStep(tile, d).row));
  return exits.length > 0 ? exits : [DH_OPPOSITE[dir]];
}

/**
 * Direction a ghost takes at the centre of `tile`: the exit with the shortest path to `target`
 * (or the longest from `fleeFrom`), ties broken up › left › down › right.
 */
export function dhChooseDir(
  maze: DhMaze, table: DhDistanceTable, tile: DhTile, dir: DhDir, target: number, opts: DhChoiceOptions,
): DhDir {
  const exits = dhGhostExits(maze, tile, dir);
  if (exits.length === 1) return exits[0]!;
  if (opts.randomChance > 0 && opts.rnd() < opts.randomChance) return exits[Math.floor(opts.rnd() * exits.length)]!;
  const fleeing = opts.fleeFrom !== undefined;
  const goal = fleeing ? opts.fleeFrom! : target;
  let best = exits[0]!;
  let bestScore = fleeing ? -1 : DH_UNREACHABLE + 1;
  for (const d of exits) {
    const n = dhStep(tile, d);
    const node = table.node[n.row * maze.cols + n.col]!;
    const dist = node < 0 || goal < 0 ? DH_UNREACHABLE : table.dist[node * table.size + goal]!;
    if (fleeing ? dist !== DH_UNREACHABLE && dist > bestScore : dist < bestScore) {
      best = d;
      bestScore = dist;
    }
  }
  return best;
}

export const dhGhostInfo = (index: number): DhGhostInfo => DH_GHOSTS[index]!;
