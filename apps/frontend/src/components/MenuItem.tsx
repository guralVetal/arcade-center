import { Divider, Menu, Switch, Drawer, Button } from "antd";
import {
  AppstoreOutlined,
  LinkOutlined,
  DollarOutlined,
  DashboardFilled,
  AreaChartOutlined,
  SolutionOutlined,
  SmileOutlined,
  BgColorsOutlined,
  MenuOutlined,
  SafetyOutlined,
  TrophyOutlined,
} from "@ant-design/icons";
import { useState } from "react";
import Icon from "@mdi/react";
import { mdiGamepadVariantOutline } from "@mdi/js";
import { useNavigate } from "react-router-dom";
import { useAppDispatch, useAppSelector } from "../store/hooks.js";
import { changeTheme, type ThemeName } from "../store/slices/theme.js";
import { pagesTitles } from "../lib/page-titles.js";

interface MenuItemProps {
  theme: ThemeName;
  role?: string | null;
}

const MenuItem = ({ theme, role }: MenuItemProps) => {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"vertical" | "inline">("vertical");
  const [drawerVisible, setDrawerVisible] = useState(false);
  const dispatch = useAppDispatch();
  const profile = useAppSelector((state) => state.profile.profile);

  const changeMode = (value: boolean) => {
    setMode(value ? "vertical" : "inline");
  };

  const changeT = (value: boolean) => {
    dispatch(changeTheme(value ? "light" : "dark"));
  };

  const handleNavigate = (route: string) => {
    navigate(route);
    setDrawerVisible(false);
  };

  const itemsAdmin = [
    { key: "dashboard", icon: <DashboardFilled />, label: "Dashboard", onClick: () => handleNavigate("/dashboard") },
    { key: "collapse item page", icon: <DollarOutlined />, label: "Обмінники Львова", onClick: () => handleNavigate("/collapse-item") },
    { key: "crypto page", icon: <AreaChartOutlined />, label: "Крипта", onClick: () => handleNavigate("/crypto-page") },
    { key: "oil page", icon: <BgColorsOutlined />, label: "Нафта", onClick: () => handleNavigate("/oil-page") },
    { key: "games", icon: <Icon path={mdiGamepadVariantOutline} size={0.75} />, label: "Ігри", onClick: () => handleNavigate("/games") },
    { key: "player-profile", icon: <TrophyOutlined />, label: "Профіль гравця", onClick: () => handleNavigate("/profile") },
    {
      key: "sub1",
      icon: <AppstoreOutlined />,
      label: "Погода",
      children: [
        { key: "option3", label: pagesTitles.currentWeather, onClick: () => handleNavigate("/current-weather") },
        { key: "option4", label: pagesTitles.forecastWeather, onClick: () => handleNavigate("/forecast-weather") },
        { key: "option5", label: pagesTitles.widgetWeather, onClick: () => handleNavigate("/widgets/weather") },
      ],
    },
    { key: "converter to QR Code", icon: <LinkOutlined />, label: "Converter to QR Code", onClick: () => handleNavigate("/converter-to-QR-Code") },
    { key: "todo", icon: <SolutionOutlined />, label: "Todo", onClick: () => handleNavigate("/todo") },
    {
      key: "Всяке",
      icon: <SmileOutlined />,
      label: "Всяке",
      children: [
        { key: "option7", label: "Приклади", onClick: () => handleNavigate("/example-page") },
        { key: "option8", label: "Приклади2", onClick: () => handleNavigate("/example-page2") },
        { key: "option9", label: "Приклади3", onClick: () => handleNavigate("/example-page3") },
        { key: "option10", label: "Альбоми", onClick: () => handleNavigate("/charts-page") },
      ],
    },
    {
      key: "Адмін",
      icon: <SafetyOutlined />,
      label: "Адмін",
      children: [
        { key: "admin-users", label: "Користувачі", onClick: () => handleNavigate("/admin/users") },
        { key: "admin-login", label: "Логи входу", onClick: () => handleNavigate("/admin/login-logs") },
        { key: "admin-cron", label: "Логи крона", onClick: () => handleNavigate("/admin/cron-logs") },
        { key: "admin-actions", label: "Дії адмінів", onClick: () => handleNavigate("/admin/admin-actions") },
      ],
    },
    { key: "LogOut", icon: <SmileOutlined />, label: "LogOut", onClick: () => handleNavigate("/logout") },
  ];

  const items = [
    { key: "dashboard", icon: <DashboardFilled />, label: "Dashboard", onClick: () => handleNavigate("/dashboard") },
    { key: "collapse item page", icon: <DollarOutlined />, label: "Обмінники Львова", onClick: () => handleNavigate("/collapse-item") },
    { key: "crypto page", icon: <AreaChartOutlined />, label: "Крипта", onClick: () => handleNavigate("/crypto-page") },
    { key: "oil page", icon: <BgColorsOutlined />, label: "Нафта", onClick: () => handleNavigate("/oil-page") },
    { key: "games", icon: <Icon path={mdiGamepadVariantOutline} size={0.75} />, label: "Ігри", onClick: () => handleNavigate("/games") },
    { key: "player-profile", icon: <TrophyOutlined />, label: "Профіль гравця", onClick: () => handleNavigate("/profile") },
    {
      key: "sub1",
      icon: <AppstoreOutlined />,
      label: "Погода",
      children: [
        { key: "option3", label: pagesTitles.currentWeather, onClick: () => handleNavigate("/current-weather") },
        { key: "option4", label: pagesTitles.forecastWeather, onClick: () => handleNavigate("/forecast-weather") },
        { key: "option5", label: pagesTitles.widgetWeather, onClick: () => handleNavigate("/widgets/weather") },
      ],
    },
    { key: "converter to QR Code", icon: <LinkOutlined />, label: "Converter to QR Code", onClick: () => handleNavigate("/converter-to-QR-Code") },
    { key: "LogOut", icon: <SmileOutlined />, label: "LogOut", onClick: () => handleNavigate("/logout") },
  ];

  const menuItems = role === "admin" ? itemsAdmin : items;

  return (
    <>
      <div className="mobile-menu-button">
        <Button type="primary" icon={<MenuOutlined />} onClick={() => setDrawerVisible(true)} />
      </div>

      <Drawer
        title="Меню"
        placement="left"
        onClose={() => setDrawerVisible(false)}
        open={drawerVisible}
        styles={{ body: { padding: 0 } }}
      >
        <div className="switchers" style={{ padding: 10 }}>
          <div className="profile-data">
            <p>{`Hello, ${profile?.displayName ?? ""} `}</p>
            <img className="flag" src={`${profile?.photoURL ?? ""}`} alt="photoURL" />
          </div>
          <Switch onChange={changeMode} /> Change Mode
          <Divider type="vertical" />
          <Switch onChange={changeT} /> Change Style
          <Divider />
        </div>
        <Menu defaultSelectedKeys={["dashboard"]} theme={theme} mode={mode} items={menuItems} />
      </Drawer>

      <div className={`${theme === "dark" ? "menu-item-dark" : "menu-item-light"} menu-item-body`}>
        <div className="switchers" />
        <div className="menu-item-body">
          <Menu
            style={{ width: 256 }}
            defaultSelectedKeys={["dashboard"]}
            theme={theme}
            mode={mode}
            items={menuItems}
          />
        </div>
      </div>
    </>
  );
};

export default MenuItem;
