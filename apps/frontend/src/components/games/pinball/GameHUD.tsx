import { Button, Tooltip } from "antd";
import { CaretRightOutlined, CustomerServiceOutlined, PauseOutlined, SoundOutlined } from "@ant-design/icons";
import { PB_MODES, PB_RULES, type PbMode, type PbTableDef, type PinballGame } from "@pkg/shared";
import type { GameStatus } from "../common/useGameSession.js";
import type { SoundSettings } from "./audio.js";
import { formatClock } from "../../../lib/format-duration.js";

const fmt = (n: number) => n.toLocaleString("uk-UA");

interface GameHUDProps {
  game: PinballGame | null;
  table: PbTableDef;
  mode: PbMode;
  best: number;
  status: GameStatus;
  sound: SoundSettings;
  onTogglePause: () => void;
  onSound: (s: SoundSettings) => void;
}

/**
 * Compact HUD above the table (never over the playfield): score, best, balls, multiplier,
 * targets, level, current mission with progress, active bonuses, pause and sound toggles.
 */
export const GameHUD = ({ game, table, mode, best, status, sound, onTogglePause, onSound }: GameHUDProps) => {
  const score = game?.score ?? 0;
  const playing = status === "running" || status === "paused";
  const combo = game?.combo ?? 1;
  const multiplier = game?.multiplier ?? 1;
  const unlimited = PB_MODES[mode].balls === 0;
  const balls = game ? game.balls : PB_MODES[mode].balls;
  const timeLeft = game?.timeLeftMs ?? PB_MODES[mode].timeLimitMs ?? null;
  const mission = game?.mission;
  const progress = game ? Math.min(game.missionProgress, game.missionTarget) : 0;
  const target = game?.missionTarget ?? 1;
  const dropTotal = table.dropTargets.length;
  return (
    <div className="pb-hud" aria-label="Інформаційна панель">
      <div className="pb-hud__row">
        <div className="pb-hud__item pb-hud__score"><span>Score</span><b>{fmt(score)}</b></div>
        <div className="pb-hud__item pb-hud__best"><span>Best</span><b>{fmt(Math.max(best, score))}</b></div>
        <div className="pb-hud__item">
          <span>Balls</span>
          <b aria-label={unlimited ? "Кульки: без обмежень" : `Кульки: ${balls}`}>
            {unlimited ? "∞" : Array.from({ length: Math.min(balls, 6) }, (_, i) => <i key={i} className="pb-ball-dot" />)}
          </b>
        </div>
        <div
          key={`m-${multiplier}`}
          className={`pb-hud__item pb-mult${multiplier > 1 ? " pb-mult--on" : ""}`}
          aria-label={`Множник ×${multiplier}`}
        >
          <span>Mult</span><b>×{multiplier}</b>
        </div>
        <div className="pb-hud__item"><span>Level</span><b>{game?.stats().level ?? 1}</b></div>
        {timeLeft !== null && (
          <div className={`pb-hud__item pb-hud__time${timeLeft < 15_000 ? " pb-hud__time--low" : ""}`}>
            <span>Time</span><b>{formatClock(timeLeft)}</b>
          </div>
        )}
        <div className="pb-hud__actions">
          <Tooltip title={sound.sfxOn ? "Вимкнути ефекти" : "Увімкнути ефекти"}>
            <Button
              size="small" type="text" aria-label="Звукові ефекти" aria-pressed={sound.sfxOn}
              className={sound.sfxOn ? "" : "pb-off"} icon={<SoundOutlined />}
              onClick={() => onSound({ ...sound, sfxOn: !sound.sfxOn })}
            />
          </Tooltip>
          <Tooltip title={sound.musicOn ? "Вимкнути музику" : "Увімкнути музику"}>
            <Button
              size="small" type="text" aria-label="Музика" aria-pressed={sound.musicOn}
              className={sound.musicOn ? "" : "pb-off"} icon={<CustomerServiceOutlined />}
              onClick={() => onSound({ ...sound, musicOn: !sound.musicOn })}
            />
          </Tooltip>
          <Button
            size="small" type="text" aria-label={status === "paused" ? "Продовжити" : "Пауза"} disabled={!playing}
            icon={status === "paused" ? <CaretRightOutlined /> : <PauseOutlined />} onClick={onTogglePause}
          />
        </div>
      </div>
      <div className="pb-hud__row">
        <div className="pb-mission" aria-label="Поточна місія">
          <span className="pb-mission__title">🎯 {mission?.title ?? "Місії"}</span>
          <span className="pb-mission__bar" style={{ ["--p" as string]: progress / target }} />
          <span className="pb-mission__count">{game ? `${progress}/${target}` : "—"}</span>
        </div>
        <div className="pb-hud__chips">
          <span className="pb-chip pb-chip--static" title="Опущено мішеней у банку">🎯 {game?.dropTargetsDown ?? 0}/{dropTotal}</span>
          {combo > 1 && <span className="pb-chip pb-chip--combo">Combo ×{combo}</span>}
          {game && game.bonusX > 1 && <span className="pb-chip" style={{ ["--c" as string]: "#facc15" }}>Bonus ×{game.bonusX}</span>}
          {game && game.frenzyTicks > 0 && (
            <span className="pb-chip" style={{ ["--c" as string]: "#fb923c", ["--left" as string]: game.frenzyTicks / PB_RULES.frenzyTicks }}>
              Frenzy {Math.ceil(game.frenzyTicks / 60)}с
            </span>
          )}
          {game && game.ballSaveTicks > 0 && game.phase === "playing" && (
            <span className="pb-chip" style={{ ["--c" as string]: "#4ade80", ["--left" as string]: game.ballSaveTicks / PB_RULES.ballSaveTicks }}>
              Ball Save {Math.ceil(game.ballSaveTicks / 60)}с
            </span>
          )}
          {game?.specialLit && <span className="pb-chip pb-chip--static" style={{ ["--c" as string]: "#fde047" }}>⭐ Special</span>}
        </div>
      </div>
    </div>
  );
};
