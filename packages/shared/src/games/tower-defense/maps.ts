/**
 * Maps. A map is pure configuration: a grid, the enemy route as cell waypoints (any number of
 * turns), a separate straight-ish route for flying enemies, decorations that block building and
 * a visual theme. Adding a map = adding an entry here; the engine derives everything else
 * (path geometry, buildable cells).
 */
import { TD_CELL } from "./config.js";

export interface TdCellPoint {
  c: number;
  r: number;
}

export type TdDecorKind = "tree" | "pine" | "rock" | "pond" | "flowers" | "bush" | "cactus" | "crystal" | "lava";

export interface TdDecor extends TdCellPoint {
  kind: TdDecorKind;
}

export interface TdMapTheme {
  grass: string;
  grassAlt: string;
  path: string;
  pathEdge: string;
  accent: string;
  emoji: string;
}

export interface TdMapDef {
  id: string;
  name: string;
  nameUk: string;
  description: string;
  cols: number;
  rows: number;
  /** Ground route through cell centres; the first point may lie outside the grid (spawn). */
  path: readonly TdCellPoint[];
  /** Flying route (ignores the road and obstacles). Must start and end like `path`. */
  airPath: readonly TdCellPoint[];
  /** Decorative obstacles: nothing can be built on them. */
  decor: readonly TdDecor[];
  theme: TdMapTheme;
  /** Playable now; the rest are announced in the catalog. */
  available: boolean;
}

const GREEN_VALLEY: TdMapDef = {
  id: "green-valley",
  name: "Green Valley",
  nameUk: "Зелена долина",
  description: "Звивиста дорога через луки, гаї та ставок. Шість поворотів дають багато місць для перехресного вогню.",
  cols: 20,
  rows: 12,
  path: [
    { c: -1, r: 2 }, { c: 4, r: 2 }, { c: 4, r: 8 }, { c: 9, r: 8 }, { c: 9, r: 3 },
    { c: 14, r: 3 }, { c: 14, r: 9 }, { c: 19, r: 9 },
  ],
  airPath: [{ c: -1, r: 2 }, { c: 7, r: 4 }, { c: 13, r: 7 }, { c: 19, r: 9 }],
  decor: [
    { c: 0, r: 0, kind: "pine" }, { c: 1, r: 0, kind: "tree" }, { c: 7, r: 0, kind: "pine" },
    { c: 12, r: 0, kind: "tree" }, { c: 18, r: 0, kind: "pine" }, { c: 19, r: 0, kind: "tree" },
    { c: 1, r: 9, kind: "pond" }, { c: 2, r: 9, kind: "pond" }, { c: 1, r: 10, kind: "pond" }, { c: 2, r: 10, kind: "pond" },
    { c: 0, r: 11, kind: "bush" }, { c: 6, r: 11, kind: "rock" }, { c: 11, r: 11, kind: "tree" },
    { c: 16, r: 11, kind: "pine" }, { c: 19, r: 11, kind: "tree" },
    { c: 11, r: 5, kind: "rock" }, { c: 6, r: 5, kind: "flowers" }, { c: 17, r: 2, kind: "flowers" },
    { c: 17, r: 6, kind: "rock" },
  ],
  theme: { grass: "#3f7d3a", grassAlt: "#468a40", path: "#c8a66a", pathEdge: "#8b6b3d", accent: "#a3e635", emoji: "🌳" },
  available: true,
};

/** Announced maps (configuration placeholders until their routes are designed and balanced). */
const upcoming = (id: string, name: string, nameUk: string, emoji: string, description: string): TdMapDef => ({
  ...GREEN_VALLEY, id, name, nameUk, description, decor: [], available: false,
  theme: { ...GREEN_VALLEY.theme, emoji },
});

export const TD_MAPS: readonly TdMapDef[] = [
  GREEN_VALLEY,
  upcoming("desert-canyon", "Desert Canyon", "Пустельний каньйон", "🏜️", "Скелясті каньйони та піщані бурі."),
  upcoming("frozen-land", "Frozen Land", "Крижана земля", "❄️", "Слизькі льодові стежки."),
  upcoming("lava-world", "Lava World", "Лавовий світ", "🌋", "Ріки лави та вулкани."),
  upcoming("cyber-city", "Cyber City", "Кібермісто", "🌃", "Неонові магістралі мегаполіса."),
];

export const TD_MAP_IDS = TD_MAPS.filter((m) => m.available).map((m) => m.id) as [string, ...string[]];

