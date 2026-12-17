/**
 * Deterministic Tower Defense engine shared by the browser (to play) and the backend (to verify).
 *
 * Time. Every event carries `t` — ms of real play time (pauses excluded, like every other game).
 * The simulation runs in fixed ticks of `TD_TICK_MS` of *game* time; game time advances at the
 * chosen speed (×1/×2/×3), and speed changes are logged events, so the tick count at any `t` is
 * a pure function of the log. An input is applied after all ticks due at its `t` have run — in
 * the browser and in the replay alike. Only exactly-rounded IEEE operations are used (+ − × ÷ √,
 * floor/round/min/max), so Node replays a browser game bit for bit.
 *
 * Authority. The client sends nothing but the player's decisions (build, upgrade, sell, start a
 * wave, use an ability, change speed / targeting) and when they happened. Gold, kills, waves,
 * score — everything — is recomputed by the server from the session seed and that log.
 */
import {
  TD_ABILITIES,
  TD_ABILITY_DEFS,
  TD_AIR_STRIKE_OFFSETS,
  TD_ARMOR_PIERCE,
  TD_BOSSES,
  TD_CHAIN_RANGE,
  TD_CLASSIC_WAVES,
  TD_DIFFICULTY,
  TD_DT,
  TD_ECONOMY,
  TD_ELITE,
  TD_ENEMIES,
  TD_MAX_GAME_MS,
  TD_MAX_TOWER_LEVEL,
  TD_MAX_WAVES,
  TD_SCALING,
  TD_SCORE,
  TD_SELL_REFUND,
  TD_SPEEDS,
  TD_TARGETING,
  TD_TICK_MS,
  TD_TOWERS,
  TD_TOWER_TYPES,
  tdAbilityScale,
  tdChallenge,
  type TdAbility,
  type TdAttackKind,
  type TdBossKind,
  type TdChallengeDef,
  type TdDamageType,
  type TdDifficulty,
  type TdDifficultyDef,
  type TdEnemyType,
  type TdMode,
  type TdSpeed,
  type TdTargeting,
  type TdTowerLevel,
  type TdTowerType,
} from "./config.js";
import {
  buildRoute,
  cellCenter,
  classifyCells,
  nearestRouteDistance,
  routePoint,
  tdMap,
  type TdCellKind,
  type TdMapDef,
  type TdPoint,
  type TdRoute,
} from "./maps.js";
import { tdWave, tdWaveHasBoss, type TdMinionType, type TdWaveDef } from "./waves.js";

// --- Inputs & replay log ------------------------------------------------------------------------

export type TdAction =
  | "build" | "upgrade" | "sell" | "wave" | "auto" | "speed" | "ability" | "target" | "continue" | "finish" | "quit";

/** `a` / `b`: integer parameters (see `TD_ACTION_PARAMS`). */
export interface TdEvent {
  t: number;
  action: TdAction;
  a?: number;
  b?: number;
}

/**
 * Parameters per action: build(towerTypeIndex, cell) · upgrade(cell) · sell(cell) · wave() ·
 * auto(0|1) · speed(1…3) · ability(abilityIndex, cell) · target(cell, targetingIndex) ·
 * continue() · finish() · quit().
 */
export const TD_ACTION_PARAMS: Record<TdAction, number> = {
  build: 2, upgrade: 1, sell: 1, wave: 0, auto: 1, speed: 1, ability: 2, target: 2, continue: 0, finish: 0, quit: 0,
};

const ACTION_CODES: Record<TdAction, string> = {
  build: "b", upgrade: "u", sell: "s", wave: "w", auto: "a", speed: "x", ability: "k", target: "t",
  continue: "c", finish: "f", quit: "q",
};
const CODE_ACTIONS = Object.fromEntries(Object.entries(ACTION_CODES).map(([a, c]) => [c, a])) as Record<string, TdAction>;
const TOKEN_RE = /^([buswaxktcfq])((?:[0-9a-z]{1,6}:){0,2})([0-9a-z]{1,8})$/;

/**
 * Compact log: `<code>[<param base36>:]…<delta ms base36>` joined by "." — e.g. `b0:1g:2bk`
 * (build tower 0 on cell 52, 3 080 ms after the previous event). Only `[a-z0-9.:]` is used, so
 * the same string is accepted by the shared progress (save / resume) endpoint.
 */
export const tdEventCodec = {
  alphabet: /^[buswaxktcfq0-9a-z.:]*$/,
  encode(events: readonly TdEvent[]): string {
    let prev = 0;
    return events
      .map((e) => {
        const n = TD_ACTION_PARAMS[e.action];
        const params = [e.a, e.b].slice(0, n).map((v) => `${(v ?? 0).toString(36)}:`).join("");
        const token = `${ACTION_CODES[e.action]}${params}${(e.t - prev).toString(36)}`;
        prev = e.t;
        return token;
      })
      .join(".");
  },
  decode(encoded: string): TdEvent[] {
    if (encoded === "") return [];
    let t = 0;
    return encoded.split(".").map((token, i) => {
      const m = TOKEN_RE.exec(token);
      const action = m ? CODE_ACTIONS[m[1]!] : undefined;
      if (!m || !action) throw new Error(`Invalid event token #${i}`);
      const params = m[2] ? m[2].split(":").filter((p) => p !== "").map((p) => parseInt(p, 36)) : [];
      if (params.length !== TD_ACTION_PARAMS[action]) throw new Error(`Invalid parameters in token #${i}`);
      t += parseInt(m[3]!, 36);
      const e: TdEvent = { t, action };
      if (params.length > 0) e.a = params[0]!;
      if (params.length > 1) e.b = params[1]!;
      return e;
    });
  },
};

// --- Settings, stats, entities -----------------------------------------------------------------------

export interface TowerDefenseSettings {
  seed: number;
  mode: TdMode;
  difficulty: TdDifficulty;
  mapId: string;
  /** Challenge Mode only. */
  challengeId?: string;
}

