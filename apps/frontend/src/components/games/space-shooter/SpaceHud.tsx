import {
  SPACE_BONUS_INFO,
  SPACE_BONUS_TICKS,
  SPACE_BOSSES,
  SPACE_PLAYER,
  SPACE_WEAPON_INFO,
  spaceLevel,
  type SpaceShooterGame,
} from "@pkg/shared";
import { formatClock } from "../../../lib/format-duration.js";

const fmt = (n: number) => n.toLocaleString("uk-UA");

/** Timed bonus chip with a draining bar. */
const Timer = ({ label, ticks, max, color }: { label: string; ticks: number; max: number; color: string }) =>
  ticks > 0 ? (
    <span className="ss-chip" style={{ ["--c" as string]: color, ["--left" as string]: ticks / max }}>
      {label} {Math.ceil(ticks / 60)}с
    </span>
  ) : null;

/**
 * Compact HUD above the field (never over it): score, lives, health, shield and timed bonuses,
 * weapon, wave, difficulty, combo and game time; the boss health bar appears during a boss fight.
 */
export const SpaceHud = ({ game, best }: { game: SpaceShooterGame | null; best: number }) => {
  const p = game?.player;
  const score = game?.score ?? 0;
  const health = p?.health ?? SPACE_PLAYER.maxHealth;
  const weapon = p?.weapon ?? "laser";
  const combo = game?.comboMultiplier ?? 1;
  const boss = game?.boss;
  return (
    <div className="ss-hud" aria-label="Інформаційна панель">
      <div className="ss-hud__row">
        <div className="ss-hud__item ss-hud__score"><span>Score</span><b>{fmt(score)}</b></div>
        <div className="ss-hud__item ss-hud__best"><span>Best</span><b>{fmt(Math.max(best, score))}</b></div>
        <div className="ss-hud__item"><span>Wave</span><b>{game?.wave ?? 1}</b></div>
        <div className="ss-hud__item ss-hud__level"><span>Level</span><b>{spaceLevel(game?.level ?? 1).name}</b></div>
        <div className="ss-hud__item"><span>Time</span><b>{formatClock(game?.t ?? 0)}</b></div>
      </div>
      <div className="ss-hud__row">
        <div className="ss-hud__lives" aria-label={`Життя: ${p?.lives ?? SPACE_PLAYER.startLives}`}>
          {Array.from({ length: Math.max(p?.lives ?? SPACE_PLAYER.startLives, 0) }, (_, i) => <span key={i}>🚀</span>)}
        </div>
        <div className="ss-health" aria-label={`Здоров'я: ${health}`}>
          <i style={{ width: `${Math.max(0, health)}%` }} className={health <= 30 ? "ss-health--low" : ""} />
          <span>{Math.max(0, health)}</span>
        </div>
        <div className="ss-hud__weapon" style={{ color: SPACE_WEAPON_INFO[weapon].color }} title={SPACE_WEAPON_INFO[weapon].description}>
          {SPACE_WEAPON_INFO[weapon].title} {"★".repeat(p?.weapons[weapon] ?? 1)}
        </div>
        <div key={`combo-${combo}`} className={`ss-combo${combo > 1 ? " ss-combo--on" : ""}`}>×{combo}</div>
      </div>
      {p && (p.shieldTicks > 0 || p.speedTicks > 0 || p.rapidTicks > 0 || p.bombs > 0) && (
        <div className="ss-hud__row ss-hud__chips">
          <Timer label="🛡 Shield" ticks={p.shieldTicks} max={SPACE_BONUS_TICKS.shield} color={SPACE_BONUS_INFO.shield.color} />
          <Timer label="» Speed" ticks={p.speedTicks} max={SPACE_BONUS_TICKS.speed} color={SPACE_BONUS_INFO.speed.color} />
          <Timer label="⚡ Rapid" ticks={p.rapidTicks} max={SPACE_BONUS_TICKS.rapid} color={SPACE_BONUS_INFO.rapid.color} />
          {p.bombs > 0 && <span className="ss-chip ss-chip--static">💣 ×{p.bombs}</span>}
        </div>
      )}
      {boss && (
        <div className="ss-boss" aria-label="Здоров'я боса">
          <span>{SPACE_BOSSES[boss.type].title} · фаза {boss.phase}</span>
          <div className="ss-boss__bar">
            <i style={{ width: `${Math.max(0, (boss.hp / boss.maxHp) * 100)}%`, background: SPACE_BOSSES[boss.type].color }} />
          </div>
          <b>{Math.max(0, Math.ceil(boss.hp))} / {boss.maxHp}</b>
        </div>
      )}
    </div>
  );
};
