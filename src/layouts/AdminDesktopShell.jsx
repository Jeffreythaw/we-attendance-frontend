import React, { useState } from "react";
import AdminDashboard from "../screens/AdminDashboard";
import AdminEmployees from "../pages/AdminEmployees";
import AdminQuotations from "../screens/AdminQuotations";
import Payslips from "../screens/Payslips";
import { SettingsScreen } from "../screens/SettingsScreen";
import ScheduleCalendarTab from "../screens/ScheduleCalendarTab";
import SopLibrary from "../screens/SopLibrary";
import AppBackground from "./AppBackground";
import weWordmark from "../assets/WE_Eng.png";
import { useTheme } from "../theme/context";
import "./AdminDesktopShell.css";

export default function AdminDesktopShell({ user, logout }) {
  const [tab, setTab] = useState("dashboard");
  const { theme, toggleTheme } = useTheme();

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
            <img src={weWordmark} alt="WE Engineering" className="we-admin-brandMark" />
            <div className="we-admin-user">{user?.username} • {user?.role}</div>
          </div>

          <nav className="we-admin-tabs" aria-label="Admin navigation">
            <button type="button" className={`we-admin-tab ${tab === "dashboard" ? "is-active" : ""}`} onClick={() => setTab("dashboard")}>🧭 Dashboard</button>
            <button type="button" className={`we-admin-tab ${tab === "employees" ? "is-active" : ""}`} onClick={() => setTab("employees")}>👥 Employees</button>
            <button type="button" className={`we-admin-tab ${tab === "quotations" ? "is-active" : ""}`} onClick={() => setTab("quotations")}>🧾 Quotes</button>
            <button type="button" className={`we-admin-tab ${tab === "payslips" ? "is-active" : ""}`} onClick={() => setTab("payslips")}>💵 Payslips</button>
            <button type="button" className={`we-admin-tab ${tab === "calendar" ? "is-active" : ""}`} onClick={() => setTab("calendar")}>📅 Calendar</button>
            <button type="button" className={`we-admin-tab ${tab === "sop" ? "is-active" : ""}`} onClick={() => setTab("sop")}>📚 SOP Library</button>
            <button type="button" className={`we-admin-tab ${tab === "settings" ? "is-active" : ""}`} onClick={() => setTab("settings")}>⚙️ Settings</button>
          </nav>

          <div className="we-admin-actions">
            <button
              type="button"
              className="we-admin-themeSwitch"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            >
              {theme === "dark" ? "☀️ Light" : "🌙 Dark"}
            </button>
            <button type="button" className="we-admin-logout" onClick={logout}>🚪 Log out</button>
          </div>
        </aside>

        <div className="we-admin-content">
          {tab === "dashboard" && <AdminDashboard onAuthError={onAuthError} user={user} onNavigate={setTab} />}
          {tab === "employees" && <AdminEmployees onAuthError={onAuthError} />}
          {tab === "quotations" && <AdminQuotations onAuthError={onAuthError} />}
          {tab === "payslips" && <Payslips onAuthError={onAuthError} />}
          {tab === "calendar" && <ScheduleCalendarTab user={user} onAuthError={onAuthError} />}
          {tab === "sop" && <SopLibrary onAuthError={onAuthError} />}
          {tab === "settings" && <SettingsScreen user={user} onLogout={logout} isAdmin />}
        </div>
      </div>
    </div>
  );
}
