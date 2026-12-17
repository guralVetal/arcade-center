import { useMemo } from "react";
import { Card, Statistic, Table } from "antd";
import dayjs from "dayjs";
import type { ChartOptions } from "chart.js";
import { SPACE_LEVELS, SPACE_WEAPONS, SPACE_WEAPON_INFO, spaceWeaponCount, type GameStatistics } from "@pkg/shared";
import LineChart from "../../charts/LineChart.js";
import { formatDuration } from "../../../lib/format-duration.js";

const lineOptions = (yTitle: string) => ({
  responsive: true,
  maintainAspectRatio: false,
  plugins: { legend: { display: false } },
  scales: { y: { beginAtZero: true, title: { display: true, text: yTitle }, ticks: { precision: 0 } } },
}) as ChartOptions<"line">;

const barOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: { legend: { display: true } },
  scales: {
    y: { beginAtZero: true, title: { display: true, text: "очки" } },
    games: { position: "right", beginAtZero: true, grid: { drawOnChartArea: false }, ticks: { precision: 0 } },
  },
};

/** Space Shooter part of the statistics page: favourite weapon, per-level table, wave/kill charts. */
export const SpaceStatsSection = ({ stats }: { stats: GameStatistics }) => {
  const levels = useMemo(() => SPACE_LEVELS.map((l) => {
    const d = stats.byDifficulty.find((x) => x.difficulty === l.level);
    return {
      key: l.level,
      level: `${l.level} · ${l.name}`,
      games: d?.gamesPlayed ?? 0,
      bestScore: d?.bestScore ?? 0,
      averageScore: d?.averageScore ?? 0,
      maxWave: d?.extra.maxWave ?? 0,
      enemies: d?.extra.enemiesDestroyed ?? 0,
      bosses: d?.extra.bossesDefeated ?? 0,
      longest: d?.extra.longestSeconds ?? 0,
    };
  }), [stats]);

  const charts = useMemo(() => {
    const recent = [...stats.recent].reverse(); // oldest → newest
    const labels = recent.map((r) => `${dayjs(r.createdAt).format("DD.MM HH:mm")} · L${r.difficulty}`);
    const played = levels.filter((l) => l.games > 0);
    return {
      waves: {
        labels,
        datasets: [{
          label: "Макс. хвиля", data: recent.map((r) => Number(r.details?.maxWave ?? 0)),
          borderColor: "#38bdf8", backgroundColor: "rgba(56, 189, 248, 0.2)", fill: true, tension: 0.3, pointRadius: 4,
        }],
      },
      kills: {
        labels,
        datasets: [
          { label: "Ворогів", data: recent.map((r) => Number(r.details?.enemiesDestroyed ?? 0)), backgroundColor: "rgba(248, 113, 113, 0.75)" },
          { label: "Астероїдів", data: recent.map((r) => Number(r.details?.asteroidsDestroyed ?? 0)), backgroundColor: "rgba(168, 162, 158, 0.75)" },
        ],
      },
      levels: {
        labels: played.map((l) => l.level),
        datasets: [
          { label: "Найкращий результат", data: played.map((l) => l.bestScore), backgroundColor: "rgba(168, 85, 247, 0.75)" },
          { label: "Середній результат", data: played.map((l) => l.averageScore), backgroundColor: "rgba(56, 189, 248, 0.6)" },
          { label: "Партій", data: played.map((l) => l.games), backgroundColor: "rgba(74, 222, 128, 0.8)", yAxisID: "games" },
        ],
      },
    };
  }, [stats, levels]);

  const fav = stats.extra.favoriteWeapon;
  const favorite = fav !== undefined && fav >= 0 ? SPACE_WEAPONS[fav] : undefined;
  const weaponsUsed = spaceWeaponCount(stats.extra.weaponsMask ?? 0);
  const count = (v: number) => (v ? v.toLocaleString("uk-UA") : "—");

  return (
    <>
      <div className="games-stats-grid">
        <Card className="games-card">
          <Statistic
            title="Улюблена зброя"
            value={favorite ? SPACE_WEAPON_INFO[favorite].title : "—"}
            valueStyle={favorite ? { color: SPACE_WEAPON_INFO[favorite].color } : undefined}
          />
        </Card>
        <Card className="games-card"><Statistic title="Використано видів зброї" value={`${weaponsUsed} / ${SPACE_WEAPONS.length}`} /></Card>
        <Card className="games-card"><Statistic title="Перемог у Boss Battles" value={stats.extra.bossesDefeated ?? 0} /></Card>
        <Card className="games-card"><Statistic title="Партій з переможеним босом" value={stats.extra.bossGames ?? 0} /></Card>
      </div>

      <Card className="games-card" title="Результати за рівнями складності">
        <Table
          size="small"
          pagination={false}
          dataSource={levels}
          columns={[
            { title: "Рівень", dataIndex: "level" },
            { title: "Партій", dataIndex: "games", align: "right" },
            { title: "Рекорд", dataIndex: "bestScore", align: "right", render: count },
            { title: "Середній", dataIndex: "averageScore", align: "right", render: count, responsive: ["md"] },
            { title: "Макс. хвиля", dataIndex: "maxWave", align: "right", render: count },
            { title: "Ворогів", dataIndex: "enemies", align: "right", render: count, responsive: ["sm"] },
            { title: "Босів", dataIndex: "bosses", align: "right", render: count, responsive: ["sm"] },
            { title: "Найдовша гра", dataIndex: "longest", align: "right", render: (v: number) => (v ? formatDuration(v) : "—"), responsive: ["md"] },
          ]}
        />
      </Card>
      <div className="ms-charts">
        <Card className="games-card" title="Прогрес за хвилями">
          <div className="games-chart">
            <LineChart typeChart="line" labels={charts.waves.labels} datasets={charts.waves.datasets} options={lineOptions("хвиля")} />
          </div>
        </Card>
        <Card className="games-card" title="Знищено за партію">
          <div className="games-chart">
            <LineChart typeChart="bar" labels={charts.kills.labels} datasets={charts.kills.datasets} options={{ ...lineOptions("кількість"), plugins: { legend: { display: true } } } as never} />
          </div>
        </Card>
        <Card className="games-card" title="Результати за рівнями">
          <div className="games-chart">
            <LineChart typeChart="bar" labels={charts.levels.labels} datasets={charts.levels.datasets} options={barOptions as never} />
          </div>
        </Card>
      </div>
    </>
  );
};
