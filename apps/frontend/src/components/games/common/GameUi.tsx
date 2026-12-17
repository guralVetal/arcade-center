import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Alert, Button, Card, Segmented, Switch, Tag } from "antd";
import { ArrowLeftOutlined, CaretRightOutlined, PauseOutlined, ReloadOutlined } from "@ant-design/icons";
import { Link, useNavigate } from "react-router-dom";
import type { GameCode, ResultProgression, SavedGameResult } from "@pkg/shared";
import { LevelUpBurst } from "../../profile/LevelUpCelebration.js";
import TopPanel from "../../TopPanel.js";
import { api } from "../../../api/endpoints.js";
import type { GameStatus, SaveState } from "./useGameSession.js";

const STATUS_LABELS: Record<GameStatus, { text: string; color: string }> = {
  idle: { text: "Готово до старту", color: "default" },
  starting: { text: "Запуск…", color: "processing" },
  running: { text: "Гра триває", color: "green" },
  paused: { text: "Пауза", color: "gold" },
  over: { text: "Гру завершено", color: "red" },
};

export const isPlaying = (s: GameStatus) => s === "running" || s === "paused";

/** Page header shared by game pages: back link, title, status tag. */
export const GamePageHeader = ({ title, status }: { title: string; status: GameStatus }) => {
  const navigate = useNavigate();
  const label = STATUS_LABELS[status];
  return (
    <>
      <TopPanel />
      <header className="games-header games-header--compact">
        <Button type="text" icon={<ArrowLeftOutlined />} onClick={() => navigate("/games")}>Ігри</Button>
        <h1>{title}</h1>
        <Tag color={label.color} className="game-status">{label.text}</Tag>
      </header>
    </>
  );
};

/** XP earned, level-up and medals (game + Arcade) from the server's progression step. */
export const ProgressionInfo = ({ p }: { p: ResultProgression }) => (
  <div className="game-progression" aria-label="Прогрес гравця">
    {p.leveledUp && <LevelUpBurst level={p.progress.level} />}
    <span className="game-progression__xp">+{p.xpEarned} XP</span>
    {p.breakdown.length > 0 && (
      <span className="game-progression__lines">{p.breakdown.map((l) => `${l.label} +${l.amount}`).join(" · ")}</span>
    )}
    {p.newRecord && <span>🏆 Новий особистий рекорд!</span>}
    <span className="game-progression__lines">
      Рівень {p.progress.level} · {p.progress.totalXp} / {p.progress.nextLevelXp} XP
    </span>
    {p.newAchievements.length > 0 && (
      <div className="game-new-achievements" aria-label="Нові досягнення">
        {p.newAchievements.map((a) => (
          <span key={a.key} className={`game-achievement-chip medal-chip--${a.rarity}`} title={`${a.description} · +${a.xpReward} XP`}>
            <span aria-hidden>{a.icon}</span> {a.title}
          </span>
        ))}
      </div>
    )}
    <Link to="/profile">Відкрити профіль</Link>
  </div>
);

/** Result save state + achievements unlocked by the game, shown on the Game Over screen. */
export const SaveInfo = ({ save, onRetry }: { save: SaveState; onRetry: () => void }) => {
  switch (save.state) {
    case "saving": return <p className="game-save">Збереження результату…</p>;
    case "saved":
      return (
        <>
          <p className="game-save game-save--ok">Результат збережено</p>
          {save.saved.progression ? <ProgressionInfo p={save.saved.progression} /> : save.saved.newAchievements.length > 0 && (
            <div className="game-new-achievements" aria-label="Нові досягнення">
              {save.saved.newAchievements.map((a) => (
                <span key={a.code} className="game-achievement-chip" title={a.description}>
                  <span aria-hidden>{a.icon}</span> {a.title}
                </span>
              ))}
            </div>
          )}
        </>
      );
    case "retryable":
      return (
        <p className="game-save game-save--err">
          {save.message} <Button size="small" onClick={onRetry}>Повторити</Button>
        </p>
      );
    case "rejected": return <p className="game-save game-save--err">Результат не збережено: {save.message}</p>;
    default: return null;
  }
};

