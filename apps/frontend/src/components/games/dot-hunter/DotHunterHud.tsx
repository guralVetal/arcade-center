import { Button, Tooltip } from "antd";
import { CaretRightOutlined, CustomerServiceOutlined, PauseOutlined, SoundOutlined } from "@ant-design/icons";
import {
  DH_BONUS_INFO,
  DH_GHOSTS,
  dhDifficulty,
  type DotHunterGame,
  type DhGhostStatus,
} from "@pkg/shared";
import type { GameStatus } from "../common/useGameSession.js";
import type { SoundSettings } from "./audio.js";

const fmt = (n: number) => n.toLocaleString("uk-UA");

export const GHOST_STATUS_LABEL: Record<DhGhostStatus, string> = {
  house: "В будиночку",
  leaving: "Виходить",
  scatter: "Scatter",
  chase: "Chase",
  frightened: "Frightened",
  eaten: "Eaten",
  respawning: "Respawning",
};

interface DotHunterHudProps {
  game: DotHunterGame | null;
  best: number;
  difficulty: number;
  status: GameStatus;
  sound: SoundSettings;
  onTogglePause: () => void;
  onSound: (s: SoundSettings) => void;
}

/**
 * Compact HUD above the maze (never over it): score, best, level, difficulty, lives, dots, the
 * power-pellet timer, each ghost's mode, the active bonus item, plus pause and sound toggles.
 */
export const DotHunterHud = ({ game, best, difficulty, status, sound, onTogglePause, onSound }: DotHunterHudProps) => {
  const score = game?.score ?? 0;
  const lives = game?.lives ?? dhDifficulty(difficulty).lives;
  const playing = status === "running" || status === "paused";
  const power = game && game.frightTicks > 0 ? game.frightTicks / Math.max(1, game.frightTotal) : 0;
  const bonus = game?.bonus;
  return (
    <div className="dh-hud" aria-label="Інформаційна панель">
      <div className="dh-hud__row">
        <div className="dh-hud__item dh-hud__score"><span>Score</span><b>{fmt(score)}</b></div>
        <div className="dh-hud__item dh-hud__best"><span>High Score</span><b>{fmt(Math.max(best, score))}</b></div>
        <div className="dh-hud__item"><span>Level</span><b>{game?.level ?? 1}</b></div>
        <div className="dh-hud__item">
          <span>Dots</span>
          <b>{game ? `${game.levelDotsEaten}/${game.levelDotsTotal}` : "—"}</b>
        </div>
        <div className="dh-hud__item dh-hud__mode"><span>Difficulty</span><b>{dhDifficulty(difficulty).name}</b></div>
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
      <div className="dh-hud__row">
        <div className="dh-hud__lives" aria-label={`Життя: ${lives}`}>
          {Array.from({ length: Math.min(lives, 6) }, (_, i) => <span key={i} className="dh-life" />)}
        </div>
        <div
          className={`dh-power${power > 0 ? " dh-power--on" : ""}`}
          aria-label={power > 0 ? `Power Pellet: ${Math.ceil((game!.frightTicks) / 60)} с` : "Power Pellet неактивний"}
          style={{ ["--left" as string]: power }}
        >
          ⚡ {power > 0 ? `${Math.ceil(game!.frightTicks / 60)}с` : "Power"}
        </div>
        <div className="dh-ghosts" aria-label="Стан привидів">
          {DH_GHOSTS.map((info, i) => {
            const g = game?.ghosts[i];
            const st: DhGhostStatus = g && game ? game.ghostStatus(g) : "house";
            return (
              <span key={info.id} className={`dh-ghost-chip dh-ghost-chip--${st}`} style={{ ["--c" as string]: info.color }}
                title={`${info.name} — ${info.role}`}>
                {info.name}: {GHOST_STATUS_LABEL[st]}
              </span>
            );
          })}
        </div>
        {bonus && (
          <span className="dh-bonus-chip" style={{ ["--c" as string]: DH_BONUS_INFO[bonus.kind].color, ["--left" as string]: bonus.ticksLeft / bonus.totalTicks }}>
            {DH_BONUS_INFO[bonus.kind].title} +{DH_BONUS_INFO[bonus.kind].points} · {Math.ceil(bonus.ticksLeft / 60)}с
          </span>
        )}
      </div>
    </div>
  );
};
