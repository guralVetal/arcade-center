import { Button, Tooltip } from "antd";
import { CaretRightOutlined, CustomerServiceOutlined, PauseOutlined, SoundOutlined } from "@ant-design/icons";
import { SIMON_MODES, simonDifficulty, type SimonGame, type SimonMode } from "@pkg/shared";
import type { GameStatus } from "../common/useGameSession.js";
import type { SoundSettings } from "./audio.js";

const fmt = (n: number) => n.toLocaleString("uk-UA");
export const formatReaction = (ms: number): string => (ms > 0 ? `${ms} мс` : "—");
/** "0:47.3" — the Time Attack / response countdown. */
export const formatCountdown = (ms: number): string => {
  const tenths = Math.ceil(Math.max(0, ms) / 100);
  return `${Math.floor(tenths / 600)}:${String(Math.floor((tenths % 600) / 10)).padStart(2, "0")}.${tenths % 10}`;
};

export type SimonStatusCode = "ready" | "watch" | "repeat" | "correct" | "roundComplete" | "wrong" | "over" | "paused";

export const SIMON_STATUS: Record<SimonStatusCode, { title: string; hint: string }> = {
  ready: { title: "Ready", hint: "Приготуйтеся…" },
  watch: { title: "Watch", hint: "Дивіться та слухайте послідовність" },
  repeat: { title: "Repeat", hint: "Повторіть послідовність" },
  correct: { title: "Correct", hint: "Правильно — далі!" },
  roundComplete: { title: "Round Complete", hint: "Раунд завершено" },
  wrong: { title: "Wrong", hint: "Помилка — дивіться ще раз" },
  over: { title: "Game Over", hint: "Гру завершено" },
  paused: { title: "Paused", hint: "Пауза" },
};

/** The state the player should read off the screen right now. */
export const simonStatus = (game: SimonGame | null, status: GameStatus): SimonStatusCode => {
  if (!game || status === "idle" || status === "starting") return "ready";
  if (status === "paused") return "paused";
  if (game.over) return "over";
  switch (game.phase) {
    case "watch": return "watch";
    case "repeat": return game.inputIndex > 0 && game.pressedButton !== null ? "correct" : "repeat";
    case "roundComplete": return "roundComplete";
    case "wrong": return "wrong";
    default: return "ready";
  }
};

interface SimonHudProps {
  game: SimonGame | null;
  best: number | null;
  difficulty: number;
  mode: SimonMode;
  status: GameStatus;
  sound: SoundSettings;
  onTogglePause: () => void;
  onSound: (s: SoundSettings) => void;
}

