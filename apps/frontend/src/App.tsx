import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import MenuItem from "./components/MenuItem.js";
import { ErrorBoundary } from "./components/ErrorBoundary.js";
import DashboardPage from "./pages/dashboard.js";
import ConverterToQRCodePage from "./pages/converter-qr.js";
import ExchangersLvivPage from "./pages/exchangers-lviv.js";
import TodoPage from "./pages/todo.js";
import { ConfigProvider, Spin, theme as antdTheme } from "antd";
import { WeatherForecastPage } from "./pages/weather-forecast.js";
import { WeatherPage } from "./pages/weather.js";
import { WidgetWeatherPage } from "./pages/widgets/weather.js";
import { ExamplePage } from "./pages/example.js";
import { ChartsPage } from "./pages/charts.js";
import { CryptoPage } from "./pages/crypto.js";
import { OilPage } from "./pages/oil.js";
import { ExamplePage2 } from "./pages/example2.js";
import { LoginPage } from "./pages/login.js";
import { LogoutPage } from "./pages/logout.js";
import { ProfileSettingsPage } from "./pages/profile-settings.js";
import { PlayerProfilePage } from "./pages/player-profile.js";
import { ProfileHistoryPage } from "./pages/profile-history.js";
import { AdminUsersPage } from "./pages/admin/users.js";
import { AdminLoginLogsPage } from "./pages/admin/login-logs.js";
import { AdminCronLogsPage } from "./pages/admin/cron-logs.js";
import { AdminActionsPage } from "./pages/admin/admin-actions.js";
import { firebaseAuth } from "./lib/firebase.js";
import { clearProfile, setProfile } from "./store/slices/profile.js";
import { useEffect } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { useUser } from "./hooks/useUser.js";
import { useAppDispatch, useAppSelector } from "./store/hooks.js";
import { ExamplePage3 } from "./pages/example3.js";
import { GamesCatalogPage } from "./pages/games/catalog.js";
import { CubeLinesPage } from "./pages/games/cube-lines.js";
import { SnakePage } from "./pages/games/snake.js";
import { MinesweeperPage } from "./pages/games/minesweeper.js";
import { Game2048Page } from "./pages/games/g2048.js";
import { MemoryPage } from "./pages/games/memory.js";
import { SpaceShooterPage } from "./pages/games/space-shooter.js";
import { TennisBreakoutPage } from "./pages/games/tennis-breakout.js";
import { DotHunterPage } from "./pages/games/dot-hunter.js";
import { SudokuPage } from "./pages/games/sudoku.js";
import { SimonSaysPage } from "./pages/games/simon-says.js";
import { PinballPage } from "./pages/games/pinball.js";
import { TowerDefensePage } from "./pages/games/tower-defense.js";
import { GamesLeaderboardPage } from "./pages/games/leaderboard.js";
import { GamesStatisticsPage } from "./pages/games/statistics.js";

