import { useMemo } from "react";
import { Card, Statistic, Table } from "antd";
import dayjs from "dayjs";
import type { ChartOptions } from "chart.js";
import { TB_CLASSIC_LEVEL_COUNT, TB_DIFFICULTIES, type GameStatistics } from "@pkg/shared";
import LineChart from "../../charts/LineChart.js";

const lineOptions = (yTitle: string) => ({
  responsive: true,
  maintainAspectRatio: false,
  plugins: { legend: { display: false } },
  scales: { y: { beginAtZero: true, title: { display: true, text: yTitle }, ticks: { precision: 0 } } },
}) as ChartOptions<"line">;

const count = (v: number) => (v ? v.toLocaleString("uk-UA") : "—");

/** Tennis Breakout part of the statistics page: victories, per-difficulty table, level/brick charts. */
export const BreakoutStatsSection = ({ stats }: { stats: GameStatistics }) => {
  const rows = useMemo(() => TB_DIFFICULTIES.map((d) => {
    const s = stats.byDifficulty.find((x) => x.difficulty === d.level);
    return {
      key: d.level,
      difficulty: d.name,
      games: s?.gamesPlayed ?? 0,
      bestScore: s?.bestScore ?? 0,
      averageScore: s?.averageScore ?? 0,
      maxLevel: s?.extra.maxLevel ?? 0,
      bricks: s?.extra.bricksDestroyed ?? 0,
      victories: s?.extra.victories ?? 0,
    };
  }), [stats]);

  const charts = useMemo(() => {
    const recent = [...stats.recent].reverse(); // oldest → newest
    const labels = recent.map((r) => `${dayjs(r.createdAt).format("DD.MM HH:mm")} · ${TB_DIFFICULTIES[r.difficulty - 1]?.name ?? r.difficulty}`);
    return {
      levels: {
        labels,
        datasets: [{
          label: "Досягнутий рівень", data: recent.map((r) => Number(r.details?.levelReached ?? r.level)),
          borderColor: "#a3e635", backgroundColor: "rgba(163, 230, 53, 0.2)", fill: true, tension: 0.3, pointRadius: 4,
        }],
      },
      bricks: {
        labels,
        datasets: [{
          label: "Знищено блоків", data: recent.map((r) => Number(r.details?.bricksDestroyed ?? 0)),
          backgroundColor: "rgba(56, 189, 248, 0.75)",
        }],
      },
    };
  }, [stats]);

  const fastest = stats.extra.fastestLevelMs ?? 0;
  return (
    <>
      <div className="games-stats-grid">
        <Card className="games-card"><Statistic title="Перемог у Classic" value={stats.extra.victories ?? 0} /></Card>
        <Card className="games-card">
          <Statistic title="Найбільше рівнів за гру" value={`${stats.extra.maxLevelsCompleted ?? 0} / ${TB_CLASSIC_LEVEL_COUNT}`} />
        </Card>
        <Card className="games-card"><Statistic title="Ідеальних рівнів" value={stats.extra.perfectLevels ?? 0} /></Card>
        <Card className="games-card">
          <Statistic title="Найшвидший рівень" value={fastest ? `${(fastest / 1000).toFixed(1)} с` : "—"} />
        </Card>
        <Card className="games-card"><Statistic title="Рекорд Endless" value={count(stats.extra.bestEndlessScore ?? 0)} /></Card>
        <Card className="games-card"><Statistic title="Вибухів" value={stats.extra.explosions ?? 0} /></Card>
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
            { title: "Блоків", dataIndex: "bricks", align: "right", render: count, responsive: ["sm"] },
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
        <Card className="games-card" title="Знищено блоків за партію">
          <div className="games-chart">
            <LineChart typeChart="bar" labels={charts.bricks.labels} datasets={charts.bricks.datasets} options={lineOptions("блоків") as never} />
          </div>
        </Card>
      </div>
    </>
  );
};
