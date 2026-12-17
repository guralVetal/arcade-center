import { num, towards, type AchievementDefinition } from "../achievements.js";

/** Thresholds of the Pinball medals, in one place so they can be tuned. */
export const PB_ACHIEVEMENT_RULES = {
  bumperBeginner: 100,
  bumperMaster: 1000,
  targetHunter: 50,
  rampRider: 10,
  comboStarter: 2,
  comboMaster: 5,
  /** Score reached before the first lost ball. */
  survivorScore: 50_000,
  extraBallMaster: 5,
  championScore: 250_000,
} as const;

const R = PB_ACHIEVEMENT_RULES;

/**
 * Conditions read the verified result (`game`, recomputed by the server from the replay) and the
 * player's lifetime totals — nothing here trusts the client. Each medal is stored once per player
 * (unique index), so it can never be awarded twice.
 */
export const PINBALL_ACHIEVEMENTS: readonly AchievementDefinition[] = [
  {
    code: "first_ball", rarity: "common",
    title: "First Ball", description: "Запустити першу кульку",
    icon: "🎱",
    isUnlocked: ({ game }) => num(game.ballsPlayed) >= 1 && num(game.durationMs) > 0,
  },
  {
    code: "bumper_beginner", rarity: "common", progress: towards("bumpersHit", R.bumperBeginner),
    title: "Bumper Beginner", description: `Влучити в бампери ${R.bumperBeginner} разів`,
    icon: "💥",
    isUnlocked: ({ totals }) => num(totals.bumpersHit) >= R.bumperBeginner,
  },
  {
    code: "bumper_master", rarity: "epic", progress: towards("bumpersHit", R.bumperMaster),
    title: "Bumper Master", description: `Влучити в бампери ${R.bumperMaster.toLocaleString("uk-UA")} разів`,
    icon: "🔴",
    isUnlocked: ({ totals }) => num(totals.bumpersHit) >= R.bumperMaster,
  },
  {
    code: "target_hunter", rarity: "rare", progress: towards("targetsHit", R.targetHunter),
    title: "Target Hunter", description: `Активувати ${R.targetHunter} мішеней`,
    icon: "🎯",
    isUnlocked: ({ totals }) => num(totals.targetsHit) >= R.targetHunter,
  },
  {
    code: "ramp_rider", rarity: "rare", progress: towards("rampsCompleted", R.rampRider),
    title: "Ramp Rider", description: `Пройти ${R.rampRider} рамп`,
    icon: "🛝",
    isUnlocked: ({ totals }) => num(totals.rampsCompleted) >= R.rampRider,
  },
  {
    code: "combo_starter", rarity: "common",
    title: "Combo Starter", description: `Отримати комбо ×${R.comboStarter}`,
    icon: "⚡",
    isUnlocked: ({ game }) => num(game.maxCombo) >= R.comboStarter,
  },
  {
    code: "combo_master", rarity: "epic", progress: towards("maxCombo", R.comboMaster),
    title: "Combo Master", description: `Отримати комбо ×${R.comboMaster}`,
    icon: "🌟",
    isUnlocked: ({ game }) => num(game.maxCombo) >= R.comboMaster,
  },
  {
    code: "mission_complete", rarity: "common",
    title: "Mission Complete", description: "Виконати першу місію",
    icon: "✅",
    isUnlocked: ({ game, totals }) => num(game.missionsCompleted) >= 1 || num(totals.missionsCompleted) >= 1,
  },
  {
    code: "pinball_survivor", rarity: "rare", progress: towards("maxSurvivorScore", R.survivorScore),
    title: "Pinball Survivor", description: `Набрати ${R.survivorScore.toLocaleString("uk-UA")} очок без втрати кульки`,
    icon: "🛡️",
    isUnlocked: ({ game }) => num(game.survivorScore) >= R.survivorScore,
  },
  {
    code: "extra_ball_master", rarity: "epic", progress: towards("extraBalls", R.extraBallMaster),
    title: "Extra Ball Master", description: `Отримати ${R.extraBallMaster} додаткових кульок`,
    icon: "➕",
    isUnlocked: ({ totals }) => num(totals.extraBalls) >= R.extraBallMaster,
  },
  {
    code: "pinball_champion", rarity: "legendary", progress: towards("bestScore", R.championScore),
    title: "Pinball Champion", description: `Встановити рекорд ${R.championScore.toLocaleString("uk-UA")} очок`,
    icon: "🏆",
    isUnlocked: ({ game }) => num(game.score) >= R.championScore,
  },
  {
    code: "perfect_table", rarity: "legendary",
    title: "Perfect Table", description: "Виконати всі місії одного столу за одну гру",
    icon: "👑",
    isUnlocked: ({ game }) => game.perfectTable === true,
  },
];
