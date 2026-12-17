/**
 * Waves. Waves 1–30 are hand-designed (each introduces a new tactical situation, not just more
 * HP); from wave 31 on — and in Endless Mode past 30 — waves are generated from the session seed,
 * so they are varied yet identical for the player and the server's replay.
 *
 * A wave is a list of groups; each group spawns `count` enemies of one type, one every
 * `interval` ms, starting `delay` ms after the wave starts.
 */
import { createRng } from "../cube-lines/engine.js";
import { TD_BOSS_KINDS, type TdBossKind, type TdEnemyType } from "./config.js";

export type TdMinionType = Exclude<TdEnemyType, "boss">;

export interface TdWaveGroup {
  type: TdMinionType | "boss";
  count: number;
  interval: number;
  delay: number;
  /** Elite ("посилені") enemies. */
  elite?: boolean;
  /** Which boss (type "boss" only). */
  boss?: TdBossKind;
}

export interface TdWaveDef {
  wave: number;
  groups: TdWaveGroup[];
  /** Short description for the wave preview. */
  label: string;
}

type G = [TdMinionType | "boss", number, number, number?, ("elite" | TdBossKind)?];

const g = ([type, count, interval, delay = 0, extra]: G): TdWaveGroup => ({
  type, count, interval, delay,
  ...(extra === "elite" ? { elite: true } : {}),
  ...(extra && extra !== "elite" ? { boss: extra } : {}),
});

/** [type, count, interval ms, delay ms, elite | boss kind]. */
const DESIGNED: readonly { label: string; groups: G[] }[] = [
  // 1–5: ordinary enemies — learn to build.
  { label: "Розвідка", groups: [["basic", 8, 1100]] },
  { label: "Перший натиск", groups: [["basic", 12, 900]] },
  { label: "Колона", groups: [["basic", 15, 750]] },
  { label: "Щільний стрій", groups: [["basic", 12, 550], ["basic", 8, 550, 9000]] },
  { label: "Орда", groups: [["basic", 24, 480]] },
  // 6–10: fast and armored — the first counters.
  { label: "Швидкі гінці", groups: [["fast", 10, 650], ["basic", 10, 750, 2500]] },
  { label: "Лицарі", groups: [["armored", 5, 1600], ["basic", 12, 650, 1000]] },
  { label: "Спринт", groups: [["fast", 20, 380]] },
  { label: "Сталь і швидкість", groups: [["armored", 8, 1200], ["fast", 12, 450, 4000]] },
  { label: "Бос: Воєвода", groups: [["basic", 14, 550], ["armored", 4, 1500, 3000], ["boss", 1, 0, 9000, "warlord"]] },
  // 11–15: tanks and healers — focus fire, priorities.
  { label: "Важка піхота", groups: [["tank", 3, 3200], ["basic", 16, 550, 1500]] },
  { label: "Шамани", groups: [["basic", 16, 600], ["healer", 3, 2600, 1500]] },
  { label: "Таран", groups: [["tank", 5, 2400], ["healer", 2, 3500, 1200]] },
  { label: "Святий орден", groups: [["armored", 10, 950], ["healer", 3, 2500, 2000]] },
  { label: "Бос: Залізний колос", groups: [["tank", 4, 2600], ["fast", 14, 420, 3000], ["boss", 1, 0, 10000, "juggernaut"]] },
  // 16–20: flying — anti-air.
  { label: "Крила", groups: [["flying", 8, 1000]] },
  { label: "Повітря й земля", groups: [["flying", 10, 850], ["basic", 16, 520, 1000]] },
  { label: "Броньоване небо", groups: [["flying", 10, 900], ["armored", 8, 1050, 1500]] },
  { label: "Зграя", groups: [["flying", 16, 560], ["healer", 3, 2500, 2500]] },
  { label: "Бос: Воєвода повертається", groups: [["tank", 5, 2000], ["flying", 10, 800, 2000], ["boss", 1, 0, 8000, "warlord"]] },
  // 21–25: combined arms.
  { label: "Лавина", groups: [["basic", 22, 380], ["fast", 16, 330, 3500], ["armored", 6, 1300, 6000]] },
  { label: "Фаланга", groups: [["tank", 8, 1700], ["healer", 4, 2200, 1000], ["armored", 6, 1500, 3000]] },
  { label: "Небесний шторм", groups: [["flying", 18, 480], ["fast", 20, 300, 2500]] },
  { label: "Залізна стіна", groups: [["armored", 14, 750], ["healer", 4, 2400, 1500], ["tank", 4, 2600, 4000]] },
  { label: "Бос: Колос і гвардія", groups: [["armored", 8, 1100], ["flying", 10, 800, 2000], ["healer", 3, 2500, 4000], ["boss", 1, 0, 9000, "juggernaut"]] },
  // 26–29: elite (stronger, armored, faster) versions.
  { label: "Еліта", groups: [["basic", 18, 450, 0, "elite"], ["fast", 12, 380, 3000, "elite"]] },
  { label: "Елітні лицарі", groups: [["armored", 12, 850, 0, "elite"], ["healer", 4, 2200, 2000, "elite"]] },
  { label: "Елітна авіація", groups: [["flying", 18, 520, 0, "elite"], ["tank", 5, 2200, 2500, "elite"]] },
  { label: "Останній рубіж", groups: [["tank", 8, 1500, 0, "elite"], ["fast", 20, 300, 1500, "elite"], ["healer", 5, 2000, 3000, "elite"]] },
  // 30: the final boss.
  { label: "Бос: Темний володар", groups: [["armored", 10, 900, 0, "elite"], ["flying", 12, 700, 2500, "elite"], ["boss", 1, 0, 9000, "overlord"]] },
];

