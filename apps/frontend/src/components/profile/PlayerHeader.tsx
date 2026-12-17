import { useState } from "react";
import { Avatar, Button, Card, Tooltip } from "antd";
import { EditOutlined, SettingOutlined, UserOutlined } from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import type { ProfileOverview } from "@pkg/shared";
import { resolveAvatarUrl } from "../../lib/avatar.js";
import { formatDate, formatNumber } from "../../lib/profile-format.js";
import { AvatarPicker } from "./AvatarPicker.js";
import { LevelProgress } from "./LevelProgress.js";

export const PlayerHeader = ({ overview, fallbackPhoto, onAvatarChanged }: {
  overview: ProfileOverview;
  fallbackPhoto?: string | null;
  onAvatarChanged: (avatar: string) => void;
}) => {
  const navigate = useNavigate();
  const [picking, setPicking] = useState(false);
  const { player, stats, progress } = overview;
  const avatarUrl = resolveAvatarUrl(player.avatar, fallbackPhoto);
  const fullName = [player.firstname, player.lastname].filter(Boolean).join(" ");

  return (
    <Card className="profile-card profile-header">
      <div className="profile-header__identity">
        <div className="profile-header__avatar">
          <Avatar
            size={96}
            src={avatarUrl ? <img src={avatarUrl} alt="Аватар гравця" referrerPolicy="no-referrer" /> : undefined}
            icon={avatarUrl ? undefined : <UserOutlined />}
            className={avatarUrl ? undefined : "profile-avatar--placeholder"}
          />
          <Tooltip title="Змінити аватар">
            <Button shape="circle" size="small" icon={<EditOutlined />} className="profile-header__avatar-edit"
              aria-label="Змінити аватар" onClick={() => setPicking(true)} />
          </Tooltip>
        </div>
        <div className="profile-header__names">
          <h2>{player.displayName}</h2>
          {fullName && fullName !== player.displayName && <p className="profile-muted">{fullName}</p>}
          <p className="profile-muted">У грі з {formatDate(player.registeredAt)}</p>
        </div>
        <Button className="profile-header__settings" icon={<SettingOutlined />} onClick={() => navigate("/profile/settings")}>
          Налаштування
        </Button>
      </div>

      <LevelProgress progress={progress} />

      <dl className="profile-header__facts">
        <div><dt>Рівень</dt><dd>{progress.level}</dd></div>
        <div><dt>Досвід</dt><dd>{formatNumber(progress.totalXp)} XP</dd></div>
        <div><dt>Медалі</dt><dd>{stats.achievementsUnlocked} / {stats.achievementsTotal}</dd></div>
        <div><dt>Партій</dt><dd>{formatNumber(stats.totalGames)}</dd></div>
      </dl>

      <AvatarPicker open={picking} onClose={() => setPicking(false)} onChanged={onAvatarChanged} />
    </Card>
  );
};
