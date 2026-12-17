import { useMemo } from "react";
import { Card, Statistic, Table } from "antd";
import dayjs from "dayjs";
import type { ChartOptions } from "chart.js";
import { PB_MODES, PB_TABLES, pbTable, type GameStatistics, type PbMode } from "@pkg/shared";
import LineChart from "../../charts/LineChart.js";
import { formatDuration } from "../../../lib/format-duration.js";

const lineOptions = (yTitle: string) => ({
  responsive: true,
  maintainAspectRatio: false,
  plugins: { legend: { display: false } },
  scales: { y: { beginAtZero: true, title: { display: true, text: yTitle }, ticks: { precision: 0 } } },
}) as ChartOptions<"line">;

const count = (v: number) => (v ? v.toLocaleString("uk-UA") : "—");

/**
 * Pinball part of the statistics page: lifetime totals, best result per table and per mode,
 * score and bumper charts. Values come only from stored results — older games simply don't
 * contribute to aggregates they never recorded.
 */
export const PinballStatsSection = ({ stats }: { stats: GameStatistics }) => {
  const rows = useMemo(() => PB_TABLES.map((t) => {
    const s = stats.byDifficulty.find((x) => x.difficulty === t.id);
    return {
      key: t.id,
      table: `${t.theme.emoji} ${t.name}`,
      games: s?.gamesPlayed ?? 0,
      bestScore: s?.bestScore ?? 0,
      averageScore: s?.averageScore ?? 0,
      avgDuration: s?.averageDurationSeconds ?? 0,
      maxCombo: s?.extra.maxComboChain ?? 0,
      missions: s?.extra.missionsCompleted ?? 0,
    };
  }), [stats]);

  const charts = useMemo(() => {
    const recent = [...stats.recent].reverse();
    const labels = recent.map((r) => {
      const mode = PB_MODES[(r.details?.mode as PbMode) ?? "classic"]?.title ?? "";
      return `${dayjs(r.createdAt).format("DD.MM HH:mm")} · ${pbTable(r.difficulty).name} · ${mode}`;
    });
    return {
      score: {
        labels,
        datasets: [{
          label: "Рахунок", data: recent.map((r) => r.score),
          borderColor: "#f472b6", backgroundColor: "rgba(244, 114, 182, 0.2)", fill: true, tension: 0.3, pointRadius: 4,
        }],
      },
      bumpers: {
        labels,
        datasets: [{ label: "Удари по бамперах", data: recent.map((r) => Number(r.details?.bumpersHit ?? 0)), backgroundColor: "rgba(56, 189, 248, 0.75)" }],
      },
    };
  }, [stats]);

  const e = stats.extra;
  return (
    <>
      <div className="games-stats-grid">
        <Card className="games-card"><Statistic title="Зіграно кульок" value={count(e.ballsPlayed ?? 0)} /></Card>
        <Card className="games-card"><Statistic title="Найкраще комбо" value={e.maxComboChain ? `${e.maxComboChain} поспіль (×${e.maxCombo ?? 1})` : "—"} /></Card>
        <Card className="games-card"><Statistic title="Виконано місій" value={count(e.missionsCompleted ?? 0)} /></Card>
        <Card className="games-card"><Statistic title="Додаткових кульок" value={count(e.extraBalls ?? 0)} /></Card>
        <Card className="games-card"><Statistic title="Перемог у Mission Mode" value={e.victories ?? 0} /></Card>
        <Card className="games-card"><Statistic title="Середня тривалість" value={stats.averageDurationSeconds ? formatDuration(stats.averageDurationSeconds) : "—"} /></Card>
        <Card className="games-card"><Statistic title="Рекорд Classic" value={count(e.bestClassicScore ?? 0)} /></Card>
        <Card className="games-card"><Statistic title="Рекорд Time Attack" value={count(e.bestTimeAttackScore ?? 0)} /></Card>
        <Card className="games-card"><Statistic title="Рекорд Mission Mode" value={count(e.bestMissionScore ?? 0)} /></Card>
      </div>

      <Card className="games-card" title="Найкращі результати за столами">
        <Table
          size="small"
          pagination={false}
          dataSource={rows}
          columns={[
            { title: "Стіл", dataIndex: "table" },
            { title: "Партій", dataIndex: "games", align: "right" },
            { title: "Рекорд", dataIndex: "bestScore", align: "right", render: count },
            { title: "Середній", dataIndex: "averageScore", align: "right", render: count, responsive: ["md"] },
            { title: "Сер. тривалість", dataIndex: "avgDuration", align: "right", render: (v: number) => (v ? formatDuration(v) : "—"), responsive: ["md"] },
            { title: "Комбо", dataIndex: "maxCombo", align: "right", render: count, responsive: ["sm"] },
            { title: "Місій", dataIndex: "missions", align: "right", render: count, responsive: ["sm"] },
          ]}
        />
      </Card>
      <div className="ms-charts">
        <Card className="games-card" title="Рахунок за партію">
          <div className="games-chart">
            <LineChart typeChart="line" labels={charts.score.labels} datasets={charts.score.datasets} options={lineOptions("очки")} />
          </div>
        </Card>
        <Card className="games-card" title="Удари по бамперах">
          <div className="games-chart">
            <LineChart typeChart="bar" labels={charts.bumpers.labels} datasets={charts.bumpers.datasets} options={lineOptions("ударів") as never} />
          </div>
        </Card>
      </div>
    </>
  );
};
