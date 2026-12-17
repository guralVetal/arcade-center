import { useEffect, useState } from "react";
import { Alert, Avatar, Card, Empty, Segmented, Table, Tag } from "antd";
import { CrownFilled, UserOutlined } from "@ant-design/icons";
import type { Leaderboard, LeaderboardEntry, LeaderboardMe, LeaderboardPeriod } from "@pkg/shared";
import TopPanel from "../../components/TopPanel.js";
import { GamesNav } from "../../components/games/GamesNav.js";
import { GamePicker, useSelectedGame } from "../../components/games/GamePicker.js";
import { resolveAvatarUrl } from "../../lib/avatar.js";
import { api } from "../../api/endpoints.js";
import { rankedGames } from "../../games/registry.js";
import { formatDuration } from "../../lib/format-duration.js";

const PERIODS: { value: LeaderboardPeriod; label: string }[] = [
  { value: "all", label: "Загальний" },
  { value: "30d", label: "30 днів" },
  { value: "month", label: "Цей місяць" },
];

const MEDALS = ["#facc15", "#cbd5e1", "#d97706"];

const RankCell = ({ rank }: { rank: number }) =>
  rank <= 3 ? (
    <span className="lb-rank lb-rank--medal" style={{ color: MEDALS[rank - 1] }}><CrownFilled /> {rank}</span>
  ) : (
    <span className="lb-rank">{rank}</span>
  );

const PlayerCell = ({ entry }: { entry: LeaderboardEntry }) => (
  <span className="lb-player">
    <Avatar size={32} src={resolveAvatarUrl(entry.avatar)} icon={<UserOutlined />} alt="" />
    <span className="lb-player__name">{entry.displayName}</span>
    {entry.isMe && <Tag color="purple">Ви</Tag>}
  </span>
);

