import { Card } from "antd";
import type { OverallStats as OverallStatsData } from "@pkg/shared";
import { formatDuration } from "../../lib/format-duration.js";
import { formatNumber } from "../../lib/profile-format.js";

/** Headline tiles (games, XP, medals, time) — numbers, not charts. */
export const SummaryTiles = ({ stats }: { stats: OverallStatsData }) => (
  <div className="profile-tiles">
    <div className="profile-tile"><span>Зіграно партій</span><b>{formatNumber(stats.totalGames)}</b></div>
    <div className="profile-tile"><span>Загальний XP</span><b>{formatNumber(stats.totalXp)}</b></div>
    <div className="profile-tile"><span>Медалей</span><b>{stats.achievementsUnlocked}<small> / {stats.achievementsTotal}</small></b></div>
    <div className="profile-tile"><span>Час у грі</span><b>{formatDuration(stats.totalPlayTimeSeconds)}</b></div>
  </div>
);

export const OverallStats = ({ stats }: { stats: OverallStatsData }) => (
  <Card className="profile-card" title="Загальна статистика">
    <dl className="profile-overall">
      <div><dt>Total Games</dt><dd>{formatNumber(stats.totalGames)}</dd></div>
      <div><dt>Перемоги</dt><dd>{formatNumber(stats.totalWins)}</dd></div>
      <div><dt>Поразки</dt><dd>{formatNumber(stats.totalLosses)}</dd></div>
      <div>
        <dt>Win Rate</dt>
        <dd title="Лише ігри з перемогою/поразкою: Сапер, 2048, Memory">{stats.winRate === null ? "—" : `${stats.winRate}%`}</dd>
      </div>
      <div><dt>Час у грі</dt><dd>{formatDuration(stats.totalPlayTimeSeconds)}</dd></div>
      <div><dt>Total XP</dt><dd>{formatNumber(stats.totalXp)}</dd></div>
      <div><dt>Поточний рівень</dt><dd>{stats.level}</dd></div>
      <div><dt>Досягнення</dt><dd>{stats.achievementsUnlocked}</dd></div>
      <div><dt>Ігор зіграно</dt><dd>{stats.gamesPlayed} / 5</dd></div>
      <div><dt>Активних днів</dt><dd>{formatNumber(stats.activeDays)}</dd></div>
      <div><dt>Побито рекордів</dt><dd>{formatNumber(stats.recordsSet)}</dd></div>
    </dl>
    <p className="profile-muted profile-note">Win Rate враховує лише ігри з результатом «перемога/поразка» (Сапер, 2048, Memory); CubeLines і Snake — без нього.</p>
  </Card>
);