export type TdEndReason = "victory" | "lives" | "quit" | "limit";
export type TdPhase = "build" | "wave" | "victory" | "over";

export interface TowerDefenseStats {
  score: number;
  /** Highest wave cleared (≥ 1, the `level` column). */
  level: number;
  mode: TdMode;
  difficulty: TdDifficulty;
  difficultyLevel: number;
  mapId: string;
  challengeId: string | null;
  over: boolean;
  victory: boolean;
  endReason: TdEndReason | null;
  /** Real play time (pauses excluded). */
  durationMs: number;
  /** Simulated game time (speed-ups included). */
  gameTimeMs: number;
  wavesCompleted: number;
  /** Highest wave started. */
  maxWave: number;
  enemiesKilled: number;
  bossesKilled: number;
  enemiesEscaped: number;
  livesLost: number;
  baseHealthRemaining: number;
  towersBuilt: number;
  towersUpgraded: number;
  towersSold: number;
  goldEarned: number;
  goldSpent: number;
  goldRefunded: number;
  perfectWaves: number;
  maxPerfectStreak: number;
  abilitiesUsed: number;
  earlyCalls: number;
  challengeCompleted: boolean;
}

export interface TdEnemy {
  id: number;
  type: TdEnemyType;
  boss: TdBossKind | null;
  elite: boolean;
  summoned: boolean;
  wave: number;
  hp: number;
  maxHp: number;
  armor: number;
  speed: number;
  reward: number;
  score: number;
  damage: number;
  radius: number;
  flying: boolean;
  slowResist: number;
  dist: number;
  x: number;
  y: number;
  /** Position at the start of the tick (render interpolation). */
  px: number;
  py: number;
  alive: boolean;
  slow: number;
  slowUntil: number;
  stunUntil: number;
  poisonDps: number;
  poisonUntil: number;
  vulnerable: number;
  vulnerableUntil: number;
  shieldUntil: number;
  /** Ability timers (ticks until the next use). */
  healCd: number;
  summonCd: number;
  shieldCd: number;
  /** Tick of the last damage taken (hit flash). */
  hitTick: number;
}

export interface TdTower {
  id: number;
  type: TdTowerType;
  level: 1 | 2 | 3;
  cell: number;
  x: number;
  y: number;
  /** Ticks until it can attack again. */
  cooldown: number;
  targeting: TdTargeting;
  /** Gold invested (build + upgrades). */
  spent: number;
  kills: number;
  damageDealt: number;
  /** Where it last aimed (rendering). */
  aimX: number;
  aimY: number;
  lastShotTick: number;
  rampTarget: number;
  rampHits: number;
}

export interface TdProjectile {
  id: number;
  kind: TdAttackKind;
  towerId: number;
  x: number;
  y: number;
  px: number;
  py: number;
  /** Homing target (arrows) or -1 for lobbed shots that land where they were aimed. */
  targetId: number;
  tx: number;
  ty: number;
  speed: number;
  damage: number;
  damageType: TdDamageType;
  stats: TdTowerLevel;
}

interface TdWaveState {
  wave: number;
  def: TdWaveDef;
  queue: { tick: number; type: TdMinionType | "boss"; elite: boolean; boss: TdBossKind | null }[];
  next: number;
  alive: number;
  leaked: boolean;
}

/** Visual / audio effects (browser only; the simulation never reads them). */
export type TdFx =
  | { kind: "shot"; attack: TdAttackKind; towerId: number; x: number; y: number; tx: number; ty: number }
  | { kind: "beam"; towerId: number; x: number; y: number; tx: number; ty: number; power: number }
  | { kind: "chain"; points: TdPoint[] }
  | { kind: "frost"; x: number; y: number; tx: number; ty: number }
  | { kind: "impact"; attack: TdAttackKind; x: number; y: number; radius: number }
  | { kind: "kill"; x: number; y: number; enemy: TdEnemyType; boss: TdBossKind | null; gold: number }
  | { kind: "leak"; damage: number; boss: boolean }
  | { kind: "heal"; x: number; y: number; radius: number }
  | { kind: "summon"; x: number; y: number }
  | { kind: "shield"; x: number; y: number }
  | { kind: "build"; x: number; y: number; tower: TdTowerType }
  | { kind: "upgrade"; x: number; y: number; level: number }
  | { kind: "sell"; x: number; y: number; gold: number }
  | { kind: "waveStart"; wave: number; boss: boolean; label: string }
  | { kind: "waveClear"; wave: number; gold: number; perfect: boolean }
  | { kind: "bossSpawn"; boss: TdBossKind }
  | { kind: "ability"; ability: TdAbility; x: number; y: number; points?: TdPoint[] }
  | { kind: "victory" }
  | { kind: "defeat" };

export interface TdEngineOptions {
  /** Collect `TdFx` for the renderer / audio (browser). */
  fx?: boolean;
}

export const tdTickOf = (ms: number) => Math.floor(ms / TD_TICK_MS);
const ticks = (ms: number) => Math.round(ms / TD_TICK_MS);

/** Gold needed for the next level of a tower (null at max level). */
export const tdUpgradeCost = (type: TdTowerType, level: number): number | null =>
  level >= TD_MAX_TOWER_LEVEL ? null : TD_TOWERS[type].levels[level]!.cost;

/** Refund when selling a tower with this much invested. */
export const tdSellValue = (spent: number) => Math.floor(spent * TD_SELL_REFUND);

export class TowerDefenseGame {
  readonly settings: TowerDefenseSettings;
  readonly map: TdMapDef;
  readonly difficulty: TdDifficultyDef;
  readonly challenge: TdChallengeDef | undefined;
  readonly ground: TdRoute;
  readonly air: TdRoute;
  readonly cells: readonly TdCellKind[];
  readonly events: TdEvent[] = [];

