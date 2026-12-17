/**
 * Maze layouts — 28 × 31, hand-designed, mirror-symmetric, every corridor one tile wide.
 *
 *   #  wall            .  dot              o  power pellet      (space) empty corridor
 *   -  ghost door      H  ghost house      T  tunnel (wraps to the other side, ghosts slow down)
 *   P  player spawn    G  ghost spawn (house exit)              B  bonus item spawn
 *
 * `validatePmMaze` checks the anatomy (size, symmetry, spawns, door, house) and that every dot,
 * pellet and spawn is reachable from the player spawn without dead ends; the tests run it on every
 * layout, and `parsePmMaze` refuses a maze that fails it.
 */
import { DH_COLS, DH_HOUSE_EXIT, DH_ROWS } from "./config.js";

export type DhMazeId = "circuit" | "crossroads" | "labyrinth" | "fortress";

export interface DhMazeDef {
  id: DhMazeId;
  name: string;
  rows: readonly string[];
}

const CIRCUIT = [
  "############################",
  "#..........................#",
  "#.##.#######.##.#######.##.#",
  "#o##.#######.##.#######.##o#",
  "#....##......##......##....#",
  "#.#####.##.######.##.#####.#",
  "#.#####.##.######.##.#####.#",
  "#.......##........##.......#",
  "#######.############.#######",
  "#######.############.#######",
  "####### ############ #######",
  "#######      G       #######",
  "####### # ###--### # #######",
  "####### # #HHHHHH# # #######",
  "TTTTTTT   #HHHHHH#   TTTTTTT",
  "####### # #HHHHHH# # #######",
  "####### # ######## # #######",
  "#######      B       #######",
  "####### ############ #######",
  "#######.############.#######",
  "#............##............#",
  "#.#####.####.##.####.#####.#",
  "#.#####.####.##.####.#####.#",
  "#.......##...P....##.......#",
  "#.##.##.##.######.##.##.##.#",
  "#o##.##.##.######.##.##.##o#",
  "#....##......##......##....#",
  "#.#####.####.##.####.#####.#",
  "#.#####.####.##.####.#####.#",
  "#..........................#",
  "############################",
];
const CROSSROADS = [
  "############################",
  "#..........................#",
  "#.##.####.##.##.##.####.##.#",
  "#o##.####.##.##.##.####.##o#",
  "#.##.####.##.##.##.####.##.#",
  "#............##............#",
  "#.#####.####.##.####.#####.#",
  "#.#####.####.##.####.#####.#",
  "#....##..............##....#",
  "####.##.############.##.####",
  "####.## ############ ##.####",
  "####.##      G       ##.####",
  "####.## # ###--### # ##.####",
  "####.## # #HHHHHH# # ##.####",
  "TTTT...   #HHHHHH#   ...TTTT",
  "####.## # #HHHHHH# # ##.####",
  "####.## # ######## # ##.####",
  "####.##      B       ##.####",
  "####.## ############ ##.####",
  "####.##.############.##.####",
  "#..........................#",
  "#.##.##.############.##.##.#",
  "#.##.##.############.##.##.#",
  "#....##......P.......##....#",
  "#o#####.############.#####o#",
  "#.#####.############.#####.#",
  "#............##............#",
  "#.#####.####.##.####.#####.#",
  "#.#####.####.##.####.#####.#",
  "#..........................#",
  "############################",
];
const LABYRINTH = [
  "############################",
  "#......##....##....##......#",
  "#o####.##.##.##.##.##.####o#",
  "#.####.##.##.##.##.##.####.#",
  "#..........................#",
  "#.####.#####.##.#####.####.#",
  "#.####.#####.##.#####.####.#",
  "#...##....##....##....##...#",
  "###.##.##.########.##.##.###",
  "###.##.##.########.##.##.###",
  "###.##.## ######## ##.##.###",
  "###.##.      G       .##.###",
  "###.##.## ###--### ##.##.###",
  "###.##.## #HHHHHH# ##.##.###",
  "TTT....   #HHHHHH#   ....TTT",
  "###.##.## #HHHHHH# ##.##.###",
  "###.##.## ######## ##.##.###",
  "###.##.      B       .##.###",
  "###.##.##############.##.###",
  "###.##.##############.##.###",
  "#............##............#",
  "#.#.##.#####.##.#####.##.#.#",
  "#.#.##.#####.##.#####.##.#.#",
  "#......##....P.....##......#",
  "###.##.##.########.##.##.###",
  "###.##.##.########.##.##.###",
  "#...##................##...#",
  "#.#######.########.#######.#",
  "#o#######.########.#######o#",
  "#..........................#",
  "############################",
];
const FORTRESS = [
  "############################",
  "#....##..............##....#",
  "#o##.##.############.##.##o#",
  "#.##.##.############.##.##.#",
  "#............##............#",
  "#.##.##.####.##.####.##.##.#",
  "#.##.##.####.##.####.##.##.#",
  "#....##..............##....#",
  "####.##.############.##.####",
  "####.##.############.##.####",
  "####.## ############ ##.####",
  "####.##      G       ##.####",
  "####.## # ###--### # ##.####",
  "####.## # #HHHHHH# # ##.####",
  "TTTT...   #HHHHHH#   ...TTTT",
  "####.## # #HHHHHH# # ##.####",
  "####.## # ######## # ##.####",
  "####.##      B       ##.####",
  "####.## ############ ##.####",
  "####.##.############.##.####",
  "#.......#....##....#.......#",
  "#.##.##.#.##.##.##.#.##.##.#",
  "#.##.##.#.##.##.##.#.##.##.#",
  "#............P.............#",
  "#.##.##.#.##.##.##.#.##.##.#",
  "#.##.##.#.##.##.##.#.##.##.#",
  "#....##...##....##...##....#",
  "#o#####.####.##.####.#####o#",
  "#.#####.####.##.####.#####.#",
  "#..........................#",
  "############################",
];

