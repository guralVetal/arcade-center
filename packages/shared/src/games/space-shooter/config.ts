/**
 * Space Shooter balance tables. Everything tunable (levels, enemies, weapons, bosses, bonuses,
 * scoring) lives here, apart from the simulation in `engine.ts`.
 *
 * Determinism: the engine only uses + − × ÷, `Math.sqrt` and rounding on these numbers (all
 * exactly specified by IEEE 754 / ECMAScript), so the browser and the server replay produce
 * bit-identical games. Never use `Math.sin`, `Math.cos`, `Math.atan2`, `Math.hypot` or `**` with
 * fractional exponents in the simulation — their precision is engine-dependent.
 */

// --- Field & clock ---------------------------------------------------------------------------

/** Logical size of the play field (the canvas scales it to the screen). 4:3, wide screens first. */
export const SPACE_WIDTH = 960;
export const SPACE_HEIGHT = 720;
/**
 * How much more stuff the field holds than the original 480-wide one: multiplies wave sizes,
 * Survival spawn rates and entity limits so the wider field doesn't feel empty.
 */
export const SPACE_DENSITY = 1.5;
/** The simulation runs at exactly 60 ticks per second of game time. */
export const SPACE_TICKS_PER_SECOND = 60;

// --- Difficulty levels ------------------------------------------------------------------------

export const SPACE_MIN_LEVEL = 1;
export const SPACE_MAX_LEVEL = 5;

export const SPACE_ENEMY_TYPES = ["fighter", "heavy", "interceptor", "alien", "spitter"] as const;
export type SpaceEnemyType = (typeof SPACE_ENEMY_TYPES)[number];

export const SPACE_ASTEROID_TYPES = ["small", "medium", "large", "armored", "explosive"] as const;
export type SpaceAsteroidType = (typeof SPACE_ASTEROID_TYPES)[number];

export interface SpaceLevel {
  level: number;
  name: string;
  description: string;
  enemySpeed: number;
  asteroidSpeed: number;
  /** Speed of enemy projectiles (px per tick). */
  bulletSpeed: number;
  /** Multiplier on enemy fire cooldowns — lower fires more often. */
  fireInterval: number;
  /** Multiplier on the damage the player takes. */
  damage: number;
  /** Base enemies and asteroids of wave 1 (later waves add more). */
  waveEnemies: number;
  waveAsteroids: number;
  /** Multiplier on the pause between enemy spawns of a wave. */
  spawnGap: number;
  enemyWeights: Record<SpaceEnemyType, number>;
  asteroidWeights: Record<SpaceAsteroidType, number>;
  /** Enemy and boss health multiplier. */
  hp: number;
  bossHp: number;
}