  /** Real play time of the last advance (ms). */
  t = 0;
  tick = 0;
  speed: TdSpeed = 1;
  autoWave = false;
  phase: TdPhase = "build";
  over = false;
  victory = false;
  endReason: TdEndReason | null = null;
  /** Classic: wave 30 is cleared and the player chose to keep playing. */
  continued = false;

  gold: number;
  lives: number;
  readonly startLives: number;
  score = 0;
  /** Highest wave started (0 before the first). */
  wave = 0;
  wavesCompleted = 0;
  /** Tick at which auto-start launches the next wave (-1 = not scheduled). */
  autoWaveAt = -1;

  enemies: TdEnemy[] = [];
  towers: TdTower[] = [];
  projectiles: TdProjectile[] = [];
  /** Tower standing on each cell (null = free). */
  private towerAt: (TdTower | null)[];
  private waves: TdWaveState[] = [];

  /** Ability ready at tick (≤ current tick = ready). */
  abilityReadyAt: Record<TdAbility, number> = { fireBomb: 0, freeze: 0, airStrike: 0, goldBonus: 0 };
  goldBonusUntil = 0;
  freezeUntil = 0;

  // stats
  enemiesKilled = 0;
  bossesKilled = 0;
  enemiesEscaped = 0;
  towersBuilt = 0;
  towersUpgraded = 0;
  towersSold = 0;
  goldEarned = 0;
  goldSpent = 0;
  goldRefunded = 0;
  perfectWaves = 0;
  perfectStreak = 0;
  maxPerfectStreak = 0;
  abilitiesUsed = 0;
  earlyCalls = 0;
  challengeCompleted = false;

  /** Bumped whenever something the HUD shows changes (lets the UI skip idle frames). */
  uiVersion = 0;

  private simBase = 0;
  private realBase = 0;
  private nextId = 1;
  private readonly fxOn: boolean;
  private fx: TdFx[] = [];
  private readonly scratch: TdPoint = { x: 0, y: 0 };

  constructor(settings: TowerDefenseSettings, options: TdEngineOptions = {}) {
    this.settings = settings;
    this.map = tdMap(settings.mapId);
    this.difficulty = TD_DIFFICULTY[settings.difficulty] ?? TD_DIFFICULTY.normal;
    this.challenge = settings.mode === "challenge" ? tdChallenge(settings.challengeId) : undefined;
    this.ground = buildRoute(this.map.path);
    this.air = buildRoute(this.map.airPath);
    this.cells = classifyCells(this.map);
    this.towerAt = new Array<TdTower | null>(this.cells.length).fill(null);
    this.gold = this.challenge?.gold ?? this.difficulty.gold;
    this.lives = this.challenge?.lives ?? this.difficulty.lives;
    this.startLives = this.lives;
    this.fxOn = options.fx === true;
  }

  // --- Queries ----------------------------------------------------------------------------------------

  /** Simulated game time (ms) at real time `t`. */
  simAt(t: number): number {
    return this.simBase + (Math.max(t, this.realBase) - this.realBase) * this.speed;
  }

  towerOn(cell: number): TdTower | null {
    return this.towerAt[cell] ?? null;
  }

  /** Why a tower can't be built here (null = it can). */
  buildBlocker(type: TdTowerType, cell: number): string | null {
    if (this.over) return "Гру завершено";
    if (!Number.isInteger(cell) || cell < 0 || cell >= this.cells.length) return "Поза картою";
    const kind = this.cells[cell];
    if (kind === "path") return "Не можна будувати на дорозі";
    if (kind === "spawn") return "Не можна будувати біля воріт";
    if (kind === "base") return "Не можна будувати на базі";
    if (kind === "decor") return "Тут перешкода";
    if (this.towerAt[cell]) return "Клітинка зайнята";
    if (!this.towerAllowed(type)) return "Ця вежа заборонена у випробуванні";
    if (this.challenge?.maxTowers !== undefined && this.towers.length >= this.challenge.maxTowers) {
      return `Не більше ${this.challenge.maxTowers} веж`;
    }
    if (this.gold < TD_TOWERS[type].levels[0].cost) return "Недостатньо золота";
    return null;
  }

  towerAllowed(type: TdTowerType): boolean {
    return !this.challenge?.towers || this.challenge.towers.includes(type);
  }

  canBuildOn(cell: number): boolean {
    return cell >= 0 && cell < this.cells.length && this.cells[cell] === "grass" && !this.towerAt[cell];
  }

  /** Waves in Classic (before continuing) / Challenge; null = unlimited. */
  get waveLimit(): number | null {
    if (this.challenge) return this.challenge.waves;
    if (this.settings.mode === "classic" && !this.continued) return TD_CLASSIC_WAVES;
    return null;
  }

  /** The next wave can be started now (also early, once the current waves finished spawning). */
  get canStartWave(): boolean {
    if (this.over || this.phase === "victory") return false;
    const limit = this.waveLimit;
    if (limit !== null && this.wave >= limit) return false;
    if (this.wave >= TD_MAX_WAVES) return false;
    return this.waves.every((w) => w.next >= w.queue.length);
  }

  /** Composition of the next wave (preview). */
  nextWaveDef(): TdWaveDef | null {
    const limit = this.waveLimit;
    if (limit !== null && this.wave >= limit) return null;
    return tdWave(this.wave + 1, this.settings.seed);
  }

  get activeBoss(): TdEnemy | null {
    return this.enemies.find((e) => e.alive && e.boss !== null) ?? null;
  }

  abilityReady(a: TdAbility): boolean {
    return this.abilityReadyAt[a] <= this.tick;
  }

  /** Remaining cooldown of an ability (ms of game time). */
  abilityCooldownMs(a: TdAbility): number {
    return Math.max(0, this.abilityReadyAt[a] - this.tick) * TD_TICK_MS;
  }

