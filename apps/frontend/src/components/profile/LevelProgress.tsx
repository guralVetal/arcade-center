import { Progress } from "antd";
import type { LevelProgress as LevelProgressData } from "@pkg/shared";
import { formatNumber } from "../../lib/profile-format.js";

/** "LEVEL 7 · 2 350 / 2 800 XP" + bar of the progress inside the current level. */
export const LevelProgress = ({ progress, compact = false }: { progress: LevelProgressData; compact?: boolean }) => (
  <div className={`profile-level ${compact ? "profile-level--compact" : ""}`} aria-label={`Рівень ${progress.level}`}>
    <div className="profile-level__row">
      <span className="profile-level__badge">LEVEL {progress.level}</span>
      <span className="profile-level__xp">
        <b>{formatNumber(progress.totalXp)}</b> / {formatNumber(progress.nextLevelXp)} XP
      </span>
    </div>
    <Progress
      percent={progress.percent}
      showInfo={false}
      strokeColor={{ from: "#6250d6", to: "#2a78d6" }}
      aria-label="Прогрес до наступного рівня"
      aria-valuenow={progress.percent}
    />
    <div className="profile-level__hint">
      <span>{progress.percent.toFixed(1)}% рівня</span>
      <span>Ще {formatNumber(progress.xpRemaining)} XP до рівня {progress.level + 1}</span>
    </div>
  </div>
);