export const SPACE_LEVELS: readonly SpaceLevel[] = [
  {
    level: 1, name: "Beginner", description: "Повільні астероїди, мало ворогів",
    enemySpeed: 0.8, asteroidSpeed: 0.7, bulletSpeed: 2.6, fireInterval: 1.7, damage: 0.7,
    waveEnemies: 3, waveAsteroids: 8, spawnGap: 1.3,
    enemyWeights: { fighter: 1, heavy: 0, interceptor: 0, alien: 0, spitter: 0 },
    asteroidWeights: { small: 45, medium: 35, large: 15, armored: 0, explosive: 5 },
    hp: 1, bossHp: 0.6,
  },
  {
    level: 2, name: "Easy", description: "Більше астероїдів, поодинокі вороги",
    enemySpeed: 0.9, asteroidSpeed: 0.85, bulletSpeed: 3, fireInterval: 1.35, damage: 0.85,
    waveEnemies: 4, waveAsteroids: 11, spawnGap: 1.15,
    enemyWeights: { fighter: 4, heavy: 0, interceptor: 1, alien: 0, spitter: 0 },
    asteroidWeights: { small: 40, medium: 32, large: 16, armored: 4, explosive: 8 },
    hp: 1.1, bossHp: 0.8,
  },
  {
    level: 3, name: "Medium", description: "Різні вороги, регулярні атаки",
    enemySpeed: 1, asteroidSpeed: 1, bulletSpeed: 3.4, fireInterval: 1, damage: 1,
    waveEnemies: 6, waveAsteroids: 12, spawnGap: 1,
    enemyWeights: { fighter: 4, heavy: 1, interceptor: 2, alien: 3, spitter: 0 },
    asteroidWeights: { small: 35, medium: 30, large: 17, armored: 8, explosive: 10 },
    hp: 1.2, bossHp: 1,
  },
  {
    level: 4, name: "Hard", description: "Висока швидкість, броньовані вороги",
    enemySpeed: 1.15, asteroidSpeed: 1.15, bulletSpeed: 3.9, fireInterval: 0.8, damage: 1.15,
    waveEnemies: 8, waveAsteroids: 14, spawnGap: 0.9,
    enemyWeights: { fighter: 3, heavy: 2, interceptor: 3, alien: 3, spitter: 2 },
    asteroidWeights: { small: 30, medium: 28, large: 17, armored: 14, explosive: 11 },
    hp: 1.35, bossHp: 1.3,
  },
  {
    level: 5, name: "Expert", description: "Інтенсивні атаки, складні боси",
    enemySpeed: 1.3, asteroidSpeed: 1.3, bulletSpeed: 4.4, fireInterval: 0.65, damage: 1.3,
    waveEnemies: 10, waveAsteroids: 16, spawnGap: 0.8,
    enemyWeights: { fighter: 3, heavy: 3, interceptor: 3, alien: 3, spitter: 3 },
    asteroidWeights: { small: 26, medium: 26, large: 18, armored: 18, explosive: 12 },
    hp: 1.5, bossHp: 1.7,
  },
];

export const spaceLevel = (level: number): SpaceLevel =>
  SPACE_LEVELS[Math.min(SPACE_MAX_LEVEL, Math.max(SPACE_MIN_LEVEL, Math.trunc(level))) - 1]!;

// --- Modes ------------------------------------------------------------------------------------

/**
 * Game modes. Classic and Survival are playable; the rest are reserved so settings, storage and
 * UI can grow without schema changes.
 */
export const SPACE_MODES = {
  classic: { available: true, title: "Classic", description: "Хвилі ворогів, боси кожні 5 хвиль" },
  survival: { available: true, title: "Survival", description: "Безперервний потік ворогів, складність зростає з часом" },
  timeAttack: { available: false, title: "Time Attack", description: "Максимум очок за обмежений час" },
  bossRush: { available: false, title: "Boss Rush", description: "Лише боси, один за одним" },
  endless: { available: false, title: "Endless Space", description: "Спокійний політ без кінця" },
  daily: { available: false, title: "Daily Challenge", description: "Однаковий сід для всіх гравців дня" },
  multiplayer: { available: false, title: "Multiplayer", description: "Кооператив і дуелі" },
} as const;
export type SpaceMode = keyof typeof SPACE_MODES;
export const SPACE_PLAYABLE_MODES = (Object.keys(SPACE_MODES) as SpaceMode[]).filter((m) => SPACE_MODES[m].available);

/** Manual: the chosen difficulty stays. Progressive: +1 level after every boss (max 5). */
export const SPACE_PROGRESSIONS = ["manual", "progressive"] as const;
export type SpaceProgression = (typeof SPACE_PROGRESSIONS)[number];

// --- Player -----------------------------------------------------------------------------------

export const SPACE_PLAYER = {
  radius: 13,
  /** Max speed (px per tick) and how quickly the ship reaches it (0..1 per tick). */
  speed: 5.2,
  accel: 0.3,
  speedBoost: 1.45,
  /** The ship can't fly into the top quarter (bosses live there). */
  minY: SPACE_HEIGHT * 0.25,
  startLives: 3,
  maxLives: 5,
  maxHealth: 100,
  startBombs: 1,
  maxBombs: 3,
  /** Invulnerability after a hit and after losing a life (ticks). */
  hitInvulnTicks: 60,
  respawnInvulnTicks: 150,
} as const;

// --- Weapons ----------------------------------------------------------------------------------

export const SPACE_WEAPONS = ["laser", "double", "triple", "spread", "plasma", "missile", "beam"] as const;
export type SpaceWeapon = (typeof SPACE_WEAPONS)[number];
export const SPACE_MAX_WEAPON_LEVEL = 3;