  stats(): TowerDefenseStats {
    return {
      score: this.score,
      level: Math.max(1, this.wavesCompleted),
      mode: this.settings.mode,
      difficulty: this.difficulty.code,
      difficultyLevel: this.difficulty.level,
      mapId: this.map.id,
      challengeId: this.challenge?.id ?? null,
      over: this.over,
      victory: this.victory,
      endReason: this.endReason,
      durationMs: this.t,
      gameTimeMs: this.tick * TD_TICK_MS,
      wavesCompleted: this.wavesCompleted,
      maxWave: this.wave,
      enemiesKilled: this.enemiesKilled,
      bossesKilled: this.bossesKilled,
      enemiesEscaped: this.enemiesEscaped,
      livesLost: this.startLives - this.lives,
      baseHealthRemaining: this.lives,
      towersBuilt: this.towersBuilt,
      towersUpgraded: this.towersUpgraded,
      towersSold: this.towersSold,
      goldEarned: this.goldEarned,
      goldSpent: this.goldSpent,
      goldRefunded: this.goldRefunded,
      perfectWaves: this.perfectWaves,
      maxPerfectStreak: this.maxPerfectStreak,
      abilitiesUsed: this.abilitiesUsed,
      earlyCalls: this.earlyCalls,
      challengeCompleted: this.challengeCompleted,
    };
  }

  drainFx(): TdFx[] {
    const out = this.fx;
    this.fx = [];
    return out;
  }

  // --- Time -------------------------------------------------------------------------------------------

  /**
   * Runs the simulation up to real time `t`. `maxTicks` lets the browser spread a long catch-up
   * over several frames (the outcome is the same: inputs always catch up fully first).
   * Returns true when something the HUD shows changed.
   */
  advance(t: number, maxTicks = Infinity): boolean {
    if (this.over) return false;
    const before = this.uiVersion;
    const now = Math.min(Math.max(t, this.t), TD_MAX_GAME_MS);
    this.t = now;
    const target = tdTickOf(this.simAt(now));
    let ran = 0;
    while (this.tick < target && !this.over && ran < maxTicks) {
      this.step();
      ran++;
    }
    if (!this.over && now >= TD_MAX_GAME_MS && this.tick >= target) this.end("limit");
    return this.uiVersion !== before;
  }

  // --- Input --------------------------------------------------------------------------------------------

  /**
   * Applies a player decision at real time `t` (after the simulation caught up to it).
   * Returns true and records it when accepted; rejected inputs change nothing and aren't logged.
   */
  input(action: TdAction, t: number, a = 0, b = 0): boolean {
    if (this.over) return false;
    this.advance(t);
    if (this.over) return false;
    const ok = this.apply(action, a, b);
    if (ok) {
      const e: TdEvent = { t: this.t, action };
      const n = TD_ACTION_PARAMS[action];
      if (n > 0) e.a = a;
      if (n > 1) e.b = b;
      this.events.push(e);
      this.uiVersion++;
    }
    return ok;
  }

  private apply(action: TdAction, a: number, b: number): boolean {
    switch (action) {
      case "build": return this.build(a, b);
      case "upgrade": return this.upgrade(a);
      case "sell": return this.sell(a);
      case "wave": return this.startWave(false);
      case "auto": return this.setAuto(a === 1);
      case "speed": return this.setSpeed(a);
      case "ability": return this.useAbility(a, b);
      case "target": return this.setTargeting(a, b);
      case "continue":
        if (this.phase !== "victory") return false;
        this.continued = true;
        this.phase = "build";
        this.scheduleAuto();
        return true;
      case "finish":
        if (this.phase !== "victory") return false;
        this.end("victory");
        return true;
      case "quit":
        this.end(this.victory ? "victory" : "quit");
        return true;
      default:
        return false;
    }
  }

  private build(typeIndex: number, cell: number): boolean {
    const type = TD_TOWER_TYPES[typeIndex];
    if (!type || this.buildBlocker(type, cell) !== null) return false;
    const def = TD_TOWERS[type];
    const cost = def.levels[0].cost;
    const c = cell % this.map.cols;
    const r = Math.floor(cell / this.map.cols);
    const p = cellCenter(c, r);
    const tower: TdTower = {
      id: this.nextId++, type, level: 1, cell, x: p.x, y: p.y, cooldown: 0, targeting: "first", spent: cost,
      kills: 0, damageDealt: 0, aimX: p.x, aimY: p.y - 1, lastShotTick: -1000, rampTarget: -1, rampHits: 0,
    };
    this.spend(cost);
    this.towers.push(tower);
    this.towerAt[cell] = tower;
    this.towersBuilt++;
    this.emit({ kind: "build", x: p.x, y: p.y, tower: type });
    return true;
  }

  private upgrade(cell: number): boolean {
    const tower = this.towerAt[cell];
    if (!tower) return false;
    const cost = tdUpgradeCost(tower.type, tower.level);
    if (cost === null || this.gold < cost) return false;
    this.spend(cost);
    tower.spent += cost;
    tower.level = (tower.level + 1) as 2 | 3;
    this.towersUpgraded++;
    this.emit({ kind: "upgrade", x: tower.x, y: tower.y, level: tower.level });
    return true;
  }

  private sell(cell: number): boolean {
    const tower = this.towerAt[cell];
    if (!tower || this.challenge?.noSell) return false;
    const refund = tdSellValue(tower.spent);
    this.gold += refund;
    this.goldRefunded += refund;
    this.towers = this.towers.filter((x) => x !== tower);
    this.towerAt[cell] = null;
    this.towersSold++;
    this.emit({ kind: "sell", x: tower.x, y: tower.y, gold: refund });
    return true;
  }

  private setAuto(on: boolean): boolean {
    if (this.autoWave === on) return false;
    this.autoWave = on;
    this.scheduleAuto();
    return true;
  }

  private setSpeed(s: number): boolean {
    if (!(TD_SPEEDS as readonly number[]).includes(s) || s === this.speed) return false;
    // Keep game time continuous: rebase at the current real time.
    this.simBase = this.simAt(this.t);
    this.realBase = this.t;
    this.speed = s as TdSpeed;
    return true;
  }

