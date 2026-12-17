import { num, towards, type AchievementDefinition } from "../achievements.js";

const tile = (value: number) => ({ game }: { game: Record<string, unknown> }) => num(game.maxTile) >= value;
const won = (game: Record<string, unknown>) => game.won === true;

export const G2048_ACHIEVEMENTS: readonly AchievementDefinition[] = [
  { code: "first_merge", rarity: "common", title: "First Merge", description: "Перше об'єднання плиток", icon: "➕", isUnlocked: ({ game }) => num(game.merges) >= 1 },
  { code: "getting_started", rarity: "common", progress: towards("maxTile", 128), title: "Getting Started", description: "Створити плитку 128", icon: "🌱", isUnlocked: tile(128) },
  { code: "smart_player", rarity: "rare", progress: towards("maxTile", 512), title: "Smart Player", description: "Створити плитку 512", icon: "🧠", isUnlocked: tile(512) },
  { code: "club_1024", rarity: "rare", progress: towards("maxTile", 1024), title: "1024 Club", description: "Створити плитку 1024", icon: "🎟️", isUnlocked: tile(1024) },
  { code: "master_2048", rarity: "epic", progress: towards("maxTile", 2048), title: "2048 Master", description: "Створити плитку 2048", icon: "🏅", isUnlocked: tile(2048) },
  { code: "beyond_2048", rarity: "legendary", progress: towards("maxTile", 4096), title: "Beyond 2048", description: "Створити плитку 4096", icon: "🚀", isUnlocked: tile(4096) },
  {
    code: "perfect_strategy", rarity: "rare", title: "Perfect Strategy", description: "Досягти цілі без використання Undo", icon: "🎯",
    isUnlocked: ({ game }) => won(game) && num(game.undosUsed) === 0,
  },
  {
    code: "no_help_needed", rarity: "rare", title: "No Help Needed", description: "Перемогти без підказок", icon: "🙅",
    isUnlocked: ({ game }) => won(game) && num(game.hintsUsed) === 0,
  },
  {
    code: "persistent_player", rarity: "rare", progress: towards("gamesPlayed", 50), title: "Persistent Player", description: "Зіграти 50 партій", icon: "🔁",
    isUnlocked: ({ totals }) => num(totals.gamesPlayed) >= 50,
  },
  {
    code: "puzzle_champion", rarity: "legendary", title: "Puzzle Champion", description: "Перемогти на п'ятому рівні (Expert)", icon: "👑",
    isUnlocked: ({ game }) => won(game) && num(game.difficulty) === 5,
  },
];
