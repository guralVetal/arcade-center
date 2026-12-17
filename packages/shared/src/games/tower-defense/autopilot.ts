/**
 * A simple but competent bot: builds a mixed defence on the cells that cover the most road,
 * upgrades, uses abilities and calls waves. It plays through the public `input` API exactly like
 * a player, so its games are ordinary replay logs — used by tests (replay / verification) and to
 * sanity-check the balance (a decent defence should get far on Normal, but not trivially).
 */
import { TD_ABILITIES, TD_ABILITY_DEFS, TD_TOWERS, TD_TOWER_TYPES, type TdTowerType } from "./config.js";
import { TowerDefenseGame, tdUpgradeCost, type TowerDefenseSettings } from "./engine.js";
import { cellCenter, routePoint } from "./maps.js";

export interface TdAutopilotOptions {
  /** Stop after this many waves are cleared (quits; Classic victory finishes instead). */
  maxWaves?: number;
  /** Decision interval (ms of real time). */
  stepMs?: number;
  /** Game speed the bot plays at. */
  speed?: 1 | 2 | 3;
  /** Use special abilities. */
  abilities?: boolean;
  /** Classic: continue into endless waves after the victory. */
  continueAfterVictory?: boolean;
  /** Build order (cycled). */
  order?: readonly TdTowerType[];
  /** Gold the bot keeps before building more (makes it play "worse"). */
  reserve?: number;
  /** Skips this many of the best cells (a less skilled player's placement). */
  cellOffset?: number;
}

const DEFAULT_ORDER: readonly TdTowerType[] = ["archer", "archer", "cannon", "ice", "archer", "laser", "tesla", "poison", "laser", "cannon", "tesla", "ice"];

/** Road coverage of a cell: how many route samples lie within `range` of it. */
export function tdCellCoverage(game: TowerDefenseGame, cell: number, range: number): number {
  const p = cellCenter(cell % game.map.cols, Math.floor(cell / game.map.cols));
  let n = 0;
  const q = { x: 0, y: 0 };
  for (let d = 0; d <= game.ground.length; d += 12) {
    routePoint(game.ground, d, q);
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    if (dx * dx + dy * dy <= range * range) n++;
  }
  return n;
}

export function playTowerDefense(settings: TowerDefenseSettings, opts: TdAutopilotOptions = {}): TowerDefenseGame {
  const game = new TowerDefenseGame(settings);
  const step = opts.stepMs ?? 400;
  const maxWaves = opts.maxWaves ?? Infinity;
  const order = (opts.order ?? DEFAULT_ORDER).filter((t) => game.towerAllowed(t));
  const reserve = opts.reserve ?? 0;
  const cells = game.cells.map((_, i) => i).filter((i) => game.canBuildOn(i));
  const ranked = cells
    .map((cell) => ({ cell, cover: tdCellCoverage(game, cell, 120) }))
    .sort((a, b) => b.cover - a.cover || a.cell - b.cell)
    .map((x) => x.cell)
    .slice(opts.cellOffset ?? 0);
  let t = 0;
  let orderIndex = 0;
  if (opts.speed && opts.speed !== 1) game.input("speed", t, opts.speed);

  while (!game.over && t < 3 * 60 * 60 * 1000) {
    t += step;
    game.advance(t);
    if (game.over) break;

    if (game.phase === "victory") {
      if (opts.continueAfterVictory) game.input("continue", t);
      else game.input("finish", t);
      continue;
    }
    if (game.wavesCompleted >= maxWaves && game.phase === "build") {
      game.input("quit", t);
      break;
    }

    // Build, then upgrade the best-placed towers.
    for (let guard = 0; guard < 6; guard++) {
      const type = order[orderIndex % order.length]!;
      const cost = TD_TOWERS[type].levels[0].cost;
      const towersWanted = 4 + game.wave;
      const atCap = game.challenge?.maxTowers !== undefined && game.towers.length >= game.challenge.maxTowers;
      const upgradeable = game.towers
        .filter((tw) => tdUpgradeCost(tw.type, tw.level) !== null)
        .sort((a, b) => a.level - b.level || a.id - b.id)[0];
      const upCost = upgradeable ? tdUpgradeCost(upgradeable.type, upgradeable.level)! : Infinity;
      if (!atCap && game.towers.length < towersWanted && game.gold - reserve >= cost) {
        const cell = ranked.find((c) => game.buildBlocker(type, c) === null);
        if (cell === undefined || !game.input("build", t, TD_TOWER_TYPES.indexOf(type), cell)) break;
        orderIndex++;
      } else if (upgradeable && game.gold - reserve >= upCost) {
        game.input("upgrade", t, upgradeable.cell);
      } else {
        break;
      }
    }

    if (opts.abilities !== false && game.enemies.length > 0) {
      const lead = [...game.enemies].sort((a, b) => b.dist - a.dist)[0]!;
      const cell = Math.min(game.cells.length - 1, Math.max(0,
        Math.floor(lead.y / 48) * game.map.cols + Math.floor(lead.x / 48)));
      for (const a of TD_ABILITIES) {
        if (!game.abilityReady(a)) continue;
        const def = TD_ABILITY_DEFS[a];
        const worth = a === "goldBonus" ? game.enemies.length >= 8
          : a === "freeze" ? game.activeBoss !== null || game.enemies.length >= 15
          : game.enemies.length >= 5 || game.activeBoss !== null;
        if (worth) game.input("ability", t, TD_ABILITIES.indexOf(a), def.targeted ? cell : 0);
      }
    }

    if (game.phase === "build" && game.canStartWave && game.wavesCompleted < maxWaves) game.input("wave", t);
  }
  if (!game.over) game.input("quit", t);
  return game;
}
