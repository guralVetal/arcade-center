import { SettingOutlined } from "@ant-design/icons";
import { Dropdown } from "antd";
import { useNavigate } from "react-router-dom";
import { useAppSelector } from "../store/hooks.js";
import type { ProfileInfo } from "../store/slices/profile.js";

const items = (profile: ProfileInfo | null) => [
  {
    key: "1",
    label: profile?.displayName || "My Account",
    disabled: true,
  },
  {
    type: "divider" as const,
  },
  {
    key: "profile",
    label: "Профіль гравця",
  },
  {
    key: "settings",
    label: "Налаштування",
    icon: <SettingOutlined />,
  },
];

const Profile = () => {
  const profile = useAppSelector((state) => state.profile.profile);
  const navigate = useNavigate();

  const onMenuClick = ({ key }: { key: string }) => {
    if (key === "profile") navigate("/profile");
    if (key === "settings") navigate("/profile/settings");
  };

  return (
    <Dropdown menu={{ items: items(profile), onClick: onMenuClick }}>
      <button type="button" className="profile-trigger">
        <div className="pryvat">
          <img
            className="flag"
            src={profile?.photoURL ?? ""}
            alt="Profile avatar"
            referrerPolicy="no-referrer"
          />
        </div>
      </button>
    </Dropdown>
  );
};

export default Profile;
