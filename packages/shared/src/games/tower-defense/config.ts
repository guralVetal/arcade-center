/**
 * Tower Defense configuration: towers, enemies, difficulties, modes, challenges, abilities,
 * economy and scoring. Everything that is balance lives here (not in the engine), so it can be
 * tuned — or a tower / enemy added — without touching the simulation.
 *
 * Units: world pixels (one map cell = `TD_CELL` px), milliseconds, fractions (0…1).
 */

/** One map cell in world pixels. */
export const TD_CELL = 48;
/** Simulation step (ms of game time). The simulation always advances in whole ticks. */
export const TD_TICK_MS = 25;
/** Seconds per tick (pre-computed so the engine never divides by 1000 per tick). */
export const TD_DT = TD_TICK_MS / 1000;
/** Speed multipliers the player can pick. */
export const TD_SPEEDS = [1, 2, 3] as const;
export type TdSpeed = (typeof TD_SPEEDS)[number];
/** A game is ended after this much real play time (protects the server's replay). */
export const TD_MAX_GAME_MS = 4 * 60 * 60 * 1000;
/** Hard cap on waves (endless) — far beyond what is survivable, protects the replay. */
export const TD_MAX_WAVES = 300;

// --- Damage --------------------------------------------------------------------------------

export type TdDamageType = "physical" | "magic" | "energy" | "electric" | "poison" | "fire";

/**
 * Share of an enemy's armor each damage type ignores. Effective damage =
 * damage × (1 − armor × (1 − pierce)). Lasers and lightning are the answer to armored enemies.
 */
export const TD_ARMOR_PIERCE: Record<TdDamageType, number> = {
  physical: 0,
  magic: 0.5,
  energy: 0.8,
  electric: 0.6,
  poison: 1,
  fire: 0.5,
};

// --- Towers --------------------------------------------------------------------------------

export const TD_TOWER_TYPES = ["archer", "cannon", "ice", "laser", "poison", "tesla"] as const;
export type TdTowerType = (typeof TD_TOWER_TYPES)[number];

/** How a tower delivers its attack. */
export type TdAttackKind = "arrow" | "shell" | "frost" | "beam" | "venom" | "chain";

export interface TdTowerLevel {
  /** Gold to reach this level (level 1: build cost). */
  cost: number;
  damage: number;
  range: number;
  /** Time between attacks (ms). */
  interval: number;
  /** Arrows per volley / enemies hit by one frost pulse. */
  targets?: number;
  /** Cannon: explosion radius. Poison: cloud radius. */
  splash?: number;
  /** Ice: speed reduction (0.4 = 40% slower) and how long it lasts. */
  slow?: number;
  slowMs?: number;
  /** Poison: damage per second and duration. */
  poisonDps?: number;
  poisonMs?: number;
  /** Poison L3: poisoned enemies take this much extra damage from every source. */
  vulnerability?: number;
  /** Tesla: extra enemies the lightning jumps to, and damage kept per jump. */
  chains?: number;
  falloff?: number;
  /** Laser L3: extra damage per consecutive hit on the same target (and its cap). */
  rampPerHit?: number;
  rampMax?: number;
  /** Stun on hit (ms), never against bosses. */
  stunMs?: number;
  /** Short description of what this level adds (UI). */
  perk: string;
}

export interface TdTowerDef {
  type: TdTowerType;
  name: string;
  nameUk: string;
  description: string;
  icon: string;
  color: string;
  /** Hotkey 1…6. */
  key: string;
  attack: TdAttackKind;
  damageType: TdDamageType;
  /** Can hit flying enemies. */
  air: boolean;
  /** Projectile speed (px/s); 0 = instant hit. */
  projectileSpeed: number;
  levels: readonly [TdTowerLevel, TdTowerLevel, TdTowerLevel];
}

