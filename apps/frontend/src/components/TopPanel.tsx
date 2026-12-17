import { useAppSelector } from "../store/hooks.js";
import Profile from "./Profile.js";

const TopPanel = () => {
  const profile = useAppSelector((state) => state.profile.profile);

  return (
    <div className="top-panel">
      <div className="profile-data">
        <p>{`Hello, ${profile?.displayName ?? ""} `}</p>
        <Profile />
      </div>
    </div>
  );
};

export default TopPanel;
