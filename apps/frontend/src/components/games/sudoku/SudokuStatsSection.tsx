import { useMemo } from "react";
import { Card, Table } from "antd";
import { SUDOKU_LEVELS, type GameStatistics } from "@pkg/shared";
import { formatDuration } from "../../../lib/format-duration.js";

const dur = (s: number) => (s > 0 ? formatDuration(s) : "—");

/** Sudoku-only part of the statistics page: records and averages per difficulty. */
export const SudokuStatsSection = ({ stats }: { stats: GameStatistics }) => {
  const rows = useMemo(() => SUDOKU_LEVELS.map((l) => {
    const d = stats.byDifficulty.find((x) => x.difficulty === l.level);
    const wins = d?.extra.wins ?? 0;
    return {
      key: l.level,
      level: `${l.level} · ${l.name}`,
      games: d?.gamesPlayed ?? 0,
      wins,
      winRate: d?.gamesPlayed ? `${Math.round((wins / d.gamesPlayed) * 100)}%` : "—",
      bestTime: d?.extra.bestWinSeconds ?? 0,
      avgTime: d?.extra.averageWinSeconds ?? 0,
      perfect: d?.extra.perfectWins ?? 0,
      avgMistakes: d?.extra.averageMistakes ?? 0,
      bestScore: d?.bestScore ?? 0,
    };
  }), [stats]);

  return (
    <Card className="games-card" title="Рекорди за складністю">
      <Table
        size="small"
        pagination={false}
        dataSource={rows}
        scroll={{ x: true }}
        columns={[
          { title: "Складність", dataIndex: "level" },
          { title: "Партій", dataIndex: "games" },
          { title: "Розв'язано", dataIndex: "wins" },
          { title: "Win Rate", dataIndex: "winRate", responsive: ["sm"] },
          { title: "Найкращий час", dataIndex: "bestTime", render: dur },
          { title: "Середній час", dataIndex: "avgTime", render: dur, responsive: ["md"] },
          { title: "Без помилок", dataIndex: "perfect", responsive: ["md"] },
          { title: "Сер. помилок", dataIndex: "avgMistakes", responsive: ["lg"] },
          { title: "Рекорд очок", dataIndex: "bestScore", responsive: ["sm"] },
        ]}
      />
    </Card>
  );
};