export interface SpaceWeaponInfo {
  title: string;
  description: string;
  /** Ticks between volleys per weapon level (beam: charge time). */
  cooldown: readonly [number, number, number];
  /** Damage of one projectile at level 1 (beam: per tick). */
  damage: number;
  color: string;
}

export const SPACE_WEAPON_INFO: Record<SpaceWeapon, SpaceWeaponInfo> = {
  laser: { title: "Laser", description: "Стандартний одиночний постріл", cooldown: [12, 10, 8], damage: 1, color: "#38bdf8" },
  double: { title: "Double Laser", description: "Два паралельні лазери", cooldown: [12, 11, 9], damage: 1, color: "#22d3ee" },
  triple: { title: "Triple Shot", description: "Три напрямки пострілу", cooldown: [15, 13, 11], damage: 0.9, color: "#a3e635" },
  spread: { title: "Spread Shot", description: "Широкий розкид снарядів", cooldown: [20, 18, 15], damage: 0.75, color: "#facc15" },
  plasma: { title: "Plasma Cannon", description: "Потужні плазмові заряди, що пробивають ціль", cooldown: [28, 25, 21], damage: 4.5, color: "#e879f9" },
  missile: { title: "Missile", description: "Самонавідні ракети", cooldown: [32, 28, 24], damage: 3, color: "#fb923c" },
  beam: { title: "Energy Beam", description: "Потужний промінь із коротким зарядженням", cooldown: [18, 15, 12], damage: 0.2, color: "#f472b6" },
};

/** Damage multiplier per weapon level. */
export const spaceWeaponDamage = (level: number): number => 1 + 0.35 * (level - 1);

export const SPACE_BEAM = {
  /** Max active ticks at level 1 (+30 per level), then a cooldown. */
  duration: 100,
  cooldown: 45,
  releaseCooldown: 24,
  /** Half width at level 1 (+4 per level). */
  halfWidth: 10,
} as const;

export const SPACE_LIMITS = {
  playerBullets: 90,
  enemyBullets: 240,
  asteroids: 68,
  enemies: 48,
  pickups: 16,
  hazards: 14,
} as const;

// --- Enemies & asteroids ----------------------------------------------------------------------

export interface SpaceEnemyInfo {
  title: string;
  radius: number;
  hp: number;
  speed: number;
  points: number;
  /** Contact damage. */
  damage: number;
  /** Bonus drop chance. */
  drop: number;
  /** Share of incoming damage absorbed (0..1). */
  armor: number;
  attack: string;
}

export const SPACE_ENEMIES: Record<SpaceEnemyType, SpaceEnemyInfo> = {
  fighter: { title: "Малий винищувач", radius: 15, hp: 2, speed: 2.4, points: 100, damage: 30, drop: 0.12, armor: 0, attack: "Одиночні постріли, рух зигзагом" },
  heavy: { title: "Важкий корабель", radius: 26, hp: 14, speed: 0.9, points: 200, damage: 40, drop: 0.35, armor: 0.3, attack: "Віяло з трьох снарядів, броня" },
  interceptor: { title: "Перехоплювач", radius: 14, hp: 3, speed: 3.3, points: 150, damage: 30, drop: 0.15, armor: 0, attack: "Переслідує корабель і таранить" },
  alien: { title: "Прибулець", radius: 16, hp: 4, speed: 1.6, points: 120, damage: 25, drop: 0.14, armor: 0, attack: "Рухається групою, прицільні постріли" },
  spitter: { title: "Прибулець-плювака", radius: 17, hp: 5, speed: 1.3, points: 120, damage: 25, drop: 0.18, armor: 0, attack: "Кислота створює небезпечні зони" },
};

export interface SpaceAsteroidInfo {
  title: string;
  radius: number;
  hp: number;
  speed: number;
  points: number;
  damage: number;
  drop: number;
  armor: number;
  /** Small asteroids it breaks into. */
  splits: number;
  /** Blast radius when destroyed (0 = none). */
  blast: number;
}

