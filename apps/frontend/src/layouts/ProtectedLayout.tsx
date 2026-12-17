import { Navigate, Outlet } from "react-router-dom";
import MenuItem from "../components/MenuItem.js";
import type { ThemeName } from "../store/slices/theme.js";

interface ProtectedLayoutProps {
  theme: ThemeName;
}

export const ProtectedLayout = ({ theme }: ProtectedLayoutProps) => {
  const token = localStorage.getItem("token");

  if (!token) {
    return <Navigate to="/login" replace />;
  }

  return (
    <div className="menu-item-app">
      <MenuItem theme={theme} />
      <div style={{ flex: 1 }}>
        <Outlet />
      </div>
    </div>
  );
};
