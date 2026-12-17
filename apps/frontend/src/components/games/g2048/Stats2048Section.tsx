import { useMemo } from "react";
import { Card, Table } from "antd";
import dayjs from "dayjs";
import type { ChartOptions } from "chart.js";
import { G2048_LEVELS, type GameStatistics } from "@pkg/shared";
import LineChart from "../../charts/LineChart.js";
import { formatDuration } from "../../../lib/format-duration.js";

const chartOptions = (opts: { log?: boolean; legend?: boolean } = {}) => ({
  responsive: true,
  maintainAspectRatio: false,
  plugins: { legend: { display: !!opts.legend } },
  scales: { y: opts.log ? { type: "logarithmic", min: 2 } : { beginAtZero: true } },
}) as ChartOptions<"line">;

/** 2048-only part of the statistics page: per-level progress and max-tile dynamics. */
export const Stats2048Section = ({ stats }: { stats: GameStatistics }) => {
  const levels = useMemo(() => G2048_LEVELS.map((l) => {
    const d = stats.byDifficulty.find((x) => x.difficulty === l.level);
    const wins = d?.extra.wins ?? 0;
    return {
      key: l.level,
      level: `${l.level} · ${l.name}`,
      board: `${l.size}×${l.size} → ${l.target}`,
      games: d?.gamesPlayed ?? 0,
      wins,
      winRate: d?.gamesPlayed ? Math.round((wins / d.gamesPlayed) * 100) : 0,
      bestScore: d?.bestScore ?? 0,
      maxTile: d?.extra.maxTile ?? 0,
      avgTime: d?.averageDurationSeconds ?? 0,
    };
  }), [stats]);

  const charts = useMemo(() => {
    const recent = [...stats.recent].reverse(); // oldest → newest
    return {
      tiles: {
        labels: recent.map((r) => `${dayjs(r.createdAt).format("DD.MM HH:mm")} · L${r.difficulty}`),
        datasets: [{
          label: "Макс. плитка", data: recent.map((r) => Number(r.details?.maxTile ?? 0)),
          borderColor: "#f59e0b", backgroundColor: "rgba(245, 158, 11, 0.2)", fill: true, tension: 0.3, pointRadius: 4,
        }],
      },
      progress: {
        labels: levels.map((l) => l.level),
        datasets: [
          { label: "Найкращий рахунок", data: levels.map((l) => l.bestScore), backgroundColor: "rgba(168, 85, 247, 0.7)" },
          { label: "Перемог", data: levels.map((l) => l.wins), backgroundColor: "rgba(74, 222, 128, 0.8)", yAxisID: "wins" },
        ],
      },
    };
  }, [stats, levels]);

  const progressOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: { legend: { display: true } },
    scales: {
      y: { beginAtZero: true, title: { display: true, text: "очки" } },
      wins: { position: "right", beginAtZero: true, grid: { drawOnChartArea: false }, ticks: { precision: 0 } },
    },
  };

  return (
    <>
      <Card className="games-card" title="Рекорди за рівнями">
        <Table
          size="small"
          pagination={false}
          dataSource={levels}
          columns={[
            { title: "Рівень", dataIndex: "level" },
            { title: "Поле → ціль", dataIndex: "board", responsive: ["md"] },
            { title: "Партій", dataIndex: "games", align: "right" },
            { title: "Перемог", dataIndex: "wins", align: "right" },
            { title: "% перемог", dataIndex: "winRate", align: "right", render: (v: number) => `${v}%`, responsive: ["sm"] },
            { title: "Рекорд", dataIndex: "bestScore", align: "right", render: (v: number) => v.toLocaleString("uk-UA") },
            { title: "Макс. плитка", dataIndex: "maxTile", align: "right", responsive: ["sm"] },
            { title: "Сер. час", dataIndex: "avgTime", align: "right", render: (v: number) => (v ? formatDuration(v) : "—"), responsive: ["md"] },
          ]}
        />
      </Card>
      <div className="ms-charts">
        <Card className="games-card" title="Динаміка максимальної плитки">
          <div className="games-chart">
            <LineChart typeChart="line" labels={charts.tiles.labels} datasets={charts.tiles.datasets} options={chartOptions({ log: true })} />
          </div>
        </Card>
        <Card className="games-card" title="Прогрес за рівнями">
          <div className="games-chart">
            <LineChart typeChart="bar" labels={charts.progress.labels} datasets={charts.progress.datasets} options={progressOptions} />
          </div>
        </Card>
      </div>
    </>
  );
};
