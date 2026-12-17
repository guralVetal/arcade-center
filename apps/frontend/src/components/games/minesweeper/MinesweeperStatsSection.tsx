import { useMemo } from "react";
import { Card, Table } from "antd";
import dayjs from "dayjs";
import type { ChartOptions } from "chart.js";
import { MINESWEEPER_LEVELS, type GameStatistics } from "@pkg/shared";
import LineChart from "../../charts/LineChart.js";
import { formatDuration } from "../../../lib/format-duration.js";

const lineOptions = (yTitle: string, max?: number) => ({
  responsive: true,
  maintainAspectRatio: false,
  plugins: { legend: { display: false } },
  scales: { y: { beginAtZero: true, max, title: { display: true, text: yTitle } } },
}) as ChartOptions<"line">;

/** Minesweeper-only part of the statistics page: per-level records, time and win-rate charts. */
export const MinesweeperStatsSection = ({ stats }: { stats: GameStatistics }) => {
  const levels = useMemo(() => MINESWEEPER_LEVELS.map((l) => {
    const d = stats.byDifficulty.find((x) => x.difficulty === l.level);
    const wins = d?.extra.wins ?? 0;
    return {
      key: l.level,
      level: `${l.level} · ${l.name}`,
      board: `${l.rows}×${l.cols} / ${l.mines}`,
      games: d?.gamesPlayed ?? 0,
      wins,
      winRate: d?.gamesPlayed ? Math.round((wins / d.gamesPlayed) * 100) : 0,
      bestTime: d?.extra.bestWinSeconds ?? 0,
      avgTime: d?.extra.averageWinSeconds ?? 0,
      bestScore: d?.bestScore ?? 0,
    };
  }), [stats]);

  const charts = useMemo(() => {
    const recent = [...stats.recent].reverse(); // oldest → newest
    const winsOnly = recent.filter((r) => r.details?.won === true);
    let wins = 0;
    const winRate = recent.map((r, i) => {
      if (r.details?.won === true) wins++;
      return Math.round((wins / (i + 1)) * 100);
    });
    const label = (d: string) => dayjs(d).format("DD.MM HH:mm");
    return {
      time: {
        labels: winsOnly.map((r) => `${label(r.createdAt)} · L${r.difficulty}`),
        datasets: [{
          label: "Час перемоги, с", data: winsOnly.map((r) => r.durationSeconds),
          borderColor: "#22d3ee", backgroundColor: "rgba(34, 211, 238, 0.2)", fill: true, tension: 0.3, pointRadius: 4,
        }],
      },
      rate: {
        labels: recent.map((r) => label(r.createdAt)),
        datasets: [{
          label: "Відсоток перемог", data: winRate,
          borderColor: "#4ade80", backgroundColor: "rgba(74, 222, 128, 0.2)", fill: true, tension: 0.3, pointRadius: 3,
        }],
      },
    };
  }, [stats]);

  return (
    <>
      <Card className="games-card" title="Рекорди за рівнями">
        <Table
          size="small"
          pagination={false}
          dataSource={levels}
          columns={[
            { title: "Рівень", dataIndex: "level" },
            { title: "Поле / міни", dataIndex: "board", responsive: ["md"] },
            { title: "Партій", dataIndex: "games", align: "right" },
            { title: "Перемог", dataIndex: "wins", align: "right" },
            { title: "% перемог", dataIndex: "winRate", align: "right", render: (v: number) => `${v}%`, responsive: ["sm"] },
            { title: "Найкращий час", dataIndex: "bestTime", align: "right", render: (v: number) => (v ? formatDuration(v) : "—") },
            { title: "Середній час", dataIndex: "avgTime", align: "right", render: (v: number) => (v ? formatDuration(v) : "—"), responsive: ["md"] },
          ]}
        />
      </Card>
      <div className="ms-charts">
        <Card className="games-card" title={`Час перемог (останні ${charts.time.labels.length})`}>
          <div className="games-chart">
            <LineChart typeChart="line" labels={charts.time.labels} datasets={charts.time.datasets} options={lineOptions("секунди")} />
          </div>
        </Card>
        <Card className="games-card" title="Відсоток перемог (накопичувально)">
          <div className="games-chart">
            <LineChart typeChart="line" labels={charts.rate.labels} datasets={charts.rate.datasets} options={lineOptions("%", 100)} />
          </div>
        </Card>
      </div>
    </>
  );
};
