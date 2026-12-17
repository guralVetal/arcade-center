import { Progress, Tag } from "antd";
import type { ProfileAchievement } from "@pkg/shared";
import { formatDate, gameTitle } from "../../lib/profile-format.js";

export const RARITY_LABELS: Record<ProfileAchievement["rarity"], string> = {
  common: "Common",
  rare: "Rare",
  epic: "Epic",
  legendary: "Legendary",
};

const STATUS_LABELS: Record<ProfileAchievement["status"], string> = {
  locked: "Не отримано",
  in_progress: "У процесі",
  unlocked: "Отримано",
};

export const AchievementCard = ({ achievement: a, compact = false }: { achievement: ProfileAchievement; compact?: boolean }) => (
  <article
    className={`medal medal--${a.rarity} medal--${a.status} ${compact ? "medal--compact" : ""}`}
    aria-label={`${a.title} — ${STATUS_LABELS[a.status]}`}
  >
    <div className="medal__icon" aria-hidden>{a.status === "locked" ? "🔒" : a.icon}</div>
    <div className="medal__body">
      <header className="medal__head">
        <h4>{a.title}</h4>
        <span className={`medal__rarity medal__rarity--${a.rarity}`}>{RARITY_LABELS[a.rarity]}</span>
      </header>
      <p className="medal__desc">{a.description}</p>
      {!compact && (
        <div className="medal__meta">
          <Tag>{a.category === "general" ? "Загальне" : gameTitle(a.gameCode!)}</Tag>
          <span className="medal__xp">+{a.xpReward} XP</span>
          <span className="medal__status">{STATUS_LABELS[a.status]}</span>
        </div>
      )}
      {a.status === "in_progress" && a.progress && (
        <Progress
          size="small"
          percent={Math.round((a.progress.current / a.progress.target) * 100)}
          format={() => `${a.progress!.current} / ${a.progress!.target}`}
        />
      )}
      {a.unlockedAt && <small className="medal__date">Отримано {formatDate(a.unlockedAt)}</small>}
    </div>
  </article>
);