export const TD_TOWERS: Record<TdTowerType, TdTowerDef> = {
  archer: {
    type: "archer", name: "Archer Tower", nameUk: "Лучник", icon: "🏹", color: "#a3e635", key: "1",
    description: "Дешева базова вежа: швидкі стріли по одній цілі, б'є і наземних, і літаючих.",
    attack: "arrow", damageType: "physical", air: true, projectileSpeed: 520,
    levels: [
      { cost: 60, damage: 12, range: 120, interval: 800, targets: 1, perk: "Базова вежа" },
      { cost: 55, damage: 19, range: 132, interval: 700, targets: 1, perk: "Гостріші стріли, більший радіус" },
      { cost: 100, damage: 27, range: 145, interval: 600, targets: 2, perk: "Подвійний постріл — дві цілі одночасно" },
    ],
  },
  cannon: {
    type: "cannon", name: "Cannon Tower", nameUk: "Гарматна вежа", icon: "💣", color: "#f97316", key: "2",
    description: "Повільна, але потужна артилерія: вибух уражає групу наземних ворогів.",
    attack: "shell", damageType: "physical", air: false, projectileSpeed: 300,
    levels: [
      { cost: 110, damage: 45, range: 105, interval: 2000, splash: 50, perk: "Вибух по площі" },
      { cost: 95, damage: 68, range: 112, interval: 1850, splash: 58, perk: "Потужніші снаряди" },
      { cost: 160, damage: 98, range: 122, interval: 1700, splash: 70, stunMs: 450, perk: "Контузія: оглушує ворогів у вибуху" },
    ],
  },
  ice: {
    type: "ice", name: "Ice Tower", nameUk: "Крижана вежа", icon: "❄️", color: "#67e8f9", key: "3",
    description: "Сповільнює кількох ворогів одночасно — найкраща підтримка для інших веж.",
    attack: "frost", damageType: "magic", air: true, projectileSpeed: 0,
    levels: [
      { cost: 90, damage: 5, range: 115, interval: 1200, targets: 2, slow: 0.4, slowMs: 1500, perk: "Сповільнення на 40%" },
      { cost: 75, damage: 8, range: 122, interval: 1100, targets: 3, slow: 0.5, slowMs: 1800, perk: "Три цілі, сповільнення 50%" },
      { cost: 125, damage: 12, range: 132, interval: 1000, targets: 4, slow: 0.6, slowMs: 2200, perk: "Глибока заморозка: 4 цілі, −60%" },
    ],
  },
  laser: {
    type: "laser", name: "Laser Tower", nameUk: "Лазерна вежа", icon: "🔆", color: "#f43f5e", key: "4",
    description: "Швидкий промінь, що пробиває 80% броні. Дорога, але незамінна проти броньованих.",
    attack: "beam", damageType: "energy", air: true, projectileSpeed: 0,
    levels: [
      { cost: 160, damage: 18, range: 145, interval: 350, perk: "Пробиває броню" },
      { cost: 135, damage: 26, range: 155, interval: 320, perk: "Посилений промінь" },
      { cost: 210, damage: 36, range: 165, interval: 280, rampPerHit: 0.12, rampMax: 1, perk: "Фокусування: +12% за кожне влучання в ту саму ціль (до ×2)" },
    ],
  },
  poison: {
    type: "poison", name: "Poison Tower", nameUk: "Отруйна вежа", icon: "☠️", color: "#84cc16", key: "5",
    description: "Отруйна хмара уражає групу наземних ворогів; отрута ігнорує броню й не накопичується.",
    attack: "venom", damageType: "poison", air: false, projectileSpeed: 240,
    levels: [
      { cost: 130, damage: 4, range: 125, interval: 1000, splash: 45, poisonDps: 9, poisonMs: 4000, perk: "Отрута 9/с протягом 4 с" },
      { cost: 105, damage: 6, range: 130, interval: 950, splash: 52, poisonDps: 15, poisonMs: 4500, perk: "Сильніша отрута, ширша хмара" },
      { cost: 165, damage: 8, range: 138, interval: 900, splash: 60, poisonDps: 23, poisonMs: 5000, vulnerability: 0.15, perk: "Корозія: отруєні отримують +15% шкоди" },
    ],
  },
  tesla: {
    type: "tesla", name: "Tesla Tower", nameUk: "Електрична вежа", icon: "⚡", color: "#a78bfa", key: "6",
    description: "Ланцюгова блискавка перескакує між ворогами — ідеальна проти щільних груп.",
    attack: "chain", damageType: "electric", air: true, projectileSpeed: 0,
    levels: [
      { cost: 180, damage: 22, range: 110, interval: 1300, chains: 3, falloff: 0.75, perk: "Ланцюг на 3 додаткові цілі" },
      { cost: 145, damage: 31, range: 116, interval: 1200, chains: 4, falloff: 0.78, perk: "Ланцюг на 4 цілі" },
      { cost: 225, damage: 44, range: 126, interval: 1100, chains: 6, falloff: 0.8, stunMs: 300, perk: "Буря: 6 стрибків і короткий шок" },
    ],
  },
};

export const TD_MAX_TOWER_LEVEL = 3;
/** Share of everything invested in a tower that selling returns. */
export const TD_SELL_REFUND = 0.6;
/** How far Tesla lightning jumps between enemies. */
export const TD_CHAIN_RANGE = 85;

