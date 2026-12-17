import { useEffect, useMemo, useState } from "react";
import { Alert, Button, Card, Empty, Segmented, Select, Spin, Statistic, Table, Tag } from "antd";
import { PlayCircleOutlined } from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import dayjs from "dayjs";
import type { ChartOptions } from "chart.js";
import type { ColumnsType } from "antd/es/table";
import type { GameAchievements, GamePeriod, GameResultRow, GameResultsPage, GameStatistics } from "@pkg/shared";
import TopPanel from "../../components/TopPanel.js";
import LineChart from "../../components/charts/LineChart.js";
import { GamesNav } from "../../components/games/GamesNav.js";
import { GamePicker, useSelectedGame } from "../../components/games/GamePicker.js";
import { rankedGames, type StatCard } from "../../games/registry.js";
import { api } from "../../api/endpoints.js";
import { formatDuration } from "../../lib/format-duration.js";

const PERIODS: { value: GamePeriod; label: string }[] = [
  { value: "all", label: "Увесь час" },
  { value: "30d", label: "30 днів" },
  { value: "month", label: "Цей місяць" },
];

const chartOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: { legend: { display: false } },
  scales: { y: { beginAtZero: true } },
} as ChartOptions<"line">;

const HISTORY_PAGE_SIZE = 10;

const statValue = (stats: GameStatistics, card: StatCard): number => {
  if (card.compute) return card.compute(stats);
  const raw = card.source === "extra" ? stats.extra[card.key] : (stats as unknown as Record<string, number>)[card.key];
  return Number(raw ?? 0);
};

const ALL_LEVELS = 0;
const ALL_THEMES = "";
const ALL_MODES = "";

