import { useMemo } from "react";
import { Card, Table } from "antd";
import dayjs from "dayjs";
import type { ChartOptions } from "chart.js";
import { SIMON_DIFFICULTIES, SIMON_MODES, type GameStatistics, type SimonMode } from "@pkg/shared";
import LineChart from "../../charts/LineChart.js";
import { formatReaction } from "./SimonHud.js";

const lineOptions = (yTitle: string) => ({
  responsive: true,
  maintainAspectRatio: false,
  plugins: { legend: { display: false } },
  scales: { y: { beginAtZero: true, title: { display: true, text: yTitle }, ticks: { precision: 0 } } },
}) as ChartOptions<"line">;

const modeTitle = (mode: unknown): string => SIMON_MODES[mode as SimonMode]?.title ?? "—";

/** Simon-only part of the statistics page: per-difficulty records, rounds and reaction dynamics. */
export const SimonStatsSection = ({ stats }: { stats: GameStatistics }) => {
  const levels = useMemo(() => SIMON_DIFFICULTIES.map((l) => {
    const d = stats.byDifficulty.find((x) => x.difficulty === l.level);
    return {
      key: l.level,
      level: `${l.level} · ${l.name}`,
      buttons: l.buttons,
      games: d?.gamesPlayed ?? 0,
      bestScore: d?.bestScore ?? 0,
      maxRounds: d?.extra.maxRounds ?? 0,
      maxSequence: d?.extra.maxSequence ?? 0,
      avgRounds: d?.extra.averageRounds ?? 0,
      maxCombo: d?.extra.maxCombo ?? 0,
      avgReaction: d?.extra.avgReactionMs ?? 0,
      fastest: d?.extra.fastestReactionMs ?? 0,
    };
  }), [stats]);

  const charts = useMemo(() => {
    const games = [...stats.recent].reverse(); // oldest → newest
    const labels = games.map((r) => `${dayjs(r.createdAt).format("DD.MM HH:mm")} · ${modeTitle(r.details?.mode)} L${r.difficulty}`);
    return {
      rounds: {
        labels,
        datasets: [{
          label: "Пройдено раундів", data: games.map((r) => Number(r.details?.roundsCompleted ?? 0)),
          borderColor: "#22c55e", backgroundColor: "rgba(34, 197, 94, 0.2)", fill: true, tension: 0.3, pointRadius: 4,
        }],
      },
      reaction: {
        labels,
        datasets: [{
          label: "Середня реакція, мс", data: games.map((r) => Number(r.details?.avgReactionMs ?? 0)),
          borderColor: "#3b82f6", backgroundColor: "rgba(59, 130, 246, 0.2)", fill: true, tension: 0.3, pointRadius: 4,
        }],
      },
    };
  }, [stats]);

  const count = (v: number) => (v ? v : "—");

  return (
    <>
      <Card className="games-card" title="Рекорди за складністю">
        <Table
          size="small"
          pagination={false}
          dataSource={levels}
          columns={[
            { title: "Складність", dataIndex: "level" },
            { title: "Кнопок", dataIndex: "buttons", align: "right", responsive: ["md"] },
            { title: "Партій", dataIndex: "games", align: "right", responsive: ["sm"] },
            { title: "Рекорд", dataIndex: "bestScore", align: "right", render: (v: number) => v.toLocaleString("uk-UA") },
            { title: "Макс. раундів", dataIndex: "maxRounds", align: "right", render: count },
            { title: "Макс. послідовність", dataIndex: "maxSequence", align: "right", render: count, responsive: ["md"] },
            { title: "Сер. раундів", dataIndex: "avgRounds", align: "right", render: count, responsive: ["md"] },
            { title: "Макс. комбо", dataIndex: "maxCombo", align: "right", render: count, responsive: ["sm"] },
            { title: "Сер. реакція", dataIndex: "avgReaction", align: "right", render: formatReaction },
            { title: "Найшвидша", dataIndex: "fastest", align: "right", render: formatReaction, responsive: ["md"] },
          ]}
        />
        <p className="game-muted">
          Найкращі результати за режимами (обраний період): Classic — {(stats.extra.bestClassicScore ?? 0).toLocaleString("uk-UA")} ·
          {" "}Time Attack — {(stats.extra.bestTimeAttackScore ?? 0).toLocaleString("uk-UA")}. Інші режими обирайте у фільтрі вище.
        </p>
      </Card>
      <div className="ms-charts">
        <Card className="games-card" title={`Раунди (останні ${charts.rounds.labels.length} партій)`}>
          <div className="games-chart">
            <LineChart typeChart="line" labels={charts.rounds.labels} datasets={charts.rounds.datasets} options={lineOptions("раунди")} />
          </div>
        </Card>
        <Card className="games-card" title="Середній час реакції">
          <div className="games-chart">
            <LineChart typeChart="line" labels={charts.reaction.labels} datasets={charts.reaction.datasets} options={lineOptions("мс")} />
          </div>
        </Card>
      </div>
    </>
  );
};