export const SPACE_ASTEROIDS: Record<SpaceAsteroidType, SpaceAsteroidInfo> = {
  small: { title: "Маленький астероїд", radius: 12, hp: 1, speed: 2.6, points: 10, damage: 15, drop: 0.03, armor: 0, splits: 0, blast: 0 },
  medium: { title: "Середній астероїд", radius: 21, hp: 3, speed: 1.9, points: 20, damage: 25, drop: 0.05, armor: 0, splits: 0, blast: 0 },
  large: { title: "Великий астероїд", radius: 33, hp: 8, speed: 1.3, points: 50, damage: 40, drop: 0.12, armor: 0, splits: 3, blast: 0 },
  armored: { title: "Броньований астероїд", radius: 25, hp: 10, speed: 1.4, points: 80, damage: 35, drop: 0.15, armor: 0.5, splits: 0, blast: 0 },
  explosive: { title: "Вибуховий астероїд", radius: 18, hp: 2, speed: 2, points: 40, damage: 30, drop: 0.06, armor: 0, splits: 0, blast: 85 },
};

/** Explosive asteroid blast: damage to everything around it (and the player, if close). */
export const SPACE_BLAST = { targetDamage: 6, playerDamage: 20 } as const;

/** Enemy projectiles. */
export const SPACE_ENEMY_SHOTS = {
  orb: { radius: 5, damage: 10 },
  needle: { radius: 4, damage: 12 },
  big: { radius: 8, damage: 18 },
  acid: { radius: 7, damage: 8 },
} as const;
export type SpaceEnemyShot = keyof typeof SPACE_ENEMY_SHOTS;

// --- Bosses -----------------------------------------------------------------------------------

export const SPACE_BOSS_ATTACKS = ["spread", "aimedBurst", "ring", "spiral", "columns", "acid", "summon"] as const;
export type SpaceBossAttack = (typeof SPACE_BOSS_ATTACKS)[number];

export const SPACE_BOSS_TYPES = ["cruiser", "destroyer", "monster", "mothership", "overlord"] as const;
export type SpaceBossType = (typeof SPACE_BOSS_TYPES)[number];

export interface SpaceBossInfo {
  title: string;
  radius: number;
  hp: number;
  speed: number;
  /** Ticks between attacks in phase 1 (faster in later phases). */
  attackCooldown: number;
  /** Phase 1 uses the first two attacks, phase 2 the first three, phase 3 all of them. */
  attacks: readonly SpaceBossAttack[];
  color: string;
}

export const SPACE_BOSSES: Record<SpaceBossType, SpaceBossInfo> = {
  cruiser: { title: "Alien Cruiser", radius: 56, hp: 120, speed: 1.2, attackCooldown: 95, attacks: ["spread", "aimedBurst", "summon"], color: "#22c55e" },
  destroyer: { title: "Destroyer", radius: 62, hp: 170, speed: 1.4, attackCooldown: 90, attacks: ["aimedBurst", "columns", "spread", "ring"], color: "#ef4444" },
  monster: { title: "Space Monster", radius: 60, hp: 210, speed: 1.1, attackCooldown: 85, attacks: ["acid", "ring", "aimedBurst", "spiral"], color: "#a855f7" },
  mothership: { title: "Mothership", radius: 72, hp: 260, speed: 0.9, attackCooldown: 90, attacks: ["summon", "spread", "columns", "ring"], color: "#38bdf8" },
  overlord: { title: "Galactic Overlord", radius: 70, hp: 340, speed: 1.3, attackCooldown: 80, attacks: ["ring", "columns", "spiral", "acid", "summon"], color: "#facc15" },
};

/** A boss appears after every this many waves (Classic) / stages (Survival). */
export const SPACE_BOSS_EVERY = 5;
/** Attack cooldown multiplier per boss phase (phase = HP above 66% / 33% / below). */
export const SPACE_BOSS_PHASE_SPEED = [1, 0.8, 0.62] as const;
export const SPACE_BOSS_CONTACT_DAMAGE = 35;

// --- Bonuses ----------------------------------------------------------------------------------

export const SPACE_BONUSES = ["weapon", "shield", "health", "life", "speed", "rapid", "bomb", "score"] as const;
export type SpaceBonus = (typeof SPACE_BONUSES)[number];