export const GamesLeaderboardPage = () => {
  const [game, setGame] = useSelectedGame();
  const [period, setPeriod] = useState<LeaderboardPeriod>("all");
  const [limit, setLimit] = useState<10 | 100>(10);
  const [board, setBoard] = useState<Leaderboard | null>(null);
  const [me, setMe] = useState<LeaderboardMe | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const entry = rankedGames.find((g) => g.serverCode === game);
  // Games whose results only compare within one difficulty (e.g. 2048 board sizes) have no "all".
  const defaultLevel = entry?.leaderboardPerDifficulty?.defaultDifficulty ?? 0;
  const [level, setLevel] = useState(defaultLevel);
  const effectiveLevel = entry?.leaderboardPerDifficulty && level === 0 ? defaultLevel : level;
  const difficulty = entry?.difficulties && effectiveLevel > 0 ? effectiveLevel : undefined;
  useEffect(() => { setLevel(defaultLevel); }, [game, defaultLevel]);
  // Games with several modes rank each mode separately — a mode is always selected.
  const [modeChoice, setModeChoice] = useState<string | undefined>(entry?.modes?.[0]?.value);
  const mode = entry?.modes ? (entry.modes.some((m) => m.value === modeChoice) ? modeChoice : entry.modes[0]!.value) : undefined;
  useEffect(() => { setModeChoice(entry?.modes?.[0]?.value); }, [game, entry]);
  // Optional alternative rankings (e.g. Pinball: best combo, missions); "" = by score.
  const [rankChoice, setRankChoice] = useState("");
  const rankBy = entry?.leaderboardRankings?.some((r) => r.value === rankChoice) && rankChoice ? rankChoice : undefined;
  useEffect(() => { setRankChoice(""); }, [game]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    Promise.all([
      api.games.leaderboard(game, { period, limit, difficulty, mode, ...(rankBy ? { rankBy } : {}) }),
      rankBy ? api.games.myRank(game, period, difficulty, mode, rankBy) : api.games.myRank(game, period, difficulty, mode),
    ])
      .then(([b, m]) => { if (!cancelled) { setBoard(b); setMe(m); } })
      .catch(() => { if (!cancelled) setError("Не вдалося завантажити рейтинг."); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [game, period, limit, difficulty, mode, rankBy]);

  const meInList = board?.entries.some((e) => e.isMe) ?? false;

  return (
    <div className="games-page">
      <TopPanel />
      <header className="games-header">
        <div>
          <h1>Таблиця лідерів</h1>
          <p className="games-subtitle">Найкращий результат кожного гравця.</p>
        </div>
        <div className="games-header__tools">
          <GamePicker value={game} onChange={setGame} />
          <GamesNav />
        </div>
      </header>

      <div className="lb-filters">
        <Segmented value={period} options={PERIODS} onChange={(v) => setPeriod(v as LeaderboardPeriod)} />
        <Segmented
          value={limit}
          options={[{ value: 10, label: "Топ-10" }, { value: 100, label: "Топ-100" }]}
          onChange={(v) => setLimit(v as 10 | 100)}
        />
        {entry?.modes && (
          <Segmented value={mode} options={entry.modes} onChange={(v) => setModeChoice(String(v))} />
        )}
        {entry?.difficulties && (
          <Segmented
            value={effectiveLevel}
            options={entry.leaderboardPerDifficulty ? entry.difficulties : [{ value: 0, label: "Усі рівні" }, ...entry.difficulties]}
            onChange={(v) => setLevel(Number(v))}
          />
        )}
        {entry?.leaderboardRankings && (
          <Segmented aria-label="Рейтинг за" value={rankBy ?? ""} options={entry.leaderboardRankings} onChange={(v) => setRankChoice(String(v))} />
        )}
      </div>
      {entry?.leaderboardPerDifficulty && (
        <p className="game-muted lb-note">
          {entry.leaderboardPerDifficulty.note ?? "Рейтинг ведеться окремо для кожного рівня — результати на полях різного розміру не порівнюються."}
        </p>
      )}
      {entry?.leaderboardNote && <p className="game-muted lb-note">{entry.leaderboardNote}</p>}
      {game === "minesweeper" && (
        <p className="game-muted lb-note">
          Враховуються лише переможні партії. Час порівнюється тільки в межах одного рівня — оберіть рівень, щоб побачити найкращий час.
        </p>
      )}

      {error && <Alert type="error" showIcon message={error} className="games-alert" />}

      {me && (
        <Card className="games-card lb-me">
          {me.entry ? (
            <div className="lb-me__row">
              <span>Ваша позиція</span>
              <b className="lb-me__rank">#{me.entry.rank}</b>
              <span className="game-muted">з {me.totalPlayers}</span>
              <span className="lb-me__score">Рекорд: <b>{me.entry.bestScore.toLocaleString("uk-UA")}</b></span>
              {!meInList && !loading && <Tag>поза топ-{limit}</Tag>}
            </div>
          ) : (
            <span className="game-muted">У цьому періоді у вас ще немає результатів.</span>
          )}
        </Card>
      )}

      <Card className="games-card">
        <Table<LeaderboardEntry>
          rowKey="userId"
          loading={loading}
          dataSource={board?.entries ?? []}
          pagination={false}
          size="middle"
          rowClassName={(r) => (r.isMe ? "lb-row--me" : "")}
          locale={{ emptyText: <Empty description="Ще немає результатів" /> }}
          columns={[
            { title: "Місце", dataIndex: "rank", width: 70, render: (v: number) => <RankCell rank={v} /> },
            { title: "Гравець", key: "player", render: (_: unknown, r) => <PlayerCell entry={r} /> },
            { title: "Рекорд", dataIndex: "bestScore", align: "right", render: (v: number) => <b>{v.toLocaleString("uk-UA")}</b> },
            // Game-specific columns (e.g. max snake length) come from the catalog entry.
            ...(entry?.leaderboardColumns ?? [])
              .filter((c) => !c.requiresDifficulty || difficulty !== undefined)
              .map((c) => ({
                title: c.title,
                key: `extra-${c.key}`,
                align: "right" as const,
                // The column the board is ranked by stays visible on phones too.
                responsive: c.requiresDifficulty || c.key === rankBy ? undefined : ["sm" as const],
                render: (_: unknown, r: LeaderboardEntry) => {
                  const v = r.extra[c.key] ?? 0;
                  const text = c.format === "duration" ? (v ? formatDuration(v) : "—") : v;
                  return c.key === rankBy ? <b>{text}</b> : text;
                },
              })),
            // Secondary columns are hidden on phones to avoid horizontal scrolling.
            { title: "Партій", dataIndex: "gamesPlayed", align: "right", responsive: ["sm"] },
            { title: "Макс. рівень", dataIndex: "maxLevel", align: "right", responsive: ["sm"] },
          ]}
        />
      </Card>
    </div>
  );
};