/** Compact HUD above the pad: score, record, round, combo, reaction, mistakes, timers, pause, sound. */
export const SimonHud = ({ game, best, difficulty, mode, status, sound, onTogglePause, onSound }: SimonHudProps) => {
  const stats = game?.stats();
  const score = stats?.score ?? 0;
  const cfg = SIMON_MODES[mode];
  const playing = status === "running" || status === "paused";
  const lives = game ? game.livesLeft : cfg.lives;
  const timeLeft = game ? game.timeLeftMs : cfg.totalTimeMs;
  const multiplier = stats?.comboMultiplier ?? 1;
  return (
    <div className="dh-hud ss-hud" aria-label="Інформаційна панель">
      <div className="dh-hud__row">
        <div className="dh-hud__item dh-hud__score"><span>Score</span><b>{fmt(score)}</b></div>
        <div className="dh-hud__item dh-hud__best"><span>Best</span><b>{best === null ? "…" : fmt(Math.max(best, score))}</b></div>
        <div className="dh-hud__item"><span>Round</span><b>{game?.round ?? 1}</b></div>
        <div className="dh-hud__item"><span>Length</span><b>{game?.length ?? 1}</b></div>
        <div className="dh-hud__item dh-hud__mode"><span>Level</span><b>{simonDifficulty(difficulty).name}</b></div>
        <div className="dh-hud__item dh-hud__mode"><span>Mode</span><b>{cfg.title}</b></div>
        <div className="dh-hud__actions">
          <Tooltip title={sound.sfxOn ? "Вимкнути ефекти" : "Увімкнути ефекти"}>
            <Button
              size="small" type="text" aria-label="Звукові ефекти" aria-pressed={sound.sfxOn}
              className={sound.sfxOn ? "" : "dh-off"} icon={<SoundOutlined />}
              onClick={() => onSound({ ...sound, sfxOn: !sound.sfxOn })}
            />
          </Tooltip>
          <Tooltip title={sound.musicOn ? "Вимкнути музику" : "Увімкнути музику"}>
            <Button
              size="small" type="text" aria-label="Музика" aria-pressed={sound.musicOn}
              className={sound.musicOn ? "" : "dh-off"} icon={<CustomerServiceOutlined />}
              onClick={() => onSound({ ...sound, musicOn: !sound.musicOn })}
            />
          </Tooltip>
          <Button
            size="small" type="text" aria-label={status === "paused" ? "Продовжити" : "Пауза"} disabled={!playing}
            icon={status === "paused" ? <CaretRightOutlined /> : <PauseOutlined />} onClick={onTogglePause}
          />
        </div>
      </div>
      <div className="dh-hud__row ss-hud__chips">
        <span className={`ss-chip ss-chip--combo${multiplier > 1 ? " ss-chip--on" : ""}`} aria-label={`Множник комбо ×${multiplier}`}>
          🔥 Combo ×{multiplier} <small>({stats?.combo ?? 0})</small>
        </span>
        <span className="ss-chip" aria-label="Середній час реакції">⚡ {formatReaction(stats?.avgReactionMs ?? 0)}</span>
        <span className="ss-chip" aria-label={`Помилок: ${stats?.mistakes ?? 0}`}>✖ {stats?.mistakes ?? 0}</span>
        {lives !== null && cfg.lives !== null && cfg.lives > 1 && (
          <span className="ss-chip ss-chip--lives" aria-label={`Життя: ${lives}`}>
            {"❤".repeat(Math.max(0, lives))}{"♡".repeat(Math.max(0, cfg.lives - lives))}
          </span>
        )}
        {timeLeft !== null && (
          <span className={`ss-chip ss-chip--time${timeLeft <= 10_000 ? " ss-chip--low" : ""}`} aria-label="Залишок часу" role="timer">
            ⏱ {formatCountdown(timeLeft)}
          </span>
        )}
      </div>
    </div>
  );
};

/** Status line between the HUD and the pad: what to do now, input progress, response countdown. */
export const SimonStatusBar = ({ game, status }: { game: SimonGame | null; status: GameStatus }) => {
  const code = simonStatus(game, status);
  const s = SIMON_STATUS[code];
  const inRound = !!game && status !== "idle" && !game.over;
  const share = inRound && status === "running" ? game.responseLeftShare : null;
  const left = inRound ? game.responseLeftMs : null;
  const total = game?.length ?? 1;
  const done = game?.phase === "roundComplete" ? total : game?.inputIndex ?? 0;
  return (
    <div className={`ss-status ss-status--${code}`}>
      <div className="ss-status__main" role="status" aria-live="polite">
        <b className="ss-status__title">{s.title}</b>
        <span className="ss-status__hint">{game?.modeConfig.reverse && code === "repeat" ? "Повторіть у зворотному порядку" : s.hint}</span>
      </div>
      <div className="ss-status__progress" aria-label={`Прогрес введення: ${done} з ${total}`}>
        <b>{done} / {total}</b>
        <div className="ss-dots" aria-hidden>
          {Array.from({ length: Math.min(total, 24) }, (_, i) => (
            <span key={i} className={i < Math.min(done, 24) ? "ss-dot ss-dot--done" : "ss-dot"} />
          ))}
        </div>
      </div>
      <div className={`ss-response${share !== null ? " ss-response--on" : ""}${share !== null && share < 0.25 ? " ss-response--low" : ""}`}
        aria-label={left !== null ? `Час на відповідь: ${formatCountdown(left)}` : "Без обмеження часу на відповідь"}>
        <span style={{ transform: `scaleX(${share ?? 0})` }} />
      </div>
    </div>
  );
};
