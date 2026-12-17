import "chart.js/auto";
import { Card, Empty } from "antd";
import { Bar, Line } from "react-chartjs-2";
import dayjs from "dayjs";
import type { ChartOptions } from "chart.js";
import type { ProfileOverview } from "@pkg/shared";
import { rankedGames } from "../../games/registry.js";
import { useAppSelector } from "../../store/hooks.js";
import { formatNumber } from "../../lib/profile-format.js";

const SERIES = { light: "#2a78d6", dark: "#3987e5" };
const STATUS = { good: "#0ca30c", critical: "#d03b3b" };

const useChartTheme = () => {
  const dark = useAppSelector((s) => s.theme.theme) === "dark";
  return {
    dark,
    series: dark ? SERIES.dark : SERIES.light,
    grid: dark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.06)",
    ink: dark ? "#c3c2b7" : "#52514e",
  };
};

const baseOptions = (t: ReturnType<typeof useChartTheme>) => ({
  responsive: true,
  maintainAspectRatio: false,
  interaction: { mode: "index" as const, intersect: false },
  plugins: { legend: { display: false } },
  scales: {
    x: { grid: { display: false }, ticks: { color: t.ink, maxRotation: 0, autoSkipPadding: 12 } },
    y: { beginAtZero: true, grid: { color: t.grid }, border: { display: false }, ticks: { color: t.ink, precision: 0 } },
  },
});

export const XpProgressChart = ({ timeline }: { timeline: ProfileOverview["xpTimeline"] }) => {
  const t = useChartTheme();
  if (timeline.length === 0) return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="XP з'явиться після першої партії" />;
  const options = {
    ...baseOptions(t),
    plugins: {
      legend: { display: false },
      tooltip: { callbacks: { label: (c: { parsed: { y: number }; dataIndex: number }) => `Усього ${formatNumber(c.parsed.y)} XP (+${timeline[c.dataIndex]!.xp})` } },
    },
  } as ChartOptions<"line">;
  return (
    <div className="profile-chart" role="img" aria-label="Накопичення XP за часом">
      <Line
        options={options}
        data={{
          labels: timeline.map((p) => dayjs(p.date).format("DD.MM")),
          datasets: [{
            data: timeline.map((p) => p.totalXp), borderColor: t.series, backgroundColor: `${t.series}22`,
            borderWidth: 2, pointRadius: timeline.length > 30 ? 0 : 4, pointHoverRadius: 5, fill: true, tension: 0.25,
          }],
        }}
      />
    </div>
  );
};

export const ActivityChart = ({ activity }: { activity: ProfileOverview["activity"] }) => {
  const t = useChartTheme();
  const options = {
    ...baseOptions(t),
    plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c: { parsed: { y: number } }) => `Партій: ${c.parsed.y}` } } },
  } as ChartOptions<"bar">;
  return (
    <div className="profile-chart" role="img" aria-label="Кількість партій за останні 30 днів">
      <Bar
        options={options}
        data={{
          labels: activity.map((d) => dayjs(d.date).format("DD.MM")),
          datasets: [{ data: activity.map((d) => d.games), backgroundColor: t.series, borderRadius: 4, borderSkipped: "bottom", maxBarThickness: 18 }],
        }}
      />
    </div>
  );
};

/** Horizontal bars with direct labels — each game in its fixed color. */
export const GamesDistribution = ({ games }: { games: ProfileOverview["games"] }) => {
  const t = useChartTheme();
  const total = games.reduce((s, g) => s + g.gamesPlayed, 0);
  if (total === 0) return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Ще немає партій" />;
  return (
    <ul className="dist-bars" aria-label="Розподіл партій між іграми">
      {rankedGames.map((entry) => {
        const n = games.find((g) => g.gameCode === entry.serverCode)?.gamesPlayed ?? 0;
        const pct = (n / total) * 100;
        const color = t.dark ? entry.profile?.colorDark : entry.profile?.color;
        return (
          <li key={entry.code} title={`${entry.title}: ${n} (${pct.toFixed(0)}%)`}>
            <span className="dist-bars__label"><span className="dist-bars__swatch" style={{ background: color }} />{entry.title}</span>
            <span className="dist-bars__track"><span className="dist-bars__fill" style={{ width: `${pct}%`, background: color }} /></span>
            <span className="dist-bars__value">{n} · {pct.toFixed(0)}%</span>
          </li>
        );
      })}
    </ul>
  );
};

export const WinLossMeter = ({ wins, losses }: { wins: number; losses: number }) => {
  const total = wins + losses;
  if (total === 0) return <p className="profile-muted">Ще немає ігор з перемогою чи поразкою (Сапер, 2048, Memory).</p>;
  const winPct = (wins / total) * 100;
  return (
    <div className="winloss" aria-label={`Перемоги ${wins}, поразки ${losses}`}>
      <div className="winloss__bar">
        {wins > 0 && <span style={{ width: `${winPct}%`, background: STATUS.good }} title={`Перемоги: ${wins}`} />}
        {losses > 0 && <span style={{ width: `${100 - winPct}%`, background: STATUS.critical }} title={`Поразки: ${losses}`} />}
      </div>
      <div className="winloss__legend">
        <span><i style={{ background: STATUS.good }} />✓ Перемоги <b>{wins}</b> ({winPct.toFixed(1)}%)</span>
        <span><i style={{ background: STATUS.critical }} />✗ Поразки <b>{losses}</b></span>
      </div>
    </div>
  );
};

export const ProfileCharts = ({ overview }: { overview: ProfileOverview }) => (
  <div className="profile-charts">
    <Card className="profile-card" title="XP Progress"><XpProgressChart timeline={overview.xpTimeline} /></Card>
    <Card className="profile-card" title="Активність за 30 днів"><ActivityChart activity={overview.activity} /></Card>
    <Card className="profile-card" title="Розподіл партій"><GamesDistribution games={overview.games} /></Card>
    <Card className="profile-card" title="Перемоги / поразки">
      <WinLossMeter wins={overview.stats.totalWins} losses={overview.stats.totalLosses} />
    </Card>
  </div>
);
