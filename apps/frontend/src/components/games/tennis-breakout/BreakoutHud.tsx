import { Button, Tooltip } from "antd";
import { CaretRightOutlined, CustomerServiceOutlined, PauseOutlined, SoundOutlined } from "@ant-design/icons";
import {
  TB_BONUS_INFO,
  TB_MODES,
  TB_TIMED_BONUSES,
  tbDifficulty,
  type TbMode,
  type TennisBreakoutGame,
} from "@pkg/shared";
import type { GameStatus } from "../common/useGameSession.js";
import type { SoundSettings } from "./audio.js";

const fmt = (n: number) => n.toLocaleString("uk-UA");

interface BreakoutHudProps {
  game: TennisBreakoutGame | null;
  best: number;
  difficulty: number;
  mode: TbMode;
  status: GameStatus;
  sound: SoundSettings;
  onTogglePause: () => void;
  onSound: (s: SoundSettings) => void;
}

/**
 * Compact HUD above the court (never over it): score, best, level, difficulty, lives, bricks,
 * combo, active bonuses with draining timers, plus pause and sound toggles.
 */
export const BreakoutHud = ({ game, best, difficulty, mode, status, sound, onTogglePause, onSound }: BreakoutHudProps) => {
  const score = game?.score ?? 0;
  const lives = game?.lives ?? tbDifficulty(difficulty).lives;
  const combo = game?.combo ?? 1;
  const playing = status === "running" || status === "paused";
  return (
    <div className="tb-hud" aria-label="Інформаційна панель">
      <div className="tb-hud__row">
        <div className="tb-hud__item tb-hud__score"><span>Score</span><b>{fmt(score)}</b></div>
        <div className="tb-hud__item tb-hud__best"><span>Best</span><b>{fmt(Math.max(best, score))}</b></div>
        <div className="tb-hud__item"><span>Level</span><b>{game?.level ?? 1}</b></div>
        <div className="tb-hud__item">
          <span>Bricks</span>
          <b>{game ? `${game.levelBricksDestroyed}/${game.levelBricksTotal}` : "—"}</b>
        </div>
        <div className="tb-hud__item tb-hud__mode"><span>{TB_MODES[mode].title}</span><b>{tbDifficulty(difficulty).name}</b></div>
        <div className="tb-hud__actions">
          <Tooltip title={sound.sfxOn ? "Вимкнути ефекти" : "Увімкнути ефекти"}>
            <Button
              size="small" type="text" aria-label="Звукові ефекти" aria-pressed={sound.sfxOn}
              className={sound.sfxOn ? "" : "tb-off"} icon={<SoundOutlined />}
              onClick={() => onSound({ ...sound, sfxOn: !sound.sfxOn })}
            />
          </Tooltip>
          <Tooltip title={sound.musicOn ? "Вимкнути музику" : "Увімкнути музику"}>
            <Button
              size="small" type="text" aria-label="Музика" aria-pressed={sound.musicOn}
              className={sound.musicOn ? "" : "tb-off"} icon={<CustomerServiceOutlined />}
              onClick={() => onSound({ ...sound, musicOn: !sound.musicOn })}
            />
          </Tooltip>
          <Button
            size="small" type="text" aria-label={status === "paused" ? "Продовжити" : "Пауза"} disabled={!playing}
            icon={status === "paused" ? <CaretRightOutlined /> : <PauseOutlined />} onClick={onTogglePause}
          />
        </div>
      </div>
      <div className="tb-hud__row">
        <div className="tb-hud__lives" aria-label={`Життя: ${lives}`}>
          {Array.from({ length: Math.min(lives, 9) }, (_, i) => <span key={i}>🎾</span>)}
        </div>
        <div key={`combo-${combo}`} className={`tb-combo${combo > 1 ? " tb-combo--on" : ""}`} aria-label={`Комбо ×${combo}`}>
          Combo ×{combo}
        </div>
        <div className="tb-hud__chips">
          {game && TB_TIMED_BONUSES.map((b) => game.effects[b] > 0 && (
            <span
              key={b} className="tb-chip" title={TB_BONUS_INFO[b].description}
              style={{ ["--c" as string]: TB_BONUS_INFO[b].color, ["--left" as string]: game.effects[b] / TB_BONUS_INFO[b].ticks }}
            >
              {TB_BONUS_INFO[b].title} {Math.ceil(game.effects[b] / 60)}с
            </span>
          ))}
          {game && game.shield > 0 && (
            <span className="tb-chip tb-chip--static" style={{ ["--c" as string]: TB_BONUS_INFO.shield.color }}>Shield</span>
          )}
          {game && game.balls.length > 1 && (
            <span className="tb-chip tb-chip--static" style={{ ["--c" as string]: TB_BONUS_INFO.multi.color }}>Balls ×{game.balls.length}</span>
          )}
        </div>
      </div>
    </div>
  );
};
