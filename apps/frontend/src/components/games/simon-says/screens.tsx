import type { ReactNode } from "react";
import { Button, Segmented, Select } from "antd";
import {
  AppstoreOutlined,
  ArrowLeftOutlined,
  CaretRightOutlined,
  FlagOutlined,
  HomeOutlined,
  ReloadOutlined,
  TrophyOutlined,
} from "@ant-design/icons";
import {
  SIMON_BUTTONS,
  SIMON_DIFFICULTIES,
  SIMON_MODES,
  SIMON_MODE_CODES,
  SIMON_PLAYABLE_MODES,
  SIMON_VICTORY_ROUNDS,
  simonDifficulty,
  simonResponseLimitMs,
  type SimonEndReason,
  type SimonMode,
  type SimonRoundSummary,
  type SimonStats,
} from "@pkg/shared";
import { SaveInfo } from "../common/GameUi.js";
import type { SaveState } from "../common/useGameSession.js";
import { formatDuration } from "../../../lib/format-duration.js";
import { formatReaction } from "./SimonHud.js";

const fmt = (n: number) => n.toLocaleString("uk-UA");
const SOON_MODES = SIMON_MODE_CODES.filter((m) => !SIMON_MODES[m].available);

interface SimonSetupProps {
  difficulty: number;
  mode: SimonMode;
  locked: boolean;
  /** Narrow side panel: dropdowns instead of the wide segmented pickers. */
  compact?: boolean;
  onDifficulty: (d: number) => void;
  onMode: (m: SimonMode) => void;
}

/** Difficulty and mode pickers (locked while a game is on). */
export const SimonSetup = ({ difficulty, mode, locked, compact, onDifficulty, onMode }: SimonSetupProps) => (
  <>
    <div className="game-setting">
      <span>Складність</span>
      {compact ? (
        <Select
          value={difficulty} disabled={locked} aria-label="Складність"
          options={SIMON_DIFFICULTIES.map((d) => ({ value: d.level, label: `${d.level} · ${d.name}` }))}
          onChange={(v) => onDifficulty(Number(v))}
        />
      ) : (
        <Segmented
          block value={difficulty} disabled={locked} aria-label="Складність"
          options={SIMON_DIFFICULTIES.map((d) => ({ value: d.level, label: <span title={d.description}>{d.name}</span> }))}
          onChange={(v) => onDifficulty(Number(v))}
        />
      )}
      <small className="game-muted">{simonDifficulty(difficulty).description}</small>
    </div>
    <div className="game-setting">
      <span>Режим</span>
      {compact ? (
        <Select
          value={mode} disabled={locked} aria-label="Режим"
          options={SIMON_PLAYABLE_MODES.map((m) => ({ value: m, label: SIMON_MODES[m].title }))}
          onChange={(v) => onMode(v)}
        />
      ) : (
        <Segmented
          block value={mode} disabled={locked} aria-label="Режим"
          options={SIMON_PLAYABLE_MODES.map((m) => ({ value: m, label: SIMON_MODES[m].title }))}
          onChange={(v) => onMode(v as SimonMode)}
        />
      )}
      <small className="game-muted">{SIMON_MODES[mode].description}</small>
    </div>
  </>
);

/** Title animation: the four classic pads light up one after another. */
const TitlePads = () => (
  <div className="ss-title-pads" aria-hidden>
    {SIMON_BUTTONS.slice(0, 4).map((b, i) => (
      <span key={b.code} style={{ ["--c" as string]: b.color, animationDelay: `${i * 0.45}s` }} />
    ))}
  </div>
);

export const MainMenu = ({
  setup, sound, best, onPlay,
}: { setup: ReactNode; sound: ReactNode; best: number | null; onPlay: () => void }) => (
  <div className="game-screen game-screen--wide dh-screen ss-screen">
    <h2 className="ss-title">Simon Says</h2>
    <TitlePads />
    <p className="game-muted dh-record">Особистий рекорд: <b>{best === null ? "…" : fmt(best)}</b></p>
    {setup}
    <Button type="primary" size="large" icon={<CaretRightOutlined />} onClick={onPlay}>Play</Button>
    <details className="dh-details">
      <summary>Налаштування звуку</summary>
      {sound}
    </details>
    <ul className="dh-rules">
      <li>Гра показує послідовність кольорів і звуків — повторіть її в тому самому порядку.</li>
      <li>Кожен раунд додає один новий елемент; попередні не змінюються.</li>
      <li>Раунди поспіль дають комбо: ×1.2 → ×1.5 → ×2 → ×3 → ×5. Помилка скидає серію.</li>
      <li>Швидка й правильна відповідь приносить бонус; {SIMON_VICTORY_ROUNDS} раундів — перемога.</li>
    </ul>
    <p className="game-screen__hint">Enter — грати · згодом: {SOON_MODES.map((m) => SIMON_MODES[m].title).join(", ")}</p>
  </div>
);