export const TD_TARGETING = ["first", "last", "strong", "close"] as const;
export type TdTargeting = (typeof TD_TARGETING)[number];
export const TD_TARGETING_LABELS: Record<TdTargeting, string> = {
  first: "Перший", last: "Останній", strong: "Найсильніший", close: "Найближчий",
};

// --- Enemies -------------------------------------------------------------------------------

export const TD_ENEMY_TYPES = ["basic", "fast", "tank", "armored", "healer", "flying", "boss"] as const;
export type TdEnemyType = (typeof TD_ENEMY_TYPES)[number];

export const TD_BOSS_KINDS = ["warlord", "juggernaut", "overlord"] as const;
export type TdBossKind = (typeof TD_BOSS_KINDS)[number];

export interface TdEnemyDef {
  type: TdEnemyType;
  name: string;
  nameUk: string;
  description: string;
  color: string;
  hp: number;
  /** px per second. */
  speed: number;
  /** 0…1 share of physical damage blocked. */
  armor: number;
  /** Gold for a kill. */
  reward: number;
  /** Score for a kill. */
  score: number;
  /** Lives lost when it reaches the base. */
  damage: number;
  /** Collision / drawing radius (px). */
  radius: number;
  flying: boolean;
  /** Share of slows ignored (bosses). */
  slowResist?: number;
  /** Healer: heals allies around it. */
  heal?: { every: number; radius: number; share: number };
}

export const TD_ENEMIES: Record<Exclude<TdEnemyType, "boss">, TdEnemyDef> = {
  basic: {
    type: "basic", name: "Grunt", nameUk: "Звичайний", color: "#ef4444",
    description: "Середня швидкість, мало здоров'я.",
    hp: 46, speed: 50, armor: 0, reward: 6, score: 10, damage: 1, radius: 10, flying: false,
  },
  fast: {
    type: "fast", name: "Runner", nameUk: "Швидкий", color: "#facc15",
    description: "Дуже швидкий, але слабкий — повільні вежі часто промахуються.",
    hp: 30, speed: 98, armor: 0, reward: 6, score: 12, damage: 1, radius: 8, flying: false,
  },
  tank: {
    type: "tank", name: "Brute", nameUk: "Танк", color: "#78716c",
    description: "Повільний велетень з величезним запасом здоров'я.",
    hp: 270, speed: 31, armor: 0.2, reward: 20, score: 40, damage: 3, radius: 15, flying: false,
  },
  armored: {
    type: "armored", name: "Knight", nameUk: "Броньований", color: "#94a3b8",
    description: "Броня блокує 60% фізичної шкоди. Лазер і Tesla — найкраща відповідь.",
    hp: 120, speed: 43, armor: 0.6, reward: 14, score: 30, damage: 2, radius: 12, flying: false,
  },
  healer: {
    type: "healer", name: "Shaman", nameUk: "Цілитель", color: "#22c55e",
    description: "Періодично лікує ворогів поруч. Пріоритетна ціль!",
    hp: 95, speed: 45, armor: 0.1, reward: 16, score: 35, damage: 1, radius: 11, flying: false,
    heal: { every: 2500, radius: 90, share: 0.12 },
  },
  flying: {
    type: "flying", name: "Wyvern", nameUk: "Літаючий", color: "#c084fc",
    description: "Летить напряму до бази над перешкодами. Його бачать лише вежі з ППО.",
    hp: 72, speed: 66, armor: 0, reward: 10, score: 25, damage: 2, radius: 11, flying: true,
  },
};

export interface TdBossDef extends Omit<TdEnemyDef, "type" | "heal"> {
  kind: TdBossKind;
  /** Spawns minions around itself. */
  summon?: { every: number; type: Exclude<TdEnemyType, "boss">; count: number };
  /** Periodic shield: incoming damage × `factor` for `duration` every `every` ms. */
  shield?: { every: number; duration: number; factor: number };
  /** Regenerates this share of max HP per second. */
  regen?: number;
  /** Ability description for the boss warning. */
  ability: string;
}

