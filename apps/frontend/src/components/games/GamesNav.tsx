import { Segmented } from "antd";
import { AppstoreOutlined, BarChartOutlined, TrophyOutlined, UserOutlined } from "@ant-design/icons";
import { useLocation, useNavigate } from "react-router-dom";

const sections = [
  { value: "/games", label: "Каталог", icon: <AppstoreOutlined /> },
  { value: "/games/leaderboard", label: "Рейтинг", icon: <TrophyOutlined /> },
  { value: "/games/statistics", label: "Моя статистика", icon: <BarChartOutlined /> },
  { value: "/profile", label: "Профіль", icon: <UserOutlined /> },
];

/** Section switcher shared by the games pages. */
export const GamesNav = () => {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const current = sections.some((s) => s.value === pathname) ? pathname : "/games";
  return (
    <Segmented
      className="games-nav"
      value={current}
      options={sections}
      // Keep ?game=… when switching between leaderboard and statistics.
      onChange={(v) => navigate(`${v}${v === "/games" || v === "/profile" ? "" : search}`)}
    />
  );
};