/** Shown before the session starts: what was chosen and how to play it. */
export const ReadyScreen = ({
  difficulty, mode, starting, onStart, onBack,
}: { difficulty: number; mode: SimonMode; starting: boolean; onStart: () => void; onBack: () => void }) => {
  const d = simonDifficulty(difficulty);
  const cfg = SIMON_MODES[mode];
  const limit = simonResponseLimitMs(difficulty, 1);
  return (
    <div className="game-screen game-screen--wide dh-screen ss-screen">
      <h2>Ready?</h2>
      <dl className="snake-summary">
        <div><dt>Режим</dt><dd>{cfg.title}</dd></div>
        <div><dt>Складність</dt><dd>{d.name}</dd></div>
        <div><dt>Кнопок</dt><dd>{d.buttons}</dd></div>
        <div><dt>Час на відповідь</dt><dd>{limit === null ? "без ліміту" : "обмежений"}</dd></div>
      </dl>
      <p className="game-muted">{cfg.description}</p>
      <p className="game-muted">
        Спершу <b>дивіться</b> (кнопки заблоковано), потім <b>повторюйте</b>{cfg.reverse ? " у зворотному порядку" : ""}.
      </p>
      <div className="dh-buttons">
        <Button type="primary" size="large" icon={<CaretRightOutlined />} loading={starting} onClick={onStart} autoFocus>Start</Button>
        <Button icon={<ArrowLeftOutlined />} disabled={starting} onClick={onBack}>Назад</Button>
      </div>
      <p className="game-screen__hint">Enter / Space — почати · клавіші 1–{d.buttons} або {d.buttons === 6 ? "Q W E / A S D" : "Q W / A S"}</p>
    </div>
  );
};

export const PauseMenu = ({
  sound, onResume, onRestart, onMenu, onEnd,
}: { sound: ReactNode; onResume: () => void; onRestart: () => void; onMenu: () => void; onEnd: () => void }) => (
  <div className="game-screen game-screen--wide dh-screen ss-screen">
    <h2>Пауза</h2>
    <p className="game-muted">Таймери зупинено. Після продовження показ раунду почнеться спочатку.</p>
    <div className="dh-buttons">
      <Button type="primary" size="large" icon={<CaretRightOutlined />} onClick={onResume}>Continue</Button>
      <Button icon={<ReloadOutlined />} onClick={onRestart}>Restart</Button>
      <Button icon={<HomeOutlined />} onClick={onMenu}>Main Menu</Button>
      <Button icon={<FlagOutlined />} onClick={onEnd}>Завершити й зберегти</Button>
    </div>
    <details className="dh-details" open>
      <summary>Sound Settings</summary>
      {sound}
    </details>
    <p className="game-screen__hint">P або Esc — продовжити · Restart і Main Menu скасовують гру без збереження</p>
  </div>
);

/** Non-blocking banner over the pad after a correct round: points, combo, bonuses. */
export const RoundCompleteBanner = ({ summary }: { summary: SimonRoundSummary }) => (
  <div key={summary.id} className="ss-banner ss-banner--ok" role="status">
    <b>Round {summary.round} Complete!</b>
    <span className="ss-banner__points">+{fmt(summary.points)}</span>
    <small>
      {summary.comboMultiplier > 1 && <>🔥 Combo ×{summary.comboMultiplier} </>}
      {summary.speedBonus > 0 && <>⚡ +{summary.speedBonus} </>}
      {summary.milestoneBonus > 0 && <>🏅 +{fmt(summary.milestoneBonus)}</>}
    </small>
  </div>
);

export const WrongBanner = ({ timeout, livesLeft }: { timeout: boolean; livesLeft: number | null }) => (
  <div className="ss-banner ss-banner--wrong" role="status">
    <b>{timeout ? "Час вийшов!" : "Wrong!"}</b>
    <small>Дивіться раунд ще раз{livesLeft !== null ? ` · залишилось життів: ${livesLeft}` : ""}</small>
  </div>
);

const END_TITLES: Record<SimonEndReason, string> = {
  mistake: "Game Over",
  timeout: "Час на відповідь вийшов",
  timeUp: "Time's Up!",
  quit: "Гру завершено",
};

interface ResultProps {
  stats: SimonStats;
  /** The record before this game. */
  best: number;
  isNewRecord: boolean;
  save: SaveState;
  onRetrySave: () => void;
  onPlayAgain: () => void;
  onMenu: () => void;
  onGames: () => void;
}

export const GameOverScreen = ({ stats, best, isNewRecord, save, onRetrySave, onPlayAgain, onMenu, onGames }: ResultProps) => (
  <div className="game-screen game-screen--wide dh-screen ss-screen">
    {isNewRecord
      ? <div className="game-record"><TrophyOutlined /> Новий рекорд!</div>
      : <h2>{END_TITLES[stats.endReason ?? "mistake"]}</h2>}
    {stats.victory && <p className="dh-victory">🏆 Перемога: пройдено {stats.roundsCompleted} раундів</p>}
    <div className="game-screen__score">{fmt(stats.score)}</div>
    <p className="game-muted">Найкращий результат: {fmt(Math.max(best, stats.score))}</p>
    <dl className="snake-summary">
      <div><dt>Досягнутий раунд</dt><dd>{stats.level}</dd></div>
      <div><dt>Пройдено раундів</dt><dd>{stats.roundsCompleted}</dd></div>
      <div><dt>Макс. послідовність</dt><dd>{stats.maxSequence}</dd></div>
      <div><dt>Макс. комбо</dt><dd>{stats.maxCombo}</dd></div>
      <div><dt>Середня реакція</dt><dd>{formatReaction(stats.avgReactionMs)}</dd></div>
      <div><dt>Найшвидша відповідь</dt><dd>{formatReaction(stats.fastestReactionMs)}</dd></div>
      <div><dt>Помилок</dt><dd>{stats.mistakes}</dd></div>
      <div><dt>Тривалість</dt><dd>{formatDuration(stats.durationMs / 1000)}</dd></div>
    </dl>
    <SaveInfo save={save} onRetry={onRetrySave} />
    <div className="dh-buttons">
      <Button type="primary" icon={<ReloadOutlined />} onClick={onPlayAgain}>Play Again</Button>
      <Button icon={<HomeOutlined />} onClick={onMenu}>Main Menu</Button>
      <Button icon={<AppstoreOutlined />} onClick={onGames}>Ігри</Button>
    </div>
    <p className="game-screen__hint">R або Enter — нова гра</p>
  </div>
);