export const TD_BOSSES: Record<TdBossKind, TdBossDef> = {
  warlord: {
    kind: "warlord", name: "Orc Warlord", nameUk: "Воєвода", color: "#dc2626",
    description: "Ватажок орди.", ability: "Кожні 7 с кличе трьох воїнів.",
    hp: 2600, speed: 24, armor: 0.3, reward: 220, score: 1500, damage: 6, radius: 22, flying: false, slowResist: 0.4,
    summon: { every: 7000, type: "basic", count: 3 },
  },
  juggernaut: {
    kind: "juggernaut", name: "Iron Juggernaut", nameUk: "Залізний колос", color: "#64748b",
    description: "Важкоброньована машина.", ability: "Періодично вмикає щит (−75% шкоди), стійкий до сповільнення.",
    hp: 3200, speed: 22, armor: 0.45, reward: 320, score: 2500, damage: 8, radius: 24, flying: false, slowResist: 0.6,
    shield: { every: 9000, duration: 2500, factor: 0.25 },
  },
  overlord: {
    kind: "overlord", name: "Shadow Overlord", nameUk: "Темний володар", color: "#7c3aed",
    description: "Повелитель тіней.", ability: "Регенерує, кличе швидких слуг і вмикає тіньовий щит.",
    hp: 6200, speed: 21, armor: 0.35, reward: 600, score: 6000, damage: 15, radius: 26, flying: false, slowResist: 0.5,
    regen: 0.008,
    summon: { every: 8000, type: "fast", count: 4 },
    shield: { every: 12000, duration: 2000, factor: 0.3 },
  },
};

/** Elite ("посилені") enemies: tougher, armored, worth more. */
export const TD_ELITE = { hp: 1.45, armor: 0.12, speed: 1.08, reward: 1.35, score: 1.5 } as const;

/**
 * Per-wave growth of enemies. HP grows faster than rewards, so towers must be upgraded and
 * placed well rather than simply spammed.
 */
export const TD_SCALING = {
  hp: (wave: number) => 1 + 0.12 * (wave - 1) + 0.0065 * (wave - 1) * (wave - 1),
  /** Bosses already have hand-tuned HP: they grow slower. */
  bossHp: (wave: number) => 1 + 0.045 * (wave - 10 > 0 ? wave - 10 : 0) + 0.0012 * (wave > 30 ? (wave - 30) * (wave - 30) : 0),
  speed: (wave: number) => 1 + Math.min(0.25, 0.004 * (wave - 1)),
  reward: (wave: number) => 1 + 0.015 * (wave - 1),
  score: (wave: number) => 1 + 0.05 * (wave - 1),
} as const;

// --- Difficulty ----------------------------------------------------------------------------

export const TD_DIFFICULTIES = ["easy", "normal", "hard"] as const;
export type TdDifficulty = (typeof TD_DIFFICULTIES)[number];

export interface TdDifficultyDef {
  code: TdDifficulty;
  /** Stored as `game_results.difficulty` (also drives the XP multiplier). */
  level: 1 | 2 | 3;
  title: string;
  titleUk: string;
  lives: number;
  gold: number;
  enemyHp: number;
  enemySpeed: number;
  reward: number;
  score: number;
}

export const TD_DIFFICULTY: Record<TdDifficulty, TdDifficultyDef> = {
  easy: { code: "easy", level: 1, title: "Easy", titleUk: "Легко", lives: 30, gold: 400, enemyHp: 0.8, enemySpeed: 0.9, reward: 1.2, score: 0.8 },
  normal: { code: "normal", level: 2, title: "Normal", titleUk: "Нормально", lives: 20, gold: 300, enemyHp: 1, enemySpeed: 1, reward: 1, score: 1 },
  hard: { code: "hard", level: 3, title: "Hard", titleUk: "Важко", lives: 10, gold: 250, enemyHp: 1.2, enemySpeed: 1.08, reward: 0.85, score: 1.35 },
};

export const tdDifficultyByLevel = (level: number): TdDifficultyDef =>
  TD_DIFFICULTIES.map((d) => TD_DIFFICULTY[d]).find((d) => d.level === level) ?? TD_DIFFICULTY.normal;

// --- Modes & challenges --------------------------------------------------------------------

export const TD_MODES = ["classic", "endless", "challenge"] as const;
export type TdMode = (typeof TD_MODES)[number];

export const TD_MODE_INFO: Record<TdMode, { title: string; description: string }> = {
  classic: { title: "Classic", description: "30 хвиль із босами. Перемога після 30-ї — далі можна грати в нескінченному режимі." },
  endless: { title: "Endless", description: "Нескінченні хвилі зі зростаючою складністю. Протримайтеся якомога довше." },
  challenge: { title: "Challenge", description: "Випробування з особливими умовами: обмежене золото, вежі чи заборона продажу." },
};

/** Classic Mode: waves to win. */
export const TD_CLASSIC_WAVES = 30;

export interface TdChallengeDef {
  id: string;
  title: string;
  description: string;
  icon: string;
  /** Waves to clear for the win. */
  waves: number;
  /** Overrides the difficulty's starting gold. */
  gold?: number;
  /** Overrides the difficulty's lives. */
  lives?: number;
  /** Most towers standing at once. */
  maxTowers?: number;
  /** Only these tower types may be built. */
  towers?: readonly TdTowerType[];
  noSell?: boolean;
  /** Gold reward multiplier for kills. */
  rewardMul?: number;
  /** Abilities disabled. */
  noAbilities?: boolean;
}

