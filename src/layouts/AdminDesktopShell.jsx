import React, { useState } from "react";
import AdminDashboard from "../screens/AdminDashboard";
import AdminEmployees from "../pages/AdminEmployees";
import AdminQuotations from "../screens/AdminQuotations";
import Payslips from "../screens/Payslips";
import { SettingsScreen } from "../screens/SettingsScreen";
import ScheduleCalendarTab from "../screens/ScheduleCalendarTab";
import SopLibrary from "../screens/SopLibrary";
import AppBackground from "./AppBackground";
import ThemeModeSwitch from "../components/ThemeModeSwitch";
import { Icon } from "../components/Icon";
import weWordmark from "../assets/WE_Eng.png";
import { useTheme } from "../theme/context";
import "./AdminDesktopShell.css";

const NAV = [
  { id: "dashboard", label: "Dashboard" },
  { id: "employees", label: "Employees" },
  { id: "quotations", label: "Quotes" },
  { id: "payslips", label: "Payslips" },
  { id: "calendar", label: "Calendar" },
  { id: "sop", label: "SOP Library" },
  { id: "settings", label: "Settings" },
];

export default function AdminDesktopShell({ user, logout }) {
  const [tab, setTab] = useState("dashboard");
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

          <nav className="we-admin-tabs" aria-label="Admin navigation">
            {NAV.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`we-admin-tab ${tab === item.id ? "is-active" : ""}`}
                onClick={() => setTab(item.id)}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="we-admin-actions">
            <button type="button" className="we-admin-logout" onClick={logout}>
              <Icon name="logout" size={16} />
              <span>Log out</span>
            </button>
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
