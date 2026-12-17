import { useMemo } from "react";
import { Card, Statistic, Table } from "antd";
import dayjs from "dayjs";
import type { ChartOptions } from "chart.js";
import { TD_DIFFICULTIES, TD_DIFFICULTY, TD_MODE_INFO, tdDifficultyByLevel, type GameStatistics, type TdMode } from "@pkg/shared";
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
 * Tower Defense part of the statistics page: lifetime totals, best results per difficulty and
 * per mode, score and wave charts. Everything comes from server-verified stored results.
 */
export const TdStatsSection = ({ stats }: { stats: GameStatistics }) => {
  const rows = useMemo(() => TD_DIFFICULTIES.map((code) => {
    const d = TD_DIFFICULTY[code];
    const s = stats.byDifficulty.find((x) => x.difficulty === d.level);
    return {
      key: code,
      difficulty: `${d.title} · ${d.titleUk}`,
      games: s?.gamesPlayed ?? 0,
      bestScore: s?.bestScore ?? 0,
      maxWave: s?.extra.maxWave ?? 0,
      victories: s?.extra.victories ?? 0,
      kills: s?.extra.enemiesKilled ?? 0,
      avgDuration: s?.averageDurationSeconds ?? 0,
    };
  }), [stats]);

  const charts = useMemo(() => {
    const recent = [...stats.recent].reverse();
    const labels = recent.map((r) => {
      const mode = TD_MODE_INFO[(r.details?.mode as TdMode) ?? "classic"]?.title ?? "";
      return `${dayjs(r.createdAt).format("DD.MM HH:mm")} · ${tdDifficultyByLevel(r.difficulty).title} · ${mode}`;
    });
    return {
      score: {
        labels,
        datasets: [{
          label: "Рахунок", data: recent.map((r) => r.score),
          borderColor: "#84cc16", backgroundColor: "rgba(132, 204, 22, 0.2)", fill: true, tension: 0.3, pointRadius: 4,
        }],
      },
      waves: {
        labels,
        datasets: [{ label: "Пройдено хвиль", data: recent.map((r) => Number(r.details?.wavesCompleted ?? 0)), backgroundColor: "rgba(249, 115, 22, 0.75)" }],
      },
    };
  }, [stats]);

  const e = stats.extra;
  return (
    <>
      <div className="games-stats-grid">
        <Card className="games-card"><Statistic title="Перемог" value={e.victories ?? 0} /></Card>
        <Card className="games-card"><Statistic title="Максимальна хвиля" value={count(e.maxWave ?? 0)} /></Card>
        <Card className="games-card"><Statistic title="Середня к-сть хвиль" value={count(e.averageWaves ?? 0)} /></Card>
        <Card className="games-card"><Statistic title="Знищено ворогів" value={count(e.enemiesKilled ?? 0)} /></Card>
        <Card className="games-card"><Statistic title="Знищено босів" value={count(e.bossesKilled ?? 0)} /></Card>
        <Card className="games-card"><Statistic title="Пропущено ворогів" value={count(e.enemiesEscaped ?? 0)} /></Card>
        <Card className="games-card"><Statistic title="Побудовано / покращено веж" value={`${count(e.towersBuilt ?? 0)} / ${count(e.towersUpgraded ?? 0)}`} /></Card>
        <Card className="games-card"><Statistic title="Зароблено золота" value={count(e.goldEarned ?? 0)} /></Card>
        <Card className="games-card"><Statistic title="Найдовша ідеальна серія" value={count(e.maxPerfectStreak ?? 0)} /></Card>
        <Card className="games-card"><Statistic title="Рекорд Classic" value={count(e.bestClassicScore ?? 0)} /></Card>
        <Card className="games-card"><Statistic title="Рекорд Endless (хвиля)" value={`${count(e.bestEndlessScore ?? 0)} (${e.maxEndlessWave ?? 0})`} /></Card>
        <Card className="games-card"><Statistic title="Виконано випробувань" value={count(e.challengesCompleted ?? 0)} /></Card>
      </div>

      <Card className="games-card" title="Найкращі результати за складністю">
        <Table
          size="small"
          pagination={false}
          dataSource={rows}
          columns={[
            { title: "Складність", dataIndex: "difficulty" },
            { title: "Партій", dataIndex: "games", align: "right" },
            { title: "Рекорд", dataIndex: "bestScore", align: "right", render: count },
            { title: "Макс. хвиля", dataIndex: "maxWave", align: "right", render: count },
            { title: "Перемог", dataIndex: "victories", align: "right", render: count, responsive: ["sm"] },
            { title: "Ворогів", dataIndex: "kills", align: "right", render: count, responsive: ["md"] },
            { title: "Сер. тривалість", dataIndex: "avgDuration", align: "right", render: (v: number) => (v ? formatDuration(v) : "—"), responsive: ["md"] },
          ]}
        />
      </Card>
      <div className="ms-charts">
        <Card className="games-card" title="Рахунок за партію">
          <div className="games-chart">
            <LineChart typeChart="line" labels={charts.score.labels} datasets={charts.score.datasets} options={lineOptions("очки")} />
          </div>
        </Card>
        <Card className="games-card" title="Пройдені хвилі">
          <div className="games-chart">
            <LineChart typeChart="bar" labels={charts.waves.labels} datasets={charts.waves.datasets} options={lineOptions("хвиль") as never} />
          </div>
        </Card>
      </div>
    </>
  );
};
