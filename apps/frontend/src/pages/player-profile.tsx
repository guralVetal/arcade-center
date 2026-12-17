import { Alert, Button, Card, Result, Skeleton } from "antd";
import { PlayCircleOutlined, ReloadOutlined } from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import TopPanel from "../components/TopPanel.js";
import { GamesNav } from "../components/games/GamesNav.js";
import { rankedGames } from "../games/registry.js";
import { useAppSelector } from "../store/hooks.js";
import { useProfileOverview } from "../components/profile/useProfileOverview.js";
import { PlayerHeader } from "../components/profile/PlayerHeader.js";
import { OverallStats, SummaryTiles } from "../components/profile/OverallStats.js";
import { RecordsSection } from "../components/profile/RecordsSection.js";
import { AchievementsSection } from "../components/profile/AchievementsSection.js";
import { AchievementCard } from "../components/profile/AchievementCard.js";
import { GameStatsSection } from "../components/profile/GameStatsSection.js";
import { ProfileCharts } from "../components/profile/ProfileCharts.js";
import { RecentActivity } from "../components/profile/RecentActivity.js";
import { LevelUpCelebration } from "../components/profile/LevelUpCelebration.js";

/** Shown instead of empty widgets to a player who hasn't finished a game yet. */
const Welcome = () => {
  const navigate = useNavigate();
  return (
    <Card className="profile-card profile-welcome">
      <h3>Ласкаво просимо до Arcade Center! 👋</h3>
      <p>
        Кожна завершена партія дає досвід (XP): за саму гру, перемогу, рекорд і складність.
        Досвід підвищує рівень, а особливі результати відкривають медалі.
      </p>
      <div className="profile-welcome__games">
        {rankedGames.map((g) => (
          <Button key={g.code} icon={<PlayCircleOutlined />} onClick={() => navigate(g.path!)}>
            <span aria-hidden>{g.profile?.icon}</span> {g.title}
          </Button>
        ))}
      </div>
    </Card>
  );
};

export const PlayerProfilePage = () => {
  const { data, setData, loading, error, reload } = useProfileOverview();
  const photoURL = useAppSelector((s) => s.profile.profile?.photoURL);

  return (
    <div className="games-page profile-page">
      <TopPanel />
      <header className="games-header">
        <div>
          <h1>Профіль гравця</h1>
          <p className="games-subtitle">Рівень, досвід, медалі та рекорди з усіх ігор Arcade Center.</p>
        </div>
        <div className="games-header__tools">
          <GamesNav />
          <Button icon={<ReloadOutlined />} onClick={reload} loading={loading && !!data} aria-label="Оновити профіль" />
        </div>
      </header>

      {loading && !data && (
        <div aria-busy="true" aria-label="Завантаження профілю">
          <Card className="profile-card"><Skeleton avatar active paragraph={{ rows: 3 }} /></Card>
          <Card className="profile-card"><Skeleton active /></Card>
        </div>
      )}

      {error && !data && (
        <Result
          status="error"
          title="Профіль недоступний"
          subTitle={error}
          extra={<Button type="primary" onClick={reload}>Спробувати ще раз</Button>}
        />
      )}
      {error && data && <Alert className="games-alert" type="warning" showIcon message="Не вдалося оновити дані — показано попередні." />}

      {data && (
        <>
          <LevelUpCelebration userId={data.player.userId} level={data.progress.level} />
          <PlayerHeader
            overview={data}
            fallbackPhoto={photoURL}
            onAvatarChanged={(avatar) => setData({ ...data, player: { ...data.player, avatar } })}
          />
          <SummaryTiles stats={data.stats} />

          {data.stats.totalGames === 0 ? <Welcome /> : (
            <>
              <div className="profile-split">
                <RecordsSection records={data.records} games={data.games} />
                <Card className="profile-card" title="Останні досягнення">
                  {data.recentAchievements.length === 0
                    ? <p className="profile-muted">Медалей ще немає — перші відкриваються вже після кількох партій.</p>
                    : <div className="medals-list">{data.recentAchievements.map((a) => <AchievementCard key={a.key} achievement={a} compact />)}</div>}
                </Card>
              </div>
              <OverallStats stats={data.stats} />
              <ProfileCharts overview={data} />
            </>
          )}

          <GameStatsSection games={data.games} />
          <AchievementsSection key={data.generatedAt} />
          <RecentActivity refreshKey={data.generatedAt} />
        </>
      )}
    </div>
  );
};

export default PlayerProfilePage;