export const tdMap = (id: string): TdMapDef => TD_MAPS.find((m) => m.id === id && m.available) ?? GREEN_VALLEY;

// --- Derived geometry ------------------------------------------------------------------------

export interface TdPoint {
  x: number;
  y: number;
}

/** A polyline with pre-computed cumulative lengths for O(segments) position lookups. */
export interface TdRoute {
  points: TdPoint[];
  /** cum[i] = distance from the start to points[i]. */
  cum: number[];
  length: number;
}

export const cellCenter = (c: number, r: number): TdPoint => ({ x: (c + 0.5) * TD_CELL, y: (r + 0.5) * TD_CELL });

export function buildRoute(cells: readonly TdCellPoint[]): TdRoute {
  const points = cells.map((p) => cellCenter(p.c, p.r));
  const cum = [0];
  for (let i = 1; i < points.length; i++) {
    const dx = points[i]!.x - points[i - 1]!.x;
    const dy = points[i]!.y - points[i - 1]!.y;
    cum.push(cum[i - 1]! + Math.sqrt(dx * dx + dy * dy));
  }
  return { points, cum, length: cum[cum.length - 1]! };
}

/** Position at distance `d` along the route (clamped to its ends). */
export function routePoint(route: TdRoute, d: number, out: TdPoint = { x: 0, y: 0 }): TdPoint {
  const { points, cum } = route;
  if (d <= 0) { out.x = points[0]!.x; out.y = points[0]!.y; return out; }
  if (d >= route.length) { const last = points[points.length - 1]!; out.x = last.x; out.y = last.y; return out; }
  let i = 1;
  while (i < points.length - 1 && cum[i]! < d) i++;
  const a = points[i - 1]!;
  const b = points[i]!;
  const seg = cum[i]! - cum[i - 1]!;
  const k = seg > 0 ? (d - cum[i - 1]!) / seg : 0;
  out.x = a.x + (b.x - a.x) * k;
  out.y = a.y + (b.y - a.y) * k;
  return out;
}

/** Distance along the route of the route point nearest to (x, y). */
export function nearestRouteDistance(route: TdRoute, x: number, y: number): number {
  let best = 0;
  let bestD2 = Infinity;
  for (let i = 1; i < route.points.length; i++) {
    const a = route.points[i - 1]!;
    const b = route.points[i]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    let k = len2 > 0 ? ((x - a.x) * dx + (y - a.y) * dy) / len2 : 0;
    if (k < 0) k = 0;
    if (k > 1) k = 1;
    const px = a.x + dx * k - x;
    const py = a.y + dy * k - y;
    const d2 = px * px + py * py;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = route.cum[i - 1]! + (route.cum[i]! - route.cum[i - 1]!) * k;
    }
  }
  return best;
}

export type TdCellKind = "grass" | "path" | "decor" | "spawn" | "base";

/** Cell index = r × cols + c. */
export const cellIndex = (map: TdMapDef, c: number, r: number) => r * map.cols + c;

/** Classifies every cell of the grid: the road (rasterised between waypoints), spawn, base, decor. */
export function classifyCells(map: TdMapDef): TdCellKind[] {
  const kinds: TdCellKind[] = new Array<TdCellKind>(map.cols * map.rows).fill("grass");
  const inside = (c: number, r: number) => c >= 0 && r >= 0 && c < map.cols && r < map.rows;
  let spawn: number | null = null;
  for (let i = 1; i < map.path.length; i++) {
    const a = map.path[i - 1]!;
    const b = map.path[i]!;
    const steps = Math.max(Math.abs(b.c - a.c), Math.abs(b.r - a.r));
    for (let s = 0; s <= steps; s++) {
      const c = a.c + Math.sign(b.c - a.c) * s;
      const r = a.r + Math.sign(b.r - a.r) * s;
      if (!inside(c, r)) continue;
      kinds[cellIndex(map, c, r)] = "path";
      // The first road cell inside the grid is the spawn gate.
      spawn ??= cellIndex(map, c, r);
    }
  }
  for (const d of map.decor) if (inside(d.c, d.r) && kinds[cellIndex(map, d.c, d.r)] === "grass") kinds[cellIndex(map, d.c, d.r)] = "decor";
  if (spawn !== null) kinds[spawn] = "spawn";
  // The last waypoint is the base.
  const last = map.path[map.path.length - 1]!;
  kinds[cellIndex(map, last.c, last.r)] = "base";
  return kinds;
}