  private setTargeting(cell: number, index: number): boolean {
    const tower = this.towerAt[cell];
    const mode = TD_TARGETING[index];
    if (!tower || !mode || tower.targeting === mode) return false;
    tower.targeting = mode;
    return true;
  }

  private spend(amount: number) {
    this.gold -= amount;
    this.goldSpent += amount;
  }

  private earn(amount: number) {
    this.gold += amount;
    this.goldEarned += amount;
  }

  private addScore(points: number) {
    this.score += Math.round(points);
  }

  // --- Waves --------------------------------------------------------------------------------------------

  private startWave(auto: boolean): boolean {
    if (!this.canStartWave) return false;
    const early = this.waves.length > 0;
    this.wave++;
    const def = tdWave(this.wave, this.settings.seed);
    const queue: TdWaveState["queue"] = [];
    for (const group of def.groups) {
      for (let k = 0; k < group.count; k++) {
        queue.push({
          tick: this.tick + 1 + tdTickOf(group.delay + k * group.interval),
          type: group.type, elite: group.elite === true, boss: group.boss ?? null,
        });
      }
    }
    // Stable: equal ticks keep the group order.
    queue.sort((x, y) => x.tick - y.tick);
    this.waves.push({ wave: this.wave, def, queue, next: 0, alive: 0, leaked: false });
    this.phase = "wave";
    this.autoWaveAt = -1;
    if (early && !auto) {
      this.earlyCalls++;
      this.earn(TD_ECONOMY.earlyCallBonus(this.wave));
      this.addScore(TD_SCORE.earlyCall(this.wave));
    }
    this.emit({ kind: "waveStart", wave: this.wave, boss: tdWaveHasBoss(def), label: def.label });
    return true;
  }

  private scheduleAuto() {
    this.autoWaveAt = this.autoWave && this.phase === "build" && this.wave > 0 && this.canStartWave
      ? this.tick + ticks(TD_ECONOMY.autoWaveDelayMs)
      : -1;
  }

  private completeWave(w: TdWaveState) {
    this.wavesCompleted++;
    const bonus = TD_ECONOMY.waveBonus(w.wave);
    this.earn(bonus);
    this.addScore(TD_SCORE.waveClear(w.wave) * this.difficulty.score);
    if (!w.leaked) {
      this.perfectWaves++;
      this.perfectStreak++;
      this.maxPerfectStreak = Math.max(this.maxPerfectStreak, this.perfectStreak);
      this.addScore(TD_SCORE.perfectWave(w.wave) * this.difficulty.score);
    } else {
      this.perfectStreak = 0;
    }
    this.emit({ kind: "waveClear", wave: w.wave, gold: bonus, perfect: !w.leaked });

    const limit = this.waveLimit;
    if (this.waves.length === 0 && limit !== null && this.wavesCompleted >= limit) {
      this.win();
      return;
    }
    if (this.waves.length === 0) {
      this.phase = "build";
      this.scheduleAuto();
    }
  }

  private win() {
    this.victory = true;
    this.addScore(this.lives * TD_SCORE.livesOnVictory * this.difficulty.score);
    this.emit({ kind: "victory" });
    if (this.challenge) {
      this.challengeCompleted = true;
      this.addScore(TD_SCORE.challenge * this.difficulty.score);
      this.end("victory");
    } else {
      // Classic: the player decides — finish, or continue into endless waves.
      this.phase = "victory";
      this.autoWaveAt = -1;
    }
  }

  private end(reason: TdEndReason) {
    if (this.over) return;
    this.over = true;
    this.phase = "over";
    this.endReason = reason;
    if (reason === "lives") this.emit({ kind: "defeat" });
    this.uiVersion++;
  }

  // --- Abilities ----------------------------------------------------------------------------------------

  private useAbility(index: number, cell: number): boolean {
    const ability = TD_ABILITIES[index];
    if (!ability || this.challenge?.noAbilities || !this.abilityReady(ability) || this.wave === 0) return false;
    const def = TD_ABILITY_DEFS[ability];
    if (this.gold < def.cost) return false;
    let target: TdPoint = { x: 0, y: 0 };
    if (def.targeted) {
      if (!Number.isInteger(cell) || cell < 0 || cell >= this.cells.length) return false;
      target = cellCenter(cell % this.map.cols, Math.floor(cell / this.map.cols));
    }
    if (def.cost > 0) this.spend(def.cost);
    this.abilityReadyAt[ability] = this.tick + ticks(def.cooldownMs);
    this.abilitiesUsed++;
    const scale = tdAbilityScale(this.wave);
    switch (ability) {
      case "fireBomb": {
        const r2 = def.radius! * def.radius!;
        for (const e of this.enemies) {
          if (e.alive && dist2(e.x, e.y, target.x, target.y) <= r2) this.hurt(e, def.damage! * scale, "fire", null);
        }
        this.emit({ kind: "ability", ability, x: target.x, y: target.y });
        break;
      }
      case "airStrike": {
        const d0 = nearestRouteDistance(this.ground, target.x, target.y);
        const r2 = def.radius! * def.radius!;
        const points: TdPoint[] = [];
        for (const off of TD_AIR_STRIKE_OFFSETS) {
          const p = routePoint(this.ground, d0 + off, { x: 0, y: 0 });
          points.push(p);
          for (const e of this.enemies) {
            if (e.alive && dist2(e.x, e.y, p.x, p.y) <= r2) this.hurt(e, def.damage! * scale, "fire", null);
          }
        }
        this.emit({ kind: "ability", ability, x: target.x, y: target.y, points });
        break;
      }
      case "freeze":
        for (const e of this.enemies) if (e.alive) this.applySlow(e, def.slow!, def.durationMs!);
        this.freezeUntil = this.tick + ticks(def.durationMs!);
        this.emit({ kind: "ability", ability, x: 0, y: 0 });
        break;
      case "goldBonus":
        this.goldBonusUntil = this.tick + ticks(def.durationMs!);
        this.emit({ kind: "ability", ability, x: 0, y: 0 });
        break;
    }
    this.removeDead();
    return true;
  }