function App() {
  const dispatch = useAppDispatch();
  const location = useLocation();
  const { isAuth, isLoading } = useAppSelector((state) => state.profile);
  const { loadingUser, info } = useAppSelector((state) => state.user);
  const theme = useAppSelector((state) => state.theme.theme);
  const { loadUserData } = useUser();

  useEffect(() => {
    return onAuthStateChanged(firebaseAuth, (user) => {
      if (user) {
        void loadUserData();
        dispatch(
          setProfile({
            uid: user.uid,
            email: user.email,
            displayName: user.displayName,
            photoURL: user.photoURL,
          })
        );
      } else {
        dispatch(clearProfile());
      }
    });
  }, [dispatch, loadUserData]);

  const cardStyle = {
    background: theme === "dark" ? "#333" : "#fff",
    color: theme === "dark" ? "#fff" : "#000",
    border: theme === "dark" ? "1px solid #555" : "1px solid #ddd",
  };

  const role = (info as { roleCode?: string | null } | null)?.roleCode ?? undefined;

  if (isLoading && loadingUser && !role) {
    return (
      <Spin
        tip="Перевірка авторизації..."
        size="large"
        style={{ display: "block", margin: "40px auto" }}
        fullscreen
      />
    );
  }

  return (
    <div style={cardStyle}>
      <ConfigProvider
        theme={{
          algorithm: theme === "dark" ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
        }}
      >
        <div className="App">
          <Routes>
            {/* LOGIN */}
            <Route
              path="/login"
              element={isAuth ? <Navigate to="/dashboard" replace /> : <LoginPage />}
            />

            {/* PROTECTED AREA */}
            <Route
              path="/*"
              element={
                isAuth ? (
                  <div className="menu-item-app">
                    <MenuItem theme={theme} role={role} />
                    <div style={{ flex: 1 }}>
                      <ErrorBoundary key={location.pathname}>
                        <Routes>
                          <Route path="dashboard" element={<DashboardPage />} />
                          <Route path="collapse-item" element={<ExchangersLvivPage />} />
                          <Route path="crypto-page" element={<CryptoPage />} />
                          <Route path="oil-page" element={<OilPage />} />
                          <Route path="current-weather" element={<WeatherPage />} />
                          <Route path="forecast-weather" element={<WeatherForecastPage />} />
                          <Route path="widgets/weather" element={<WidgetWeatherPage />} />
                          <Route path="converter-to-QR-Code" element={<ConverterToQRCodePage />} />
                          <Route path="logout" element={<LogoutPage />} />
                          <Route path="profile" element={<PlayerProfilePage />} />
                          <Route path="profile/settings" element={<ProfileSettingsPage />} />
                          <Route path="profile/history" element={<ProfileHistoryPage />} />
                          <Route path="games" element={<GamesCatalogPage />} />
                          <Route path="games/cube-lines" element={<CubeLinesPage />} />
                          <Route path="games/snake" element={<SnakePage />} />
                          <Route path="games/minesweeper" element={<MinesweeperPage />} />
                          <Route path="games/2048" element={<Game2048Page />} />
                          <Route path="games/memory" element={<MemoryPage />} />
                          <Route path="games/space-shooter" element={<SpaceShooterPage />} />
                          <Route path="games/tennis-breakout" element={<TennisBreakoutPage />} />
                          <Route path="games/dot-hunter" element={<DotHunterPage />} />
                          <Route path="games/sudoku" element={<SudokuPage />} />
                          <Route path="games/simon-says" element={<SimonSaysPage />} />
                          <Route path="games/pinball" element={<PinballPage />} />
                          <Route path="games/tower-defense" element={<TowerDefensePage />} />
                          <Route path="games/leaderboard" element={<GamesLeaderboardPage />} />
                          <Route path="games/statistics" element={<GamesStatisticsPage />} />
                          {role === "admin" && (
                            <>
                              <Route path="todo" element={<TodoPage />} />
                              <Route path="example-page" element={<ExamplePage />} />
                              <Route path="example-page2" element={<ExamplePage2 />} />
                              <Route path="example-page3" element={<ExamplePage3 />} />
                              <Route path="charts-page" element={<ChartsPage />} />
                              <Route path="admin/users" element={<AdminUsersPage />} />
                              <Route path="admin/login-logs" element={<AdminLoginLogsPage />} />
                              <Route path="admin/cron-logs" element={<AdminCronLogsPage />} />
                              <Route path="admin/admin-actions" element={<AdminActionsPage />} />
                            </>
                          )}
                          <Route path="/" element={<Navigate to="/dashboard" replace />} />
                          <Route path="*" element={<h2>404</h2>} />
                        </Routes>
                      </ErrorBoundary>
                    </div>
                  </div>
                ) : (
                  <Navigate to="/login" replace />
                )
              }
            />
          </Routes>
        </div>
      </ConfigProvider>
    </div>
  );
}

export default App;