export const DH_MAZES: Record<DhMazeId, DhMazeDef> = {
  circuit: { id: "circuit", name: "Neon Circuit", rows: CIRCUIT },
  crossroads: { id: "crossroads", name: "Crossroads", rows: CROSSROADS },
  labyrinth: { id: "labyrinth", name: "Labyrinth", rows: LABYRINTH },
  fortress: { id: "fortress", name: "Fortress", rows: FORTRESS },
};
export const DH_MAZE_IDS = Object.keys(DH_MAZES) as DhMazeId[];

// --- Parsed maze ------------------------------------------------------------------------------

/** Static cell kinds (dots / pellets are tracked separately because they get eaten). */
export const DH_CELL = { wall: 0, empty: 1, door: 2, house: 3, tunnel: 4 } as const;
export type DhCellCode = (typeof DH_CELL)[keyof typeof DH_CELL];

/** Every cell type of the board, as described by `dhCellType`. */
export type DhCellType =
  | "wall" | "empty" | "dot" | "powerPellet" | "playerSpawn" | "ghostSpawn" | "ghostHouse" | "ghostDoor" | "tunnel" | "bonusSpawn";

export interface DhTile {
  col: number;
  row: number;
}

export interface DhMaze {
  id: DhMazeId;
  name: string;
  cols: number;
  rows: number;
  /** DH_CELL code per cell, row-major. */
  cells: Uint8Array;
  /** Initial items per cell: 0 none, 1 dot, 2 power pellet. */
  items: Uint8Array;
  playerSpawn: DhTile;
  ghostSpawn: DhTile;
  bonusSpawn: DhTile;
  pellets: DhTile[];
  dotCount: number;
}

export const dhIndex = (col: number, row: number): number => row * DH_COLS + col;
/** Columns wrap around (tunnels); rows don't. */
export const dhWrapCol = (col: number): number => ((col % DH_COLS) + DH_COLS) % DH_COLS;

/** Corridor cells: DotHunter and roaming ghosts may enter them (not walls, the door or the house). */
export const dhWalkable = (maze: DhMaze, col: number, row: number): boolean => {
  if (row < 0 || row >= DH_ROWS) return false;
  const c = maze.cells[dhIndex(dhWrapCol(col), row)];
  return c === DH_CELL.empty || c === DH_CELL.tunnel;
};

const DIRS4 = [[0, -1], [-1, 0], [0, 1], [1, 0]] as const;

