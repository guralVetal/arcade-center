import { useEffect, useMemo, useState } from "react";
import { Alert, Button, Card, Empty, Segmented, Select, Skeleton } from "antd";
import { ACHIEVEMENT_RARITIES, type GameCode, type ProfileAchievement, type ProfileAchievements } from "@pkg/shared";
import { api } from "../../api/endpoints.js";
import { rankedGames } from "../../games/registry.js";
import { AchievementCard } from "./AchievementCard.js";

export type AchievementFilter = "all" | "unlocked" | "locked" | "general" | "games";
export type AchievementSort = "default" | "date" | "rarity";

const FILTERS: { value: AchievementFilter; label: string }[] = [
  { value: "all", label: "Усі" },
  { value: "unlocked", label: "Отримані" },
  { value: "locked", label: "Неотримані" },
  { value: "general", label: "Загальні" },
  { value: "games", label: "За іграми" },
];

const rarityRank = (a: ProfileAchievement) => ACHIEVEMENT_RARITIES.indexOf(a.rarity);

/** Pure filter + sort, exported for tests. */
export function selectAchievements(
  list: readonly ProfileAchievement[], filter: AchievementFilter, game: GameCode | "all", sort: AchievementSort,
): ProfileAchievement[] {
  const filtered = list.filter((a) => {
    if (filter === "unlocked") return a.status === "unlocked";
    if (filter === "locked") return a.status !== "unlocked";
    if (filter === "general") return a.category === "general";
    if (filter === "games") return a.category === "game" && (game === "all" || a.gameCode === game);
    return true;
  });
  if (sort === "date") {
    // Newest unlocks first; not yet unlocked ones after them, closest to completion first.
    const done = (a: ProfileAchievement) => (a.progress ? a.progress.current / a.progress.target : 0);
    return [...filtered].sort((x, y) => (y.unlockedAt ?? "").localeCompare(x.unlockedAt ?? "") || done(y) - done(x));
  }
  if (sort === "rarity") return [...filtered].sort((x, y) => rarityRank(y) - rarityRank(x));
  return filtered;
}

export const AchievementsSection = ({ initial }: { initial?: ProfileAchievements }) => {
  const [data, setData] = useState<ProfileAchievements | null>(initial ?? null);
  const [error, setError] = useState(false);
  const [version, setVersion] = useState(0);
  const [filter, setFilter] = useState<AchievementFilter>("all");
  const [game, setGame] = useState<GameCode | "all">("all");
  const [sort, setSort] = useState<AchievementSort>("default");

  useEffect(() => {
    if (initial) return;
    let cancelled = false;
    setError(false);
    api.profile.achievements()
      .then((d) => { if (!cancelled) setData(d); })
      .catch(() => { if (!cancelled) setError(true); });
    return () => { cancelled = true; };
  }, [initial, version]);

  const visible = useMemo(() => (data ? selectAchievements(data.achievements, filter, game, sort) : []), [data, filter, game, sort]);

  return (
    <Card
      className="profile-card"
      title={<span>Медалі та досягнення {data && <small className="profile-muted">{data.unlockedCount} / {data.total}</small>}</span>}
    >
      <div className="profile-filters">
        <Segmented<AchievementFilter> value={filter} options={FILTERS} onChange={setFilter} aria-label="Фільтр досягнень" />
        {filter === "games" && (
          <Select<GameCode | "all">
            value={game}
            onChange={setGame}
            aria-label="Гра"
            style={{ minWidth: 160 }}
            options={[{ value: "all", label: "Усі ігри" }, ...rankedGames.map((g) => ({ value: g.serverCode, label: g.title }))]}
          />
        )}
        <Select<AchievementSort>
          value={sort}
          onChange={setSort}
          aria-label="Сортування"
          style={{ minWidth: 170 }}
          options={[
            { value: "default", label: "За замовчуванням" },
            { value: "date", label: "За датою отримання" },
            { value: "rarity", label: "За рідкістю" },
          ]}
        />
      </div>
      {error && (
        <Alert type="warning" showIcon message="Не вдалося завантажити досягнення."
          action={<Button size="small" onClick={() => setVersion((v) => v + 1)}>Повторити</Button>} />
      )}
      {!data && !error && <Skeleton active />}
      {data && (visible.length === 0
        ? <Empty description="Немає досягнень за цим фільтром" />
        : <div className="medals-grid">{visible.map((a) => <AchievementCard key={a.key} achievement={a} />)}</div>)}
    </Card>
  );
};