  // --- Simulation step ------------------------------------------------------------------------------------

  private step() {
    this.tick++;
    this.spawn();
    this.specials();
    this.move();
    if (this.over) return;
    this.statusEffects();
    this.fireTowers();
    this.moveProjectiles();
    this.removeDead();
    if (this.autoWaveAt >= 0 && this.tick >= this.autoWaveAt) {
      this.autoWaveAt = -1;
      if (this.phase === "build") this.startWave(true);
    }
    // A heartbeat keeps cooldown bars moving in the HUD even when nothing else happens.
    if (this.tick % 10 === 0) this.uiVersion++;
  }

  private spawn() {
    for (const w of this.waves) {
      while (w.next < w.queue.length && w.queue[w.next]!.tick <= this.tick) {
        const s = w.queue[w.next++]!;
        this.addEnemy(w, s.type, s.elite, s.boss, 0, false);
        if (s.boss) this.emit({ kind: "bossSpawn", boss: s.boss });
      }
    }
  }

  private addEnemy(w: TdWaveState, type: TdMinionType | "boss", elite: boolean, boss: TdBossKind | null, dist: number, summoned: boolean) {
    const base = type === "boss" ? TD_BOSSES[boss ?? "warlord"] : TD_ENEMIES[type];
    const wave = w.wave;
    const d = this.difficulty;
    const hpMul = (type === "boss" ? TD_SCALING.bossHp(wave) : TD_SCALING.hp(wave)) * d.enemyHp * (elite ? TD_ELITE.hp : 1);
    const maxHp = Math.round(base.hp * hpMul);
    const route = base.flying ? this.air : this.ground;
    const p = routePoint(route, dist, { x: 0, y: 0 });
    const bossDef = type === "boss" ? TD_BOSSES[boss ?? "warlord"] : null;
    const healDef = type !== "boss" ? TD_ENEMIES[type].heal : undefined;
    const e: TdEnemy = {
      id: this.nextId++, type, boss: type === "boss" ? (boss ?? "warlord") : null, elite, summoned, wave,
      hp: maxHp, maxHp,
      armor: Math.min(0.85, base.armor + (elite ? TD_ELITE.armor : 0)),
      speed: base.speed * TD_SCALING.speed(wave) * d.enemySpeed * (elite ? TD_ELITE.speed : 1),
      reward: Math.max(1, Math.floor(base.reward * TD_SCALING.reward(wave) * d.reward * (elite ? TD_ELITE.reward : 1) * (summoned ? 0.5 : 1))),
      score: Math.round(base.score * TD_SCALING.score(wave) * d.score * (elite ? TD_ELITE.score : 1) * (summoned ? 0.5 : 1)),
      damage: base.damage, radius: base.radius, flying: base.flying, slowResist: base.slowResist ?? 0,
      dist, x: p.x, y: p.y, px: p.x, py: p.y, alive: true,
      slow: 0, slowUntil: 0, stunUntil: 0, poisonDps: 0, poisonUntil: 0, vulnerable: 0, vulnerableUntil: 0, shieldUntil: 0,
      healCd: healDef ? ticks(healDef.every / 2) : 0,
      summonCd: bossDef?.summon ? ticks(bossDef.summon.every) : 0,
      shieldCd: bossDef?.shield ? ticks(bossDef.shield.every / 2) : 0,
      hitTick: -100,
    };
    this.enemies.push(e);
    w.alive++;
    return e;
  }

  /** Healers heal, bosses summon / shield / regenerate. */
  private specials() {
    const count = this.enemies.length;
    for (let i = 0; i < count; i++) {
      const e = this.enemies[i]!;
      if (!e.alive) continue;
      if (e.type === "healer") {
        const heal = TD_ENEMIES.healer.heal!;
        if (--e.healCd <= 0) {
          e.healCd = ticks(heal.every);
          const r2 = heal.radius * heal.radius;
          let healed = false;
          for (const o of this.enemies) {
            if (o === e || !o.alive || o.hp >= o.maxHp || dist2(o.x, o.y, e.x, e.y) > r2) continue;
            o.hp = Math.min(o.maxHp, o.hp + o.maxHp * heal.share * (o.boss ? 0.25 : 1));
            healed = true;
          }
          if (healed) this.emit({ kind: "heal", x: e.x, y: e.y, radius: heal.radius });
        }
      }
      if (e.boss) {
        const def = TD_BOSSES[e.boss];
        if (def.summon && --e.summonCd <= 0) {
          e.summonCd = ticks(def.summon.every);
          const w = this.waves.find((x) => x.wave === e.wave);
          if (w) {
            for (let k = 0; k < def.summon.count; k++) {
              this.addEnemy(w, def.summon.type, false, null, Math.max(0, e.dist - 22 * (k + 1)), true);
            }
            this.emit({ kind: "summon", x: e.x, y: e.y });
          }
        }
        if (def.shield && --e.shieldCd <= 0) {
          e.shieldCd = ticks(def.shield.every);
          e.shieldUntil = this.tick + ticks(def.shield.duration);
          this.emit({ kind: "shield", x: e.x, y: e.y });
        }
        if (def.regen) e.hp = Math.min(e.maxHp, e.hp + e.maxHp * def.regen * TD_DT);
      }
    }
  }

  private move() {
    for (const e of this.enemies) {
      if (!e.alive) continue;
      e.px = e.x;
      e.py = e.y;
      if (e.stunUntil > this.tick) continue;
      const slow = e.slowUntil > this.tick ? e.slow : 0;
      e.dist += e.speed * (1 - slow) * TD_DT;
      const route = e.flying ? this.air : this.ground;
      if (e.dist >= route.length) {
        this.leak(e);
        if (this.over) return;
        continue;
      }
      routePoint(route, e.dist, this.scratch);
      e.x = this.scratch.x;
      e.y = this.scratch.y;
    }
  }

