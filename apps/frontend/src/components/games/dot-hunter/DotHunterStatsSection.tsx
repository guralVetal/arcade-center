import { useMemo } from "react";
import { Card, Statistic, Table } from "antd";
import dayjs from "dayjs";
import type { ChartOptions } from "chart.js";
import { DH_DIFFICULTIES, DH_LEVEL_COUNT, type GameStatistics } from "@pkg/shared";
import LineChart from "../../charts/LineChart.js";

const lineOptions = (yTitle: string) => ({
  responsive: true,
  maintainAspectRatio: false,
  plugins: { legend: { display: false } },
  scales: { y: { beginAtZero: true, title: { display: true, text: yTitle }, ticks: { precision: 0 } } },
}) as ChartOptions<"line">;

const count = (v: number) => (v ? v.toLocaleString("uk-UA") : "—");

/** DotHunter part of the statistics page: per-difficulty records, level and ghost charts. */
export const DotHunterStatsSection = ({ stats }: { stats: GameStatistics }) => {
  const rows = useMemo(() => DH_DIFFICULTIES.map((d) => {
    const s = stats.byDifficulty.find((x) => x.difficulty === d.level);
    return {
      key: d.level,
      difficulty: d.name,
      games: s?.gamesPlayed ?? 0,
      bestScore: s?.bestScore ?? 0,
      averageScore: s?.averageScore ?? 0,
      maxLevel: s?.extra.maxLevel ?? 0,
      ghosts: s?.extra.ghostsEaten ?? 0,
      victories: s?.extra.victories ?? 0,
    };
  }), [stats]);

  const charts = useMemo(() => {
    const recent = [...stats.recent].reverse(); // oldest → newest
    const labels = recent.map((r) => `${dayjs(r.createdAt).format("DD.MM HH:mm")} · ${DH_DIFFICULTIES[r.difficulty - 1]?.name ?? r.difficulty}`);
    return {
      levels: {
        labels,
        datasets: [{
          label: "Досягнутий рівень", data: recent.map((r) => Number(r.details?.levelReached ?? r.level)),
          borderColor: "#facc15", backgroundColor: "rgba(250, 204, 21, 0.2)", fill: true, tension: 0.3, pointRadius: 4,
        }],
      },
      ghosts: {
        labels,
        datasets: [{
          label: "З'їдено привидів", data: recent.map((r) => Number(r.details?.ghostsEaten ?? 0)),
          backgroundColor: "rgba(96, 165, 250, 0.75)",
        }],
      },
    };
  }, [stats]);

  return (
    <>
      <div className="games-stats-grid">
        <Card className="games-card"><Statistic title={`Перемог (${DH_LEVEL_COUNT} рівнів)`} value={stats.extra.victories ?? 0} /></Card>
        <Card className="games-card">
          <Statistic title="Найбільше рівнів за гру" value={stats.extra.maxLevelsCompleted ?? 0} />
        </Card>
        <Card className="games-card"><Statistic title="Рівнів без втрат" value={stats.extra.perfectLevels ?? 0} /></Card>
        <Card className="games-card"><Statistic title="Найкраще комбо привидів" value={`${stats.extra.maxGhostCombo ?? 0} / 4`} /></Card>
        <Card className="games-card"><Statistic title="Енергетичних точок" value={count(stats.extra.powerPelletsCollected ?? 0)} /></Card>
        <Card className="games-card"><Statistic title="Ідеальних збирань" value={stats.extra.perfectCollections ?? 0} /></Card>
      </div>

      <Card className="games-card" title="Результати за рівнями складності">
        <Table
          size="small"
          pagination={false}
          dataSource={rows}
          columns={[
            { title: "Складність", dataIndex: "difficulty" },
            { title: "Партій", dataIndex: "games", align: "right" },
            { title: "Рекорд", dataIndex: "bestScore", align: "right", render: count },
            { title: "Середній", dataIndex: "averageScore", align: "right", render: count, responsive: ["md"] },
            { title: "Макс. рівень", dataIndex: "maxLevel", align: "right", render: count },
            { title: "Привидів", dataIndex: "ghosts", align: "right", render: count, responsive: ["sm"] },
            { title: "Перемог", dataIndex: "victories", align: "right", render: count, responsive: ["sm"] },
          ]}
        />
      </Card>
      <div className="ms-charts">
        <Card className="games-card" title="Досягнутий рівень">
          <div className="games-chart">
            <LineChart typeChart="line" labels={charts.levels.labels} datasets={charts.levels.datasets} options={lineOptions("рівень")} />
          </div>
        </Card>
        <Card className="games-card" title="З'їдено привидів за партію">
          <div className="games-chart">
            <LineChart typeChart="bar" labels={charts.ghosts.labels} datasets={charts.ghosts.datasets} options={lineOptions("привидів") as never} />
          </div>
        </Card>
      </div>
    </>
  );
};
