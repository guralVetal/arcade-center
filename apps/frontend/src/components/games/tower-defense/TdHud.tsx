import { Button, Segmented, Switch, Tooltip } from "antd";
import {
  CaretRightOutlined,
  PauseOutlined,
  ReloadOutlined,
  SoundOutlined,
  MutedOutlined,
  ThunderboltOutlined,
} from "@ant-design/icons";
import { TD_SPEEDS, type TowerDefenseGame } from "@pkg/shared";
import type { GameStatus } from "../common/useGameSession.js";
import { isPlaying } from "../common/GameUi.js";

const fmt = (n: number) => Math.floor(n).toLocaleString("uk-UA");

/** Top bar: wave, gold, base health, kills, score, speed. Re-renders only when the HUD changes. */
export const TdHud = ({ game, startGold, startLives, waveLimit }: {
  game: TowerDefenseGame | null; startGold: number; startLives: number; waveLimit: number | null;
}) => {
  const lives = game?.lives ?? startLives;
  const max = game?.startLives ?? startLives;
  const low = lives <= Math.max(3, max * 0.25);
  return (
    <div className="td-hud" role="status" aria-label="Стан гри">
      <div className="td-hud__item">
        <span>Хвиля</span>
        <b>{game?.wave ?? 0}{waveLimit !== null && <small>/{waveLimit}</small>}</b>
      </div>
      <div className="td-hud__item td-hud__gold">
        <span>Gold</span>
        <b>🪙 {fmt(game?.gold ?? startGold)}</b>
      </div>
      <div className={`td-hud__item td-hud__lives${low ? " td-hud__lives--low" : ""}`}>
        <span>База</span>
        <b>❤️ {lives}<small>/{max}</small></b>
        <i className="td-hud__bar" style={{ ["--k" as string]: `${(100 * lives) / Math.max(1, max)}%` }} />
      </div>
      <div className="td-hud__item">
        <span>Знищено</span>
        <b>💀 {fmt(game?.enemiesKilled ?? 0)}</b>
      </div>
      <div className="td-hud__item td-hud__score">
        <span>Score</span>
        <b>{fmt(game?.score ?? 0)}</b>
      </div>
      <div className="td-hud__item">
        <span>Швидкість</span>
        <b>×{game?.speed ?? 1}</b>
      </div>
    </div>
  );
};

/** Bottom bar: Start Wave, Pause, speed, auto-start, Restart, Sound. */
export const TdControls = ({
  game, status, soundOn, onWave, onPause, onSpeed, onAuto, onRestart, onSound,
}: {
  game: TowerDefenseGame | null;
  status: GameStatus;
  soundOn: boolean;
  onWave: () => void;
  onPause: () => void;
  onSpeed: (s: number) => void;
  onAuto: (on: boolean) => void;
  onRestart: () => void;
  onSound: () => void;
}) => {
  const playing = isPlaying(status);
  const running = status === "running";
  const canWave = running && !!game?.canStartWave;
  const early = canWave && game!.phase === "wave";
  const next = game?.nextWaveDef();
  return (
    <div className="td-controls">
      <Tooltip title={next ? `Наступна: ${next.label}${early ? " · ранній виклик дає бонус золота" : ""}` : "Хвиль більше немає"}>
        <Button type="primary" icon={<ThunderboltOutlined />} disabled={!canWave} onClick={onWave} className="td-wave-btn">
          {early ? "Викликати раніше" : "Start Wave"} <kbd>Space</kbd>
        </Button>
      </Tooltip>
      <Button icon={status === "paused" ? <CaretRightOutlined /> : <PauseOutlined />} disabled={!playing} onClick={onPause}>
        {status === "paused" ? "Resume" : "Pause"}
      </Button>
      <Segmented
        aria-label="Швидкість гри"
        disabled={!running}
        value={game?.speed ?? 1}
        options={TD_SPEEDS.map((s) => ({ value: s, label: `×${s}` }))}
        onChange={(v) => onSpeed(Number(v))}
      />
      <label className="td-auto">
        <Switch size="small" checked={game?.autoWave ?? false} disabled={!running} onChange={onAuto} aria-label="Автозапуск хвиль" />
        <span>Авто</span>
      </label>
      <Button icon={<ReloadOutlined />} disabled={status === "idle" || status === "starting"} onClick={onRestart}>Restart</Button>
      <Button aria-label={soundOn ? "Вимкнути звук" : "Увімкнути звук"} icon={soundOn ? <SoundOutlined /> : <MutedOutlined />} onClick={onSound} />
    </div>
  );
};
