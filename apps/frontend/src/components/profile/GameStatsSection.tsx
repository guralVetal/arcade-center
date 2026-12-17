import { Button, Card, Tag } from "antd";
import { useNavigate } from "react-router-dom";
import type { ProfileGameStats } from "@pkg/shared";
import { rankedGames } from "../../games/registry.js";
import { formatDate, formatStat } from "../../lib/profile-format.js";

/** One card per game: the same component, each game's own statistics (registry config). */
export const GameStatsSection = ({ games }: { games: ProfileGameStats[] }) => {
  const navigate = useNavigate();
  return (
    <Card className="profile-card" title="Статистика ігор">
      <div className="game-stats-grid">
        {rankedGames.map((g) => {
          const stats = games.find((s) => s.gameCode === g.serverCode);
          const played = (stats?.gamesPlayed ?? 0) > 0;
          return (
            <section key={g.code} className="game-stats-card" aria-label={`Статистика: ${g.title}`} style={{ borderTopColor: g.profile?.color }}>
              <header>
                <h4><span aria-hidden>{g.profile?.icon}</span> {g.title}</h4>
                {played ? <Tag>Остання гра {formatDate(stats!.lastPlayedAt)}</Tag> : <Tag>Ще не грали</Tag>}
              </header>
              {played ? (
                <dl className="game-stats-card__list">
                  {(g.profile?.stats ?? []).map((card) => (
                    <div key={card.key}>
                      <dt>{card.label}</dt>
                      <dd>{formatStat(card.value(stats!), card.format)}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <div className="game-stats-card__empty">
                  <p className="profile-muted">Статистика з'явиться після першої партії.</p>
                  <Button type="primary" ghost onClick={() => navigate(g.path!)}>Зіграти</Button>
                </div>
              )}
            </section>
          );
        })}
      </div>
    </Card>
  );
};