  private leak(e: TdEnemy) {
    e.alive = false;
    this.enemiesEscaped++;
    this.lives = Math.max(0, this.lives - e.damage);
    const w = this.waves.find((x) => x.wave === e.wave);
    if (w) w.leaked = true;
    this.emit({ kind: "leak", damage: e.damage, boss: e.boss !== null });
    this.uiVersion++;
    if (this.lives <= 0) {
      this.removeDead();
      this.end("lives");
    }
  }

  private statusEffects() {
    for (const e of this.enemies) {
      if (e.alive && e.poisonUntil > this.tick) this.hurt(e, e.poisonDps * TD_DT, "poison", null, false);
    }
  }

  private applySlow(e: TdEnemy, slow: number, ms: number) {
    const eff = slow * (1 - e.slowResist);
    const active = e.slowUntil > this.tick ? e.slow : 0;
    const until = this.tick + ticks(ms);
    if (eff > active) {
      e.slow = eff;
      e.slowUntil = until;
    } else if (eff === active && until > e.slowUntil) {
      e.slowUntil = until;
    }
  }

  /** Poison never stacks: the strongest active poison wins, a re-application refreshes it. */
  private applyPoison(e: TdEnemy, dps: number, ms: number, vulnerability: number) {
    const active = e.poisonUntil > this.tick ? e.poisonDps : 0;
    const until = this.tick + ticks(ms);
    if (dps > active) {
      e.poisonDps = dps;
      e.poisonUntil = until;
    } else if (dps === active && until > e.poisonUntil) {
      e.poisonUntil = until;
    }
    if (vulnerability > 0) {
      e.vulnerable = Math.max(e.vulnerableUntil > this.tick ? e.vulnerable : 0, vulnerability);
      e.vulnerableUntil = Math.max(e.vulnerableUntil, until);
    }
  }

  private stun(e: TdEnemy, ms: number) {
    if (e.boss) return;
    e.stunUntil = Math.max(e.stunUntil, this.tick + ticks(ms));
  }

  /** Applies damage after armor, vulnerability and boss shields; kills at 0 HP. */
  private hurt(e: TdEnemy, raw: number, type: TdDamageType, tower: TdTower | null, flash = true): number {
    if (!e.alive) return 0;
    let dmg = raw * (1 - e.armor * (1 - TD_ARMOR_PIERCE[type]));
    if (e.vulnerableUntil > this.tick) dmg *= 1 + e.vulnerable;
    if (e.boss && e.shieldUntil > this.tick) dmg *= TD_BOSSES[e.boss].shield?.factor ?? 1;
    e.hp -= dmg;
    if (flash) e.hitTick = this.tick;
    if (tower) tower.damageDealt += dmg;
    if (e.hp <= 0) this.kill(e, tower);
    return dmg;
  }

  private kill(e: TdEnemy, tower: TdTower | null) {
    e.alive = false;
    e.hp = 0;
    this.enemiesKilled++;
    if (e.boss) this.bossesKilled++;
    if (tower) tower.kills++;
    const mul = (this.goldBonusUntil > this.tick ? TD_ABILITY_DEFS.goldBonus.rewardMul! : 1) * (this.challenge?.rewardMul ?? 1);
    const gold = Math.max(1, Math.floor(e.reward * mul));
    this.earn(gold);
    this.addScore(e.score);
    this.emit({ kind: "kill", x: e.x, y: e.y, enemy: e.type, boss: e.boss, gold });
    this.uiVersion++;
  }

  /** Drops dead enemies and finishes waves whose enemies are all gone. */
  private removeDead() {
    if (this.enemies.some((e) => !e.alive)) {
      for (const e of this.enemies) {
        if (e.alive) continue;
        const w = this.waves.find((x) => x.wave === e.wave);
        if (w) w.alive--;
      }
      this.enemies = this.enemies.filter((e) => e.alive);
    }
    if (this.over) return;
    for (const w of [...this.waves]) {
      if (w.next >= w.queue.length && w.alive === 0) {
        this.waves = this.waves.filter((x) => x !== w);
        this.completeWave(w);
        if (this.over) return;
      }
    }
  }

  // --- Towers -------------------------------------------------------------------------------------------

  private fireTowers() {
    for (const tower of this.towers) {
      if (tower.cooldown > 0) tower.cooldown--;
      if (tower.cooldown > 0) continue;
      const def = TD_TOWERS[tower.type];
      const stats = def.levels[tower.level - 1]!;
      const targets = this.selectTargets(tower, stats.range, def.air, stats.targets ?? 1);
      if (targets.length === 0) continue;
      tower.cooldown = ticks(stats.interval);
      tower.lastShotTick = this.tick;
      tower.aimX = targets[0]!.x;
      tower.aimY = targets[0]!.y;
      switch (def.attack) {
        case "arrow":
          for (const e of targets) this.launch(tower, e, stats, true);
          break;
        case "shell":
        case "venom":
          this.launch(tower, targets[0]!, stats, false);
          break;
        case "frost":
          for (const e of targets) {
            this.hurt(e, stats.damage, def.damageType, tower);
            if (e.alive) this.applySlow(e, stats.slow ?? 0, stats.slowMs ?? 0);
            this.emit({ kind: "frost", x: tower.x, y: tower.y, tx: e.x, ty: e.y });
          }
          break;
        case "beam": {
          const e = targets[0]!;
          if (stats.rampPerHit) {
            tower.rampHits = tower.rampTarget === e.id ? tower.rampHits + 1 : 0;
            tower.rampTarget = e.id;
          }
          const power = 1 + Math.min(stats.rampMax ?? 0, tower.rampHits * (stats.rampPerHit ?? 0));
          this.hurt(e, stats.damage * power, def.damageType, tower);
          this.emit({ kind: "beam", towerId: tower.id, x: tower.x, y: tower.y, tx: e.x, ty: e.y, power });
          break;
        }
        case "chain":
          this.chainLightning(tower, targets[0]!, stats);
          break;
      }
    }
  }