/** Problems with a layout (empty = valid). */
export function validatePmMaze(rows: readonly string[]): string[] {
  const problems: string[] = [];
  if (rows.length !== DH_ROWS) return [`expected ${DH_ROWS} rows, got ${rows.length}`];
  rows.forEach((r, i) => { if (r.length !== DH_COLS) problems.push(`row ${i} has ${r.length} columns`); });
  if (problems.length) return problems;
  if (/[^#.o \-HTPGB]/.test(rows.join(""))) problems.push("unknown cell character");

  const find = (ch: string) => {
    const out: DhTile[] = [];
    rows.forEach((r, row) => [...r].forEach((c, col) => { if (c === ch) out.push({ col, row }); }));
    return out;
  };
  for (const ch of ["P", "G", "B"]) if (find(ch).length !== 1) problems.push(`expected exactly one "${ch}"`);
  if (find("-").length === 0) problems.push("no ghost door");
  if (find("H").length === 0) problems.push("no ghost house");
  const g = find("G")[0];
  if (g && (g.col !== DH_HOUSE_EXIT.col || g.row !== DH_HOUSE_EXIT.row)) problems.push("ghost spawn must be the house exit");
  if (g && rows[g.row + 1]![g.col] !== "-") problems.push("ghost spawn must be right above the door");

  // Mirror symmetry (markers are placed on the left half only).
  const plain = (c: string) => (c === "P" || c === "G" || c === "B" ? " " : c === "." || c === "o" ? "." : c);
  rows.forEach((r, row) => {
    for (let col = 0; col < DH_COLS / 2; col++) {
      const a = plain(r[col]!);
      const b = plain(r[DH_COLS - 1 - col]!);
      if (a !== b && !(a === " " && b === ".") && !(a === "." && b === " ")) {
        problems.push(`row ${row} is not symmetric at column ${col}`);
        break;
      }
    }
  });

  // Walls around the board (except tunnel openings).
  for (let col = 0; col < DH_COLS; col++) {
    if (rows[0]![col] !== "#" || rows[DH_ROWS - 1]![col] !== "#") problems.push(`open border at column ${col}`);
  }
  rows.forEach((r, row) => {
    const l = r[0]!;
    const rr = r[DH_COLS - 1]!;
    if ((l === "#") !== (rr === "#") || (l !== "#" && l !== "T")) problems.push(`open border at row ${row}`);
  });

  const open = (col: number, row: number) => {
    if (row < 0 || row >= DH_ROWS) return false;
    const c = rows[row]![dhWrapCol(col)]!;
    return c !== "#" && c !== "-" && c !== "H";
  };
  // Every corridor cell has at least two exits (no dead ends) and is reachable from the spawn.
  const start = find("P")[0];
  if (!start) return problems;
  const seen = new Set<number>([dhIndex(start.col, start.row)]);
  const queue = [start];
  while (queue.length) {
    const { col, row } = queue.shift()!;
    for (const [dx, dy] of DIRS4) {
      const c = dhWrapCol(col + dx);
      const r = row + dy;
      if (open(c, r) && !seen.has(dhIndex(c, r))) { seen.add(dhIndex(c, r)); queue.push({ col: c, row: r }); }
    }
  }
  for (let row = 0; row < DH_ROWS; row++) {
    for (let col = 0; col < DH_COLS; col++) {
      if (!open(col, row)) continue;
      if (!seen.has(dhIndex(col, row))) problems.push(`unreachable cell ${col},${row}`);
      const exits = DIRS4.filter(([dx, dy]) => open(col + dx, row + dy)).length;
      if (exits < 2) problems.push(`dead end at ${col},${row}`);
    }
  }
  return problems;
}

const parsed = new Map<DhMazeId, DhMaze>();

/** Parsed (and validated) maze; cached — the result is read-only. */
export function parsePmMaze(id: DhMazeId): DhMaze {
  const cached = parsed.get(id);
  if (cached) return cached;
  const def = DH_MAZES[id];
  const problems = validatePmMaze(def.rows);
  if (problems.length) throw new Error(`Maze "${id}" is invalid: ${problems.slice(0, 3).join("; ")}`);
  const cells = new Uint8Array(DH_COLS * DH_ROWS);
  const items = new Uint8Array(DH_COLS * DH_ROWS);
  const maze: DhMaze = {
    id, name: def.name, cols: DH_COLS, rows: DH_ROWS, cells, items,
    playerSpawn: { col: 0, row: 0 }, ghostSpawn: { col: 0, row: 0 }, bonusSpawn: { col: 0, row: 0 }, pellets: [], dotCount: 0,
  };
  def.rows.forEach((r, row) => [...r].forEach((ch, col) => {
    const i = dhIndex(col, row);
    switch (ch) {
      case "#": cells[i] = DH_CELL.wall; break;
      case "-": cells[i] = DH_CELL.door; break;
      case "H": cells[i] = DH_CELL.house; break;
      case "T": cells[i] = DH_CELL.tunnel; break;
      default: cells[i] = DH_CELL.empty;
    }
    if (ch === ".") { items[i] = 1; maze.dotCount++; }
    if (ch === "o") { items[i] = 2; maze.pellets.push({ col, row }); }
    if (ch === "P") maze.playerSpawn = { col, row };
    if (ch === "G") maze.ghostSpawn = { col, row };
    if (ch === "B") maze.bonusSpawn = { col, row };
  }));
  parsed.set(id, maze);
  return maze;
}

/** The type of one board cell (static layout + spawns + the initial dots and pellets). */
export function dhCellType(maze: DhMaze, col: number, row: number): DhCellType {
  const sameTile = (t: DhTile) => t.col === col && t.row === row;
  if (sameTile(maze.playerSpawn)) return "playerSpawn";
  if (sameTile(maze.ghostSpawn)) return "ghostSpawn";
  if (sameTile(maze.bonusSpawn)) return "bonusSpawn";
  const i = dhIndex(col, row);
  if (maze.items[i] === 1) return "dot";
  if (maze.items[i] === 2) return "powerPellet";
  switch (maze.cells[i]) {
    case DH_CELL.wall: return "wall";
    case DH_CELL.door: return "ghostDoor";
    case DH_CELL.house: return "ghostHouse";
    case DH_CELL.tunnel: return "tunnel";
    default: return "empty";
  }
}
