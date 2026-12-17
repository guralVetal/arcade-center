import { useMemo } from "react";
import { Card, Table } from "antd";
import dayjs from "dayjs";
import type { ChartOptions } from "chart.js";
import { MEMORY_LEVELS, type GameStatistics } from "@pkg/shared";
import LineChart from "../../charts/LineChart.js";
import { formatDuration } from "../../../lib/format-duration.js";

const lineOptions = (yTitle: string) => ({
  responsive: true,
  maintainAspectRatio: false,
  plugins: { legend: { display: false } },
  scales: { y: { beginAtZero: true, title: { display: true, text: yTitle } } },
}) as ChartOptions<"line">;

const progressOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: { legend: { display: true } },
  scales: {
    y: { beginAtZero: true, title: { display: true, text: "очки" } },
    wins: { position: "right", beginAtZero: true, grid: { drawOnChartArea: false }, ticks: { precision: 0 } },
  },
};

/** Memory-only part of the statistics page: per-level records, time / moves dynamics, progress. */
export const MemoryStatsSection = ({ stats }: { stats: GameStatistics }) => {
  const levels = useMemo(() => MEMORY_LEVELS.map((l) => {
    const d = stats.byDifficulty.find((x) => x.difficulty === l.level);
    return {
      key: l.level,
      level: `${l.level} · ${l.name}`,
      board: `${l.rows}×${l.cols} / ${l.pairs} пар`,
      games: d?.gamesPlayed ?? 0,
      wins: d?.extra.wins ?? 0,
      bestScore: d?.bestScore ?? 0,
      bestTime: d?.extra.bestWinSeconds ?? 0,
      avgTime: d?.extra.averageWinSeconds ?? 0,
      minMoves: d?.extra.minMoves ?? 0,
      avgMoves: d?.extra.averageMoves ?? 0,
    };
  }), [stats]);

  const charts = useMemo(() => {
    // Only finished games have a meaningful time and move count; oldest → newest.
    const wins = [...stats.recent].reverse().filter((r) => r.details?.won === true);
    const labels = wins.map((r) => `${dayjs(r.createdAt).format("DD.MM HH:mm")} · L${r.difficulty}`);
    return {
      time: {
        labels,
        datasets: [{
          label: "Час проходження, с", data: wins.map((r) => r.durationSeconds),
          borderColor: "#22d3ee", backgroundColor: "rgba(34, 211, 238, 0.2)", fill: true, tension: 0.3, pointRadius: 4,
        }],
      },
      moves: {
        labels,
        datasets: [{
          label: "Ходів", data: wins.map((r) => Number(r.details?.moves ?? 0)),
          borderColor: "#f59e0b", backgroundColor: "rgba(245, 158, 11, 0.2)", fill: true, tension: 0.3, pointRadius: 4,
        }],
      },
      progress: {
        labels: levels.map((l) => l.level),
        datasets: [
          { label: "Найкращий результат", data: levels.map((l) => l.bestScore), backgroundColor: "rgba(168, 85, 247, 0.7)" },
          { label: "Перемог", data: levels.map((l) => l.wins), backgroundColor: "rgba(74, 222, 128, 0.8)", yAxisID: "wins" },
        ],
      },
    };
  }, [stats, levels]);

  const time = (v: number) => (v ? formatDuration(v) : "—");
  const count = (v: number) => (v ? v : "—");

  return (
    <>
      <Card className="games-card" title="Рекорди за рівнями">
        <Table
          size="small"
          pagination={false}
          dataSource={levels}
          columns={[
            { title: "Рівень", dataIndex: "level" },
            { title: "Поле", dataIndex: "board", responsive: ["md"] },
            { title: "Партій", dataIndex: "games", align: "right", responsive: ["sm"] },
            { title: "Перемог", dataIndex: "wins", align: "right" },
            { title: "Рекорд", dataIndex: "bestScore", align: "right", render: (v: number) => v.toLocaleString("uk-UA") },
            { title: "Найкращий час", dataIndex: "bestTime", align: "right", render: time },
            { title: "Сер. час", dataIndex: "avgTime", align: "right", render: time, responsive: ["md"] },
            { title: "Мін. ходів", dataIndex: "minMoves", align: "right", render: count },
            { title: "Сер. ходів", dataIndex: "avgMoves", align: "right", render: count, responsive: ["md"] },
          ]}
        />
      </Card>
      <div className="ms-charts">
        <Card className="games-card" title={`Час проходження (останні ${charts.time.labels.length} перемог)`}>
          <div className="games-chart">
            <LineChart typeChart="line" labels={charts.time.labels} datasets={charts.time.datasets} options={lineOptions("секунди")} />
          </div>
        </Card>
        <Card className="games-card" title="Кількість ходів">
          <div className="games-chart">
            <LineChart typeChart="line" labels={charts.moves.labels} datasets={charts.moves.datasets} options={lineOptions("ходи")} />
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