  /** The `n` best enemies in range by the tower's targeting rule (ties: older enemy first). */
  private selectTargets(tower: TdTower, range: number, air: boolean, n: number): TdEnemy[] {
    const r2 = range * range;
    const found: { e: TdEnemy; key: number }[] = [];
    for (const e of this.enemies) {
      if (!e.alive || (e.flying && !air)) continue;
      const d2 = dist2(e.x, e.y, tower.x, tower.y);
      if (d2 > r2) continue;
      const remaining = (e.flying ? this.air.length : this.ground.length) - e.dist;
      // Smaller key = better target.
      const key = tower.targeting === "first" ? remaining
        : tower.targeting === "last" ? -remaining
        : tower.targeting === "strong" ? -e.hp
        : d2;
      found.push({ e, key });
    }
    found.sort((x, y) => x.key - y.key || x.e.id - y.e.id);
    return found.slice(0, n).map((f) => f.e);
  }

  private launch(tower: TdTower, e: TdEnemy, stats: TdTowerLevel, homing: boolean) {
    const def = TD_TOWERS[tower.type];
    this.projectiles.push({
      id: this.nextId++, kind: def.attack, towerId: tower.id, x: tower.x, y: tower.y - 10, px: tower.x, py: tower.y - 10,
      targetId: homing ? e.id : -1, tx: e.x, ty: e.y, speed: def.projectileSpeed, damage: stats.damage, damageType: def.damageType,
      stats,
    });
    this.emit({ kind: "shot", attack: def.attack, towerId: tower.id, x: tower.x, y: tower.y, tx: e.x, ty: e.y });
  }

  private moveProjectiles() {
    if (this.projectiles.length === 0) return;
    const keep: TdProjectile[] = [];
    for (const p of this.projectiles) {
      p.px = p.x;
      p.py = p.y;
      if (p.targetId !== -1) {
        const target = this.enemies.find((e) => e.id === p.targetId && e.alive);
        if (target) {
          p.tx = target.x;
          p.ty = target.y;
        } else {
          p.targetId = -2; // target gone: the arrow lands where it was heading
        }
      }
      const dx = p.tx - p.x;
      const dy = p.ty - p.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      const stepLen = p.speed * TD_DT;
      if (d <= stepLen) {
        p.x = p.tx;
        p.y = p.ty;
        this.impact(p);
        continue;
      }
      p.x += (dx / d) * stepLen;
      p.y += (dy / d) * stepLen;
      keep.push(p);
    }
    this.projectiles = keep;
  }

  private impact(p: TdProjectile) {
    const tower = this.towers.find((x) => x.id === p.towerId) ?? null;
    const s = p.stats;
    if (p.kind === "arrow") {
      if (p.targetId >= 0) {
        const e = this.enemies.find((x) => x.id === p.targetId && x.alive);
        if (e) this.hurt(e, p.damage, p.damageType, tower);
      }
      return;
    }
    const radius = s.splash ?? 40;
    const r2 = radius * radius;
    for (const e of this.enemies) {
      if (!e.alive || e.flying) continue;
      const d2 = dist2(e.x, e.y, p.x, p.y);
      if (d2 > r2 + e.radius * e.radius) continue;
      if (p.kind === "shell") {
        this.hurt(e, p.damage, p.damageType, tower);
        if (e.alive && s.stunMs) this.stun(e, s.stunMs);
      } else {
        this.hurt(e, p.damage, p.damageType, tower);
        if (e.alive) this.applyPoison(e, s.poisonDps ?? 0, s.poisonMs ?? 0, s.vulnerability ?? 0);
      }
    }
    this.emit({ kind: "impact", attack: p.kind, x: p.x, y: p.y, radius });
  }

  private chainLightning(tower: TdTower, first: TdEnemy, stats: TdTowerLevel) {
    const hit = new Set<number>();
    const points: TdPoint[] = [{ x: tower.x, y: tower.y - 14 }];
    let current: TdEnemy | null = first;
    let damage = stats.damage;
    const r2 = TD_CHAIN_RANGE * TD_CHAIN_RANGE;
    for (let jump = 0; current && jump <= (stats.chains ?? 0); jump++) {
      hit.add(current.id);
      points.push({ x: current.x, y: current.y });
      const from: TdEnemy = current;
      this.hurt(from, damage, "electric", tower);
      if (from.alive && stats.stunMs) this.stun(from, stats.stunMs);
      damage *= stats.falloff ?? 0.75;
      let next: TdEnemy | null = null;
      let best = Infinity;
      for (const e of this.enemies) {
        if (!e.alive || hit.has(e.id)) continue;
        const d2 = dist2(e.x, e.y, from.x, from.y);
        if (d2 <= r2 && d2 < best) {
          best = d2;
          next = e;
        }
      }
      current = next;
    }
    this.emit({ kind: "chain", points });
  }

  private emit(fx: TdFx) {
    if (this.fxOn) this.fx.push(fx);
  }
}

const dist2 = (ax: number, ay: number, bx: number, by: number) => {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
};

// --- Replay -------------------------------------------------------------------------------------------

/** Rebuilds a game from its log (inputs applied in order) and runs it to real time `untilMs`. */
export function restoreTowerDefense(settings: TowerDefenseSettings, events: readonly TdEvent[], untilMs?: number): TowerDefenseGame {
  const game = new TowerDefenseGame(settings);
  for (const e of events) {
    if (game.over) break;
    game.input(e.action, e.t, e.a ?? 0, e.b ?? 0);
  }
  if (untilMs !== undefined) game.advance(untilMs);
  return game;
}

/** Replays a finished game and returns the authoritative stats. */
export function replayTowerDefense(settings: TowerDefenseSettings, events: readonly TdEvent[], untilMs: number): TowerDefenseStats {
  return restoreTowerDefense(settings, events, untilMs).stats();
}
