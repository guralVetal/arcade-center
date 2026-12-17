/**
 * Grid pathfinding for the ghosts (BFS over the maze graph, tunnels included).
 *
 * The board has only ~300 corridor cells, so each maze gets an all-pairs shortest-path table
 * once (one BFS per cell, a few hundred microseconds in total). A ghost's route decision is then a
 * table lookup per candidate exit — the AI re-evaluates *targets* at a controlled rate and never
 * runs a search per frame. `dhShortestPath` exposes an actual route (tests, debugging).
 */
import { DH_COLS, DH_ROWS } from "./config.js";
import { dhIndex, dhWalkable, dhWrapCol, type DhMaze, type DhTile } from "./mazes.js";

export type DhDir = "up" | "left" | "down" | "right";
/** Classic tie-break order when several exits are equally good. */
export const DH_DIRS: readonly DhDir[] = ["up", "left", "down", "right"];
export const DH_DIR_VEC: Record<DhDir, { dx: number; dy: number }> = {
  up: { dx: 0, dy: -1 }, left: { dx: -1, dy: 0 }, down: { dx: 0, dy: 1 }, right: { dx: 1, dy: 0 },
};
export const DH_OPPOSITE: Record<DhDir, DhDir> = { up: "down", down: "up", left: "right", right: "left" };

export const dhStep = (t: DhTile, d: DhDir, n = 1): DhTile => ({
  col: dhWrapCol(t.col + DH_DIR_VEC[d].dx * n), row: t.row + DH_DIR_VEC[d].dy * n,
});

/** Distance between corridor cells of one maze, in tiles (unreachable = `DH_UNREACHABLE`). */
export interface DhDistanceTable {
  /** Node id per board cell (−1 = not a corridor). */
  node: Int16Array;
  size: number;
  /** size × size distances. */
  dist: Uint16Array;
  /** For any board cell: the nearest corridor cell (a target in a wall snaps to it). */
  nearest: Int16Array;
}

export const DH_UNREACHABLE = 0xffff;

const tables = new WeakMap<DhMaze, DhDistanceTable>();

export function dhDistanceTable(maze: DhMaze): DhDistanceTable {
  const cached = tables.get(maze);
  if (cached) return cached;
  const node = new Int16Array(DH_COLS * DH_ROWS).fill(-1);
  const cellOf: number[] = [];
  for (let row = 0; row < DH_ROWS; row++) {
    for (let col = 0; col < DH_COLS; col++) {
      if (dhWalkable(maze, col, row)) { node[dhIndex(col, row)] = cellOf.length; cellOf.push(dhIndex(col, row)); }
    }
  }
  const size = cellOf.length;
  const neighbours: number[][] = cellOf.map((cell) => {
    const col = cell % DH_COLS;
    const row = (cell - col) / DH_COLS;
    const out: number[] = [];
    for (const d of DH_DIRS) {
      const n = dhStep({ col, row }, d);
      if (dhWalkable(maze, n.col, n.row)) out.push(node[dhIndex(n.col, n.row)]!);
    }
    return out;
  });
  const dist = new Uint16Array(size * size).fill(DH_UNREACHABLE);
  const queue = new Int16Array(size);
  for (let s = 0; s < size; s++) {
    const base = s * size;
    dist[base + s] = 0;
    let head = 0;
    let tail = 0;
    queue[tail++] = s;
    while (head < tail) {
      const u = queue[head++]!;
      const du = dist[base + u]!;
      for (const v of neighbours[u]!) {
        if (dist[base + v] === DH_UNREACHABLE) { dist[base + v] = du + 1; queue[tail++] = v; }
      }
    }
  }

  // Nearest corridor cell for every board cell: multi-source BFS over the whole grid.
  const nearest = new Int16Array(DH_COLS * DH_ROWS).fill(-1);
  const q: number[] = [];
  for (let i = 0; i < node.length; i++) if (node[i]! >= 0) { nearest[i] = node[i]!; q.push(i); }
  for (let h = 0; h < q.length; h++) {
    const cell = q[h]!;
    const col = cell % DH_COLS;
    const row = (cell - col) / DH_COLS;
    for (const d of DH_DIRS) {
      const c = col + DH_DIR_VEC[d].dx;
      const r = row + DH_DIR_VEC[d].dy;
      if (c < 0 || c >= DH_COLS || r < 0 || r >= DH_ROWS) continue;
      const i = dhIndex(c, r);
      if (nearest[i] === -1) { nearest[i] = nearest[cell]!; q.push(i); }
    }
  }

  const table = { node, size, dist, nearest };
  tables.set(maze, table);
  return table;
}

/** Clamps any tile (even off the board) into the grid and snaps it to the nearest corridor. */
export function dhSnapTarget(table: DhDistanceTable, t: DhTile): number {
  const col = Math.min(DH_COLS - 1, Math.max(0, t.col));
  const row = Math.min(DH_ROWS - 1, Math.max(0, t.row));
  return table.nearest[dhIndex(col, row)]!;
}

export const dhNodeOf = (table: DhDistanceTable, t: DhTile): number => table.node[dhIndex(dhWrapCol(t.col), t.row)] ?? -1;

/** Path length in tiles between two corridor tiles. */
export function dhDistance(table: DhDistanceTable, a: DhTile, b: DhTile): number {
  const na = dhNodeOf(table, a);
  const nb = dhNodeOf(table, b);
  if (na < 0 || nb < 0) return DH_UNREACHABLE;
  return table.dist[na * table.size + nb]!;
}

/** Shortest route from `from` to `to` (both corridor tiles), inclusive; [] when unreachable. */
export function dhShortestPath(maze: DhMaze, from: DhTile, to: DhTile): DhTile[] {
  const table = dhDistanceTable(maze);
  const target = dhNodeOf(table, to);
  if (dhNodeOf(table, from) < 0 || target < 0 || dhDistance(table, from, to) === DH_UNREACHABLE) return [];
  const path: DhTile[] = [{ col: dhWrapCol(from.col), row: from.row }];
  let cur = path[0]!;
  while (cur.col !== to.col || cur.row !== to.row) {
    const here = dhDistance(table, cur, to);
    const next = DH_DIRS.map((d) => dhStep(cur, d)).find((n) => dhWalkable(maze, n.col, n.row) && dhDistance(table, n, to) === here - 1);
    if (!next) return [];
    path.push(next);
    cur = next;
  }
  return path;
}