export const GamesStatisticsPage = () => {
  const navigate = useNavigate();
  const [game, setGame] = useSelectedGame();
  const [period, setPeriod] = useState<GamePeriod>("all");
  const [level, setLevel] = useState<number>(ALL_LEVELS);
  const [themeChoice, setThemeChoice] = useState<string>(ALL_THEMES);
  const [modeChoice, setModeChoice] = useState<string>(ALL_MODES);
  const [stats, setStats] = useState<GameStatistics | null>(null);
  const [achievements, setAchievements] = useState<GameAchievements | null>(null);
  const [history, setHistory] = useState<GameResultsPage>({ rows: [], total: 0 });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const entry = rankedGames.find((g) => g.serverCode === game) ?? rankedGames[0]!;

  const difficulty = entry.difficulties && level !== ALL_LEVELS ? level : undefined;
  const theme = entry.themes && themeChoice !== ALL_THEMES ? themeChoice : undefined;
  const mode = entry.modes && modeChoice !== ALL_MODES ? modeChoice : undefined;
  useEffect(() => { setLevel(ALL_LEVELS); setThemeChoice(ALL_THEMES); setModeChoice(ALL_MODES); }, [game]);
  useEffect(() => { setPage(1); }, [game, period, difficulty, theme, mode]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    Promise.all([api.games.myStatistics(game, period, difficulty, theme, mode), api.games.myAchievements(game)])
      .then(([s, a]) => { if (!cancelled) { setStats(s); setAchievements(a); } })
      .catch(() => { if (!cancelled) setError("Не вдалося завантажити статистику."); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [game, period, difficulty, theme, mode]);

  useEffect(() => {
    let cancelled = false;
    setHistoryLoading(true);
    api.games.myResults(game, { page, limit: HISTORY_PAGE_SIZE, period, difficulty, theme, mode })
      .then((h) => { if (!cancelled) setHistory(h); })
      .catch(() => { if (!cancelled) setError("Не вдалося завантажити історію ігор."); })
      .finally(() => { if (!cancelled) setHistoryLoading(false); });
    return () => { cancelled = true; };
  }, [game, page, period, difficulty, theme, mode]);

  const chart = useMemo(() => {
    const recent = [...(stats?.recent ?? [])].reverse(); // oldest → newest
    return {
      labels: recent.map((r) => dayjs(r.createdAt).format("DD.MM HH:mm")),
      datasets: [{
        label: "Очки",
        data: recent.map((r) => r.score),
        borderColor: "#a855f7",
        backgroundColor: "rgba(168, 85, 247, 0.25)",
        fill: true,
        tension: 0.3,
        pointRadius: 4,
      }],
    };
  }, [stats]);

  const columns: ColumnsType<GameResultRow> = [
    { title: "Дата", dataIndex: "createdAt", render: (v: string) => dayjs(v).format("DD.MM.YYYY HH:mm") },
    { title: "Очки", dataIndex: "score", render: (v: number) => <b>{v.toLocaleString("uk-UA")}</b> },
    entry.historyColumn
      ? { title: entry.historyColumn.title, key: "game-specific", render: (_: unknown, r) => entry.historyColumn!.render(r) }
      : entry.showLines
        ? { title: "Лінії", dataIndex: "linesCleared" }
        : { title: "Довжина", key: "maxLength", render: (_: unknown, r) => Number(r.details?.maxLength ?? 0) },
    { title: "Рівень", dataIndex: "level", render: (v: number, r) => (r.difficulty !== v ? `${r.difficulty} → ${v}` : v) },
    { title: "Тривалість", dataIndex: "durationSeconds", render: (v: number) => formatDuration(v), responsive: ["sm"] },
    {
      title: "",
      key: "best",
      responsive: ["sm"],
      render: (_: unknown, r) => (stats && r.score === stats.bestScore ? <Tag color="gold">Рекорд</Tag> : null),
    },
  ];

  return (
    <div className="games-page">
      <TopPanel />
      <header className="games-header">
        <div>
          <h1>Моя статистика</h1>
          <p className="games-subtitle">Ваші результати, прогрес і досягнення.</p>
        </div>
        <div className="games-header__tools">
          <GamePicker value={game} onChange={setGame} />
          <GamesNav />
        </div>
      </header>

      <div className="lb-filters">
        <Segmented value={period} options={PERIODS} onChange={(v) => setPeriod(v as GamePeriod)} />
        {entry.difficulties && (
          <Segmented
            value={level}
            options={[{ value: ALL_LEVELS, label: "Усі рівні" }, ...entry.difficulties]}
            onChange={(v) => setLevel(Number(v))}
          />
        )}
        {entry.modes && (
          <Segmented
            value={modeChoice}
            options={[{ value: ALL_MODES, label: "Усі режими" }, ...entry.modes]}
            onChange={(v) => setModeChoice(String(v))}
          />
        )}
        {entry.themes && (
          <Select
            className="lb-theme-filter"
            value={themeChoice}
            options={[{ value: ALL_THEMES, label: "Усі теми" }, ...entry.themes]}
            onChange={setThemeChoice}
            aria-label="Тема карток"
          />
        )}
      </div>

      {error && <Alert type="error" showIcon message={error} className="games-alert" />}
      {loading && <Spin size="large" className="games-spin" />}

      {!loading && stats && stats.gamesPlayed === 0 && (
        <Card className="games-card">
          <Empty description={period === "all" && !difficulty && !theme && !mode ? "Ви ще не зіграли жодної партії" : "За цими фільтрами немає партій"}>
            <Button type="primary" icon={<PlayCircleOutlined />} onClick={() => navigate(entry.path ?? "/games")}>Зіграти</Button>
          </Empty>
        </Card>
      )}

      {!loading && stats && stats.gamesPlayed > 0 && (
        <>
          <div className="games-stats-grid">
            {(entry.statCards ?? []).map((card) => {
              const value = statValue(stats, card);
              return (
                <Card key={card.key} className="games-card">
                  {card.format === "duration"
                    ? <Statistic title={card.label} value={value ? formatDuration(value) : "—"} />
                    : card.format === "percent"
                      ? <Statistic title={card.label} value={value} suffix="%" />
                      : <Statistic title={card.label} value={value} groupSeparator=" " />}
                </Card>
              );
            })}
          </div>

          <Card className="games-card" title={`Динаміка результатів (останні ${stats.recent.length})`}>
            <div className="games-chart">
              <LineChart typeChart="line" labels={chart.labels} datasets={chart.datasets} options={chartOptions} />
            </div>
          </Card>

          {entry.StatsSection && <entry.StatsSection stats={stats} />}

          <Card className="games-card" title="Історія ігор">
            <Table<GameResultRow>
              rowKey="id"
              size="small"
              loading={historyLoading}
              dataSource={history.rows}
              pagination={{
                current: page,
                pageSize: HISTORY_PAGE_SIZE,
                total: history.total,
                showSizeChanger: false,
                onChange: setPage,
              }}
              columns={columns}
            />
          </Card>
        </>
      )}

      {!loading && achievements && achievements.total > 0 && (
        <Card className="games-card" title={`Досягнення · ${achievements.unlockedCount} / ${achievements.total}`}>
          <div className="achievements-grid">
            {achievements.achievements.map((a) => (
              <div key={a.code} className={`achievement${a.unlocked ? " achievement--unlocked" : ""}`}>
                <span className="achievement__icon" aria-hidden>{a.icon}</span>
                <div>
                  <b>{a.title}</b>
                  <p>{a.description}</p>
                  <small>{a.unlocked && a.unlockedAt ? `Відкрито ${dayjs(a.unlockedAt).format("DD.MM.YYYY")}` : "Ще не відкрито"}</small>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
};
