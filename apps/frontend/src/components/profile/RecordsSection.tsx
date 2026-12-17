import { Card, Empty } from "antd";
import type { PersonalRecord, ProfileGameStats } from "@pkg/shared";
import { rankedGames } from "../../games/registry.js";
import { difficultyLabel, formatDate, formatNumber, modeLabel, recordValue } from "../../lib/profile-format.js";

/** Best results of every game — kept apart per difficulty/mode where the game separates them. */
export const RecordsSection = ({ records, games }: { records: PersonalRecord[]; games: ProfileGameStats[] }) => (
  <Card className="profile-card" title="Особисті рекорди">
    <div className="records-grid">
      {rankedGames.map((g) => {
        const own = records.filter((r) => r.gameCode === g.serverCode);
        const stats = games.find((s) => s.gameCode === g.serverCode);
        const color = g.profile?.color;
        return (
          <section key={g.code} className="record-card" aria-label={`Рекорди: ${g.title}`} style={{ borderTopColor: color }}>
            <h4><span aria-hidden>{g.profile?.icon}</span> {g.title}</h4>
            {own.length === 0 ? (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Ще немає рекорду" />
            ) : (
              <ul className="record-list">
                {own.map((r) => (
                  <li key={`${r.difficulty}-${r.mode}`}>
                    <div className="record-list__value">{recordValue(r)}</div>
                    <div className="record-list__meta">
                      {r.difficulty !== null && <span>{difficultyLabel(r.gameCode, r.difficulty)}</span>}
                      {modeLabel(r.mode) && <span>{modeLabel(r.mode)}</span>}
                      <span>{formatDate(r.achievedAt)}</span>
                      <span title="Партій у цій категорії до рекорду включно">спроба №{r.attempts}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {g.serverCode === "2048" && stats && stats.gamesPlayed > 0 && (
              <p className="record-card__extra">Найбільша плитка: <b>{formatNumber(stats.extra.maxTile ?? 0)}</b></p>
            )}
          </section>
        );
      })}
    </div>
    {records.length === 0 && <p className="profile-muted">Зіграйте партію — найкращі результати з'являться тут автоматично.</p>}
  </Card>
);
