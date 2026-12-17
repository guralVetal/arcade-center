import { useEffect, useState } from "react";
import { Alert, Button, Card, Select, Table, Tag } from "antd";
import { ArrowLeftOutlined } from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import type { ColumnsType } from "antd/es/table";
import type { ActivityEntry, GameCode, ProfileActivityPage } from "@pkg/shared";
import TopPanel from "../components/TopPanel.js";
import { api } from "../api/endpoints.js";
import { rankedGames } from "../games/registry.js";
import { formatDuration } from "../lib/format-duration.js";
import { difficultyLabel, formatDateTime, gameIcon, gameTitle, resultSummary } from "../lib/profile-format.js";

const PAGE_SIZE = 20;

const columns: ColumnsType<ActivityEntry> = [
  { title: "Гра", key: "game", render: (_, e) => <span><span aria-hidden>{gameIcon(e.gameCode)}</span> {gameTitle(e.gameCode)}</span> },
  { title: "Результат", key: "result", render: (_, e) => resultSummary(e) },
  { title: "Дата", dataIndex: "createdAt", render: (v: string) => formatDateTime(v) },
  { title: "Тривалість", dataIndex: "durationSeconds", render: (v: number) => formatDuration(v), responsive: ["md"] },
  { title: "Складність", key: "difficulty", render: (_, e) => difficultyLabel(e.gameCode, e.difficulty), responsive: ["md"] },
  { title: "XP", dataIndex: "xpEarned", render: (v: number) => <Tag color="purple">+{v} XP</Tag> },
  { title: "Рекорд", dataIndex: "isRecord", render: (v: boolean) => (v ? <Tag color="gold">🏆 Новий</Tag> : null), responsive: ["sm"] },
];

/** Full, paged history of game sessions across all games. */
export const ProfileHistoryPage = () => {
  const navigate = useNavigate();
  const [game, setGame] = useState<GameCode | "all">("all");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<ProfileActivityPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => { setPage(1); }, [game]);
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(false);
    api.profile.activity({ page, limit: PAGE_SIZE, game: game === "all" ? undefined : game })
      .then((d) => { if (!cancelled) setData(d); })
      .catch(() => { if (!cancelled) setError(true); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [game, page]);

  return (
    <div className="games-page profile-page">
      <TopPanel />
      <header className="games-header games-header--compact">
        <Button type="text" icon={<ArrowLeftOutlined />} onClick={() => navigate("/profile")}>Профіль</Button>
        <h1>Історія ігрових сесій</h1>
      </header>
      <Card className="profile-card">
        <div className="profile-filters">
          <Select<GameCode | "all">
            value={game}
            onChange={setGame}
            aria-label="Гра"
            style={{ minWidth: 180 }}
            options={[{ value: "all", label: "Усі ігри" }, ...rankedGames.map((g) => ({ value: g.serverCode, label: g.title }))]}
          />
        </div>
        {error && <Alert className="games-alert" type="error" showIcon message="Не вдалося завантажити історію." />}
        <Table<ActivityEntry>
          rowKey="resultId"
          size="middle"
          loading={loading}
          columns={columns}
          dataSource={data?.rows ?? []}
          scroll={{ x: true }}
          locale={{ emptyText: "Ще немає зіграних партій" }}
          pagination={{ current: page, pageSize: PAGE_SIZE, total: data?.total ?? 0, onChange: setPage, showSizeChanger: false }}
        />
      </Card>
    </div>
  );
};

export default ProfileHistoryPage;