/** Start-level picker + auto level-up switch, locked while a game is in progress. */
export const LevelSettingsCard = ({
  levels, startLevel, onStartLevel, autoLevel, onAutoLevel, locked, intervalLabel, autoHint, children,
}: {
  levels: number[];
  startLevel: number;
  onStartLevel: (l: number) => void;
  autoLevel: boolean;
  onAutoLevel: (v: boolean) => void;
  locked: boolean;
  intervalLabel: (level: number) => string;
  autoHint: string;
  children?: ReactNode;
}) => (
  <Card size="small" title="Налаштування" className="game-panel">
    <div className="game-setting">
      <span>Початковий рівень</span>
      <Segmented
        block
        value={startLevel}
        disabled={locked}
        options={levels.map((l) => ({ value: l, label: String(l) }))}
        onChange={(v) => onStartLevel(Number(v))}
      />
      <small>{intervalLabel(startLevel)}</small>
    </div>
    <div className="game-setting game-setting--row">
      <span>Авто-підвищення рівня</span>
      <Switch checked={autoLevel} disabled={locked} onChange={onAutoLevel} />
    </div>
    <small className="game-muted">{autoLevel ? autoHint : "Рівень залишається незмінним"}</small>
    {children}
  </Card>
);

/** Start / Pause|Resume / Restart. */
export const GameControlButtons = ({
  status, onStart, onTogglePause,
}: { status: GameStatus; onStart: () => void; onTogglePause: () => void }) => (
  <>
    <div className="game-buttons">
      <Button type="primary" icon={<CaretRightOutlined />} disabled={isPlaying(status)} loading={status === "starting"} onClick={onStart}>
        Start
      </Button>
      <Button
        icon={status === "paused" ? <CaretRightOutlined /> : <PauseOutlined />}
        disabled={!isPlaying(status)}
        onClick={onTogglePause}
      >
        {status === "paused" ? "Resume" : "Pause"}
      </Button>
      <Button icon={<ReloadOutlined />} disabled={status === "idle" || status === "starting"} onClick={onStart}>
        Restart
      </Button>
    </div>
    {isPlaying(status) && (
      <Alert type="info" showIcon className="game-note" message="Перезапуск скасовує поточну гру — незавершені ігри не зберігаються." />
    )}
  </>
);

/** Personal best from the server; `snapshot()` remembers the best before a new game starts. */
export function useBestScore(gameCode: GameCode) {
  const [best, setBest] = useState<number | null>(null);
  const [bestBeforeGame, setBestBeforeGame] = useState(0);
  useEffect(() => {
    let cancelled = false;
    api.games.myStatistics(gameCode)
      .then((s) => { if (!cancelled) setBest(s.bestScore); })
      .catch(() => { if (!cancelled) setBest(0); });
    return () => { cancelled = true; };
  }, [gameCode]);
  const onSaved = useCallback((saved: SavedGameResult) => setBest((b) => Math.max(b ?? 0, saved.result.score)), []);
  const snapshot = useCallback(() => setBestBeforeGame(best ?? 0), [best]);
  return { best, bestBeforeGame, onSaved, snapshot };
}

/**
 * Shared keyboard handling: Enter starts (when idle / over), P or Esc toggles pause, and
 * `onGameKey` receives the remaining keys while a game is in progress (return true to consume
 * the key, which also prevents page scrolling). One listener, removed on unmount.
 */
export function useGameKeyboard({
  status, onStart, onTogglePause, onGameKey,
}: {
  status: GameStatus;
  onStart: () => void;
  onTogglePause: () => void;
  onGameKey: (e: KeyboardEvent) => boolean;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (e.code === "Enter" || e.code === "NumpadEnter") {
        if (status === "idle" || status === "over") { e.preventDefault(); onStart(); }
        return;
      }
      if (e.code === "KeyP" || e.code === "Escape") {
        if (isPlaying(status)) { e.preventDefault(); onTogglePause(); }
        return;
      }
      if (isPlaying(status) && onGameKey(e)) e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [status, onStart, onTogglePause, onGameKey]);
}