export const TD_DESIGNED_WAVES = DESIGNED.length;

/** Minion pool for generated waves with relative weights. */
const POOL: readonly [TdMinionType, number][] = [
  ["basic", 3], ["fast", 3], ["tank", 2], ["armored", 3], ["healer", 1.5], ["flying", 2.5],
];

/** Typical gap between spawns of one type (ms). */
const BASE_INTERVAL: Record<TdMinionType, number> = {
  basic: 450, fast: 330, tank: 1800, armored: 900, healer: 2300, flying: 600,
};
/** Rough "threat" of one enemy, used to size generated groups. */
const THREAT: Record<TdMinionType, number> = {
  basic: 1, fast: 0.8, tank: 5, armored: 2.6, healer: 2.2, flying: 1.6,
};

const pick = (rng: () => number): TdMinionType => {
  const total = POOL.reduce((s, [, w]) => s + w, 0);
  let x = rng() * total;
  for (const [t, w] of POOL) {
    x -= w;
    if (x < 0) return t;
  }
  return "basic";
};

/** Waves after the designed ones: 2–4 groups sized by a growing threat budget; a boss every 5th. */
function generateWave(wave: number, seed: number): TdWaveDef {
  const rng = createRng((seed ^ Math.imul(wave, 0x9e3779b1)) >>> 0);
  const over = wave - TD_DESIGNED_WAVES;
  const budget = 46 + 2.2 * over;
  const groupCount = 2 + Math.floor(rng() * 3);
  const eliteChance = Math.min(0.85, 0.35 + 0.02 * over);
  const groups: TdWaveGroup[] = [];
  let delay = 0;
  for (let i = 0; i < groupCount; i++) {
    const type = pick(rng);
    const count = Math.max(2, Math.min(40, Math.round(budget / groupCount / THREAT[type])));
    const interval = Math.max(180, Math.round(BASE_INTERVAL[type] * (0.75 + rng() * 0.4)));
    groups.push({ type, count, interval, delay, ...(rng() < eliteChance ? { elite: true } : {}) });
    delay += Math.round(1500 + rng() * 3500);
  }
  const boss = wave % 5 === 0;
  if (boss) {
    const kind = TD_BOSS_KINDS[Math.floor(wave / 5) % TD_BOSS_KINDS.length]!;
    groups.push({ type: "boss", count: wave % 10 === 0 ? 2 : 1, interval: 6000, delay: delay + 2000, boss: kind });
  }
  return { wave, groups, label: boss ? "Бос нескінченності" : `Нескінченна хвиля ${wave}` };
}

/** Composition of wave `wave` (1-based) for a session seed. */
export function tdWave(wave: number, seed: number): TdWaveDef {
  const designed = DESIGNED[wave - 1];
  if (designed) return { wave, label: designed.label, groups: designed.groups.map(g) };
  return generateWave(wave, seed);
}

export const tdWaveHasBoss = (def: TdWaveDef) => def.groups.some((x) => x.type === "boss");