export const TD_CHALLENGES: readonly TdChallengeDef[] = [
  {
    id: "frugal", title: "Скупий генерал", icon: "🪙",
    description: "10 хвиль, лише 150 золота на старті й половинна нагорода за ворогів.",
    waves: 10, gold: 150, rewardMul: 0.5,
  },
  {
    id: "trio", title: "Три вежі", icon: "🗼",
    description: "Пройдіть 15 хвиль, маючи щонайбільше 3 вежі одночасно.",
    waves: 15, maxTowers: 3, gold: 500,
  },
  {
    id: "no-retreat", title: "Без відступу", icon: "🚫",
    description: "15 хвиль без продажу веж і без спеціальних здібностей.",
    waves: 15, noSell: true, noAbilities: true,
  },
  {
    id: "elements", title: "Стихії", icon: "🌀",
    description: "20 хвиль, дозволені лише Крижана, Отруйна та Електрична вежі.",
    waves: 20, towers: ["ice", "poison", "tesla"], gold: 400,
  },
];

export const tdChallenge = (id: string | undefined): TdChallengeDef | undefined =>
  TD_CHALLENGES.find((c) => c.id === id);

// --- Abilities -----------------------------------------------------------------------------

export const TD_ABILITIES = ["fireBomb", "freeze", "airStrike", "goldBonus"] as const;
export type TdAbility = (typeof TD_ABILITIES)[number];

export interface TdAbilityDef {
  code: TdAbility;
  name: string;
  nameUk: string;
  icon: string;
  description: string;
  /** Hotkey. */
  key: string;
  cooldownMs: number;
  /** Gold cost per use (0 = free). */
  cost: number;
  /** Needs a target point on the map. */
  targeted: boolean;
  radius?: number;
  damage?: number;
  durationMs?: number;
  slow?: number;
  /** Gold Bonus: kill reward multiplier. */
  rewardMul?: number;
}

export const TD_ABILITY_DEFS: Record<TdAbility, TdAbilityDef> = {
  fireBomb: {
    code: "fireBomb", name: "Fire Bomb", nameUk: "Вогняна бомба", icon: "🔥", key: "Q",
    description: "Вибух у вибраній точці: велика шкода всім ворогам у радіусі.",
    cooldownMs: 40_000, cost: 0, targeted: true, radius: 85, damage: 170,
  },
  freeze: {
    code: "freeze", name: "Freeze", nameUk: "Заморожування", icon: "🧊", key: "W",
    description: "Майже зупиняє всіх ворогів на карті на 3,5 с (боси частково стійкі).",
    cooldownMs: 60_000, cost: 0, targeted: false, durationMs: 3500, slow: 0.9,
  },
  airStrike: {
    code: "airStrike", name: "Air Strike", nameUk: "Авіаудар", icon: "✈️", key: "E",
    description: "П'ять бомб уздовж маршруту біля вибраної точки.",
    cooldownMs: 50_000, cost: 0, targeted: true, radius: 55, damage: 110,
  },
  goldBonus: {
    code: "goldBonus", name: "Gold Bonus", nameUk: "Золотий бонус", icon: "💰", key: "R",
    description: "20 с нагорода за ворогів ×1,5.",
    cooldownMs: 90_000, cost: 0, targeted: false, durationMs: 20_000, rewardMul: 1.5,
  },
};

/** Ability damage grows with the wave so abilities stay useful late. */
export const tdAbilityScale = (wave: number) => 1 + 0.09 * Math.max(0, wave - 1);
/** Air Strike: bombs along the route at these offsets (px of path) from the target point. */
export const TD_AIR_STRIKE_OFFSETS = [-170, -85, 0, 85, 170] as const;

// --- Economy & score ------------------------------------------------------------------------

export const TD_ECONOMY = {
  /** Gold for clearing wave `w`. */
  waveBonus: (w: number) => 25 + 4 * w,
  /** Extra gold for calling the next wave while enemies are still on the map. */
  earlyCallBonus: (w: number) => 8 + 2 * w,
  /** Delay before the next wave when auto-start is on (ms of game time). */
  autoWaveDelayMs: 5000,
} as const;

export const TD_SCORE = {
  waveClear: (w: number) => 100 + 20 * w,
  perfectWave: (w: number) => 50 + 10 * w,
  /** Per remaining life when the game is won. */
  livesOnVictory: 250,
  /** Completing a challenge. */
  challenge: 5000,
  earlyCall: (w: number) => 10 * w,
} as const;