export const SPACE_BONUS_INFO: Record<SpaceBonus, { title: string; description: string; color: string; weight: number }> = {
  weapon: { title: "Weapon Upgrade", description: "Нова зброя або її покращення", color: "#38bdf8", weight: 22 },
  shield: { title: "Shield", description: "Тимчасовий енергетичний щит", color: "#22d3ee", weight: 12 },
  health: { title: "Health", description: "+35 здоров'я", color: "#4ade80", weight: 16 },
  life: { title: "Extra Life", description: "Додаткове життя", color: "#f43f5e", weight: 4 },
  speed: { title: "Speed Boost", description: "Тимчасове прискорення корабля", color: "#a78bfa", weight: 10 },
  rapid: { title: "Rapid Fire", description: "Тимчасове прискорення стрільби", color: "#fb923c", weight: 12 },
  bomb: { title: "Bomb", description: "Заряд бомби: знищує всіх звичайних ворогів на екрані", color: "#ef4444", weight: 8 },
  score: { title: "Score Bonus", description: "Додаткові очки", color: "#facc15", weight: 16 },
};

/** Duration of timed bonuses (ticks). */
export const SPACE_BONUS_TICKS = { shield: 480, speed: 480, rapid: 480 } as const;
export const SPACE_HEALTH_BONUS = 35;
/** Extra life at max lives → points instead. */
export const SPACE_LIFE_OVERFLOW_POINTS = 500;
export const SPACE_SCORE_BONUS_POINTS = 250;

// --- Scoring ----------------------------------------------------------------------------------

export const SPACE_SCORING = {
  /** Combo multiplier grows by one every `comboStep` kills without taking damage (max ×5). */
  comboStep: 8,
  maxCombo: 5,
  /** Kills within this many ticks of each other form a chain; from the 3rd kill: +20 × (n − 2). */
  chainWindow: 24,
  chainPoints: 20,
  /** Critical hits deal double damage; a critical kill gives +25% points. */
  critChance: 0.08,
  critBonus: 0.25,
  /** Wave completed: +100 × wave; without damage: +250 more. */
  wavePoints: 100,
  perfectWavePoints: 250,
  /** Boss: 1000 × current difficulty level. */
  bossPoints: 1000,
  /** Survival: points per survived second × level. */
  survivalPointsPerSecond: 2,
} as const;

export const spaceComboMultiplier = (comboKills: number): number =>
  Math.min(SPACE_SCORING.maxCombo, 1 + Math.floor(comboKills / SPACE_SCORING.comboStep));

// --- Waves ------------------------------------------------------------------------------------

export const SPACE_WAVES = {
  /** Banner time before a wave's first spawn. */
  introTicks: 40,
  /** Pause after "Wave Completed". */
  clearedTicks: 150,
  bossWarningTicks: 150,
  bossDefeatedTicks: 240,
  /** Survival: a new stage (counted as a wave) every 40 s. */
  survivalStageTicks: 2400,
  maxWaveEnemies: 60,
  maxWaveAsteroids: 75,
} as const;

/**
 * 32 unit vectors, index k = angle k·360°/32 with y pointing down (8 = straight down, 24 = up).
 * Literal values so every JS engine uses exactly the same numbers.
 */
export const SPACE_DIRS: readonly (readonly [number, number])[] = [
  [1, 0], [0.980785, 0.19509], [0.92388, 0.382683], [0.83147, 0.55557], [0.707107, 0.707107], [0.55557, 0.83147],
  [0.382683, 0.92388], [0.19509, 0.980785], [0, 1], [-0.19509, 0.980785], [-0.382683, 0.92388], [-0.55557, 0.83147],
  [-0.707107, 0.707107], [-0.83147, 0.55557], [-0.92388, 0.382683], [-0.980785, 0.19509], [-1, 0],
  [-0.980785, -0.19509], [-0.92388, -0.382683], [-0.83147, -0.55557], [-0.707107, -0.707107], [-0.55557, -0.83147],
  [-0.382683, -0.92388], [-0.19509, -0.980785], [0, -1], [0.19509, -0.980785], [0.382683, -0.92388],
  [0.55557, -0.83147], [0.707107, -0.707107], [0.83147, -0.55557], [0.92388, -0.382683], [0.980785, -0.19509],
];
