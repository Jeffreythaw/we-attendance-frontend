import React, { useState } from "react";
import { SettingsScreen } from "../screens/SettingsScreen";
import { ClockScreen } from "../screens/ClockScreen";
import { HistoryScreen } from "../screens/HistoryScreen";
import AppBackground from "./AppBackground";
import ThemeModeSwitch from "../components/ThemeModeSwitch";
import { Icon } from "../components/Icon";
import weWordmark from "../assets/WE_Eng.png";
import { useTheme } from "../theme/context";
import "./AdminDesktopShell.css";

export default function SupervisorDesktopShell({ user, logout }) {
  const [tab, setTab] = useState("clock");
  const { theme, setTheme } = useTheme();

  function onAuthError() {
    alert("Session expired. Please login again.");
    logout();
  }

  return (
    <div className="we-admin-shell">
      <AppBackground />
      <div className="we-admin-shellWrap">
        <aside className="we-admin-top">
          <div className="we-admin-brand">
            <div className="we-admin-brandRow">
              <img src={weWordmark} alt="WE Engineering" className="we-admin-brandMark" />
              <ThemeModeSwitch theme={theme} setTheme={setTheme} />
            </div>
            <div className="we-admin-user">
              <span className="we-admin-userName">{user?.username}</span>
              <span className="we-admin-userRole">{user?.role}</span>
            </div>
          </div>

          <nav className="we-admin-tabs" aria-label="Main navigation">
            <button
              type="button"
              className={`we-admin-tab ${tab === "clock" ? "is-active" : ""}`}
              onClick={() => setTab("clock")}
            >
              Clock
            </button>
            <button
              type="button"
              className={`we-admin-tab ${tab === "history" ? "is-active" : ""}`}
              onClick={() => setTab("history")}
            >
              History
            </button>
            <button
              type="button"
              className={`we-admin-tab ${tab === "settings" ? "is-active" : ""}`}
              onClick={() => setTab("settings")}
            >
              Settings
            </button>
          </nav>

          <div className="we-admin-actions">
            <button type="button" className="we-admin-logout" onClick={logout}>
              <Icon name="logout" size={16} />
              <span>Log out</span>
            </button>
          </div>
        </aside>

        <div className="we-admin-content">
          {tab === "clock" && <ClockScreen onAuthError={onAuthError} user={user} />}
          {tab === "history" && <HistoryScreen onAuthError={onAuthError} />}
          {tab === "settings" && <SettingsScreen user={user} onLogout={logout} />}
        </div>
      </div>
    </div>
  );
}
