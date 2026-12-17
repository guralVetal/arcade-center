import { useEffect, useState } from "react";
import { Alert, Button, Card, Empty, List, Skeleton, Tag } from "antd";
import { useNavigate } from "react-router-dom";
import type { ActivityEntry } from "@pkg/shared";
import { api } from "../../api/endpoints.js";
import { formatDuration } from "../../lib/format-duration.js";
import { difficultyLabel, formatDateTime, gameIcon, gameTitle, resultSummary } from "../../lib/profile-format.js";

export const RECENT_LIMIT = 5;

export const ActivityRow = ({ e }: { e: ActivityEntry }) => (
  <List.Item className="activity-row">
    <span className="activity-row__icon" aria-hidden>{gameIcon(e.gameCode)}</span>
    <div className="activity-row__main">
      <b>{gameTitle(e.gameCode)}</b>
      <span>{resultSummary(e)}</span>
      <small className="profile-muted">
        {formatDateTime(e.createdAt)} · {formatDuration(e.durationSeconds)} · {difficultyLabel(e.gameCode, e.difficulty)}
      </small>
    </div>
    <div className="activity-row__tags">
      {e.isRecord && <Tag color="gold">🏆 Рекорд</Tag>}
      {e.outcome === "win" && <Tag color="green">Перемога</Tag>}
      {e.outcome === "loss" && <Tag color="red">Поразка</Tag>}
      <Tag color="purple">+{e.xpEarned} XP</Tag>
    </div>
  </List.Item>
);

/** Latest sessions (loaded separately from the overview); the full history has its own page. */
export const RecentActivity = ({ refreshKey }: { refreshKey?: string }) => {
  const navigate = useNavigate();
  const [rows, setRows] = useState<ActivityEntry[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setError(false);
    api.profile.activity({ page: 1, limit: RECENT_LIMIT })
      .then((p) => { if (!cancelled) setRows(p.rows); })
      .catch(() => { if (!cancelled) setError(true); });
    return () => { cancelled = true; };
  }, [refreshKey]);

  return (
    <Card
      className="profile-card"
      title="Остання активність"
      extra={<Button type="link" onClick={() => navigate("/profile/history")}>Переглянути всі результати</Button>}
    >
      {error && <Alert type="warning" showIcon message="Не вдалося завантажити історію ігор." />}
      {!rows && !error && <Skeleton active />}
      {rows && (rows.length === 0
        ? <Empty description="Ще немає зіграних партій" />
        : <List dataSource={rows} renderItem={(e) => <ActivityRow key={e.resultId} e={e} />} />)}
    </Card>
  );
};
