import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ClockScreen } from "../screens/ClockScreen";
import { HistoryScreen } from "../screens/HistoryScreen";
import { SettingsScreen } from "../screens/SettingsScreen";
import ScheduleCalendarTab from "../screens/ScheduleCalendarTab";
import AppBackground from "./AppBackground";
import { Tabs } from "../components/Tabs";
import { Icon } from "../components/Icon";
import weLogo from "../assets/welogo.png";
import { useTheme } from "../theme/context";
import "./EmployeeMobileShell.css";

const SG_TZ = "Asia/Singapore";

function singaporeHour(date = new Date()) {
  const hourText = new Intl.DateTimeFormat("en-GB", {
    timeZone: SG_TZ,
    hour: "numeric",
    hour12: false,
  }).format(date);
  return Number(hourText);
}

function greetingForNow(date = new Date()) {
  const hour = singaporeHour(date);
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

const TAB_COPY = {
  clock: { title: (name) => `Welcome, ${name}`, description: "Check in when you start and check out before you leave." },
  schedule: { title: () => "My Plan", description: "Your assigned work and locations for the month." },
  leave: { title: () => "Leave", description: "Apply for leave and follow the approval status." },
  history: { title: () => "Attendance Logs", description: "Your sessions, on-time record and overtime." },
  settings: { title: () => "My Profile", description: "Account details and app preferences." },
};

function ConfirmSheet({ open, title, message, confirmLabel, onConfirm, onCancel }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === "Escape" && onCancel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onCancel]);

  if (!open) return null;
  return (
    <div className="we-m-sheetBackdrop" onClick={onCancel}>
      <div
        className="we-m-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="we-m-sheet-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="we-m-sheetTitle" id="we-m-sheet-title">{title}</div>
        <div className="we-m-sheetText">{message}</div>
        <div className="we-m-sheetActions">
          <button type="button" className="we-m-btn ghost" onClick={onCancel}>Cancel</button>
          <button type="button" className="we-m-btn danger" onClick={onConfirm} autoFocus>{confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}

function ProfilePanel({ user, onSignOut }) {
  const name = String(user?.username || "—");
  const rows = [
    { icon: "user", label: "Username", value: name },
    { icon: "briefcase", label: "Role", value: user?.role || "—" },
    { icon: "id", label: "Employee ID", value: user?.employeeId ?? "—" },
  ];

  return (
    <div className="we-m-stack">
      <section className="we-m-card">
        <div className="we-m-cardHead">
          <div className="we-m-cardTitle">Account</div>
          <div className="we-m-cardSub">Signed in on this device</div>
        </div>
        <div className="we-m-rows">
          {rows.map((r) => (
            <div key={r.label} className="we-m-row">
              <span className="we-m-rowIcon"><Icon name={r.icon} size={18} /></span>
              <span className="we-m-rowLabel">{r.label}</span>
              <span className="we-m-rowValue">{String(r.value)}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="we-m-card">
        <div className="we-m-cardHead">
          <div className="we-m-cardTitle">Preferences</div>
          <div className="we-m-cardSub">English ships first in v1</div>
        </div>
        <div className="we-m-row" aria-disabled="true">
          <span className="we-m-rowIcon"><Icon name="note" size={18} /></span>
          <span className="we-m-rowLabel">Language</span>
          <span className="we-m-rowValue">English</span>
        </div>
        <button type="button" className="we-m-row is-button" disabled title="Burmese toggle coming in a later release">
          <span className="we-m-rowIcon"><Icon name="note" size={18} /></span>
          <span className="we-m-rowLabel">Burmese</span>
          <span className="we-m-rowValue">Coming soon</span>
          <span className="we-m-switch" aria-hidden="true"><span /></span>
        </button>
      </section>

      <button type="button" className="we-m-btn danger block" onClick={onSignOut}>
        <Icon name="logout" size={18} /> Sign out
      </button>
      <div className="we-m-foot">
        Forgot your password? Ask your administrator to reset it.
      </div>
    </div>
  );
}

export default function EmployeeMobileShell({ user, logout }) {
  const [tab, setTab] = useState("clock");
  const { theme, setTheme } = useTheme();
  const [summaries, setSummaries] = useState({});
  const [confirmOut, setConfirmOut] = useState(false);

  function onAuthError() {
    alert("Session expired. Please login again.");
    logout();
  }

  // Each screen reports its own real numbers for the header cards.
  const reportSummary = useCallback((key, items) => {
    setSummaries((prev) => {
      const next = JSON.stringify(items || []);
      if (JSON.stringify(prev[key] || []) === next) return prev;
      return { ...prev, [key]: items || [] };
    });
  }, []);
  const onClockSummary = useCallback((items) => reportSummary("clock", items), [reportSummary]);
  const onScheduleSummary = useCallback((items) => reportSummary("schedule", items), [reportSummary]);
  const onLeaveSummary = useCallback((items) => reportSummary("leave", items), [reportSummary]);
  const onHistorySummary = useCallback((items) => reportSummary("history", items), [reportSummary]);
  const closeConfirm = useCallback(() => setConfirmOut(false), []);

  const tabs = [
    { key: "clock", label: "Home", icon: <Icon name="clock" /> },
    { key: "schedule", label: "Plan", icon: <Icon name="schedule" /> },
    { key: "leave", label: "Leave", icon: <Icon name="leave" /> },
    { key: "history", label: "Logs", icon: <Icon name="history" /> },
    { key: "settings", label: "Me", icon: <Icon name="user" /> },
  ];

  const userLabel = String(user?.username || "worker");
  const roleLabel = String(user?.role || "Worker");
  const avatarLabel = userLabel.slice(0, 1).toUpperCase() || "W";
  const copy = TAB_COPY[tab] || TAB_COPY.clock;

  const highlights = useMemo(() => {
    if (tab === "settings") {
      return [
        { label: "Role", value: roleLabel },
        { label: "Employee ID", value: user?.employeeId ?? "—" },
        { label: "Language", value: "English" },
      ];
    }
    return summaries[tab] || [];
  }, [roleLabel, summaries, tab, user?.employeeId]);

  const dateLabel = useMemo(
    () =>
      new Intl.DateTimeFormat("en-SG", {
        timeZone: SG_TZ,
        weekday: "short",
        day: "2-digit",
        month: "short",
      }).format(new Date()),
    [],
  );
  const greeting = useMemo(() => greetingForNow(), []);

  return (
    <div className="we-mobile-stage">
      <AppBackground />
      <div className="we-mobile-phone">
        <div className="we-mobile-shellMain">
          <header className="we-mobile-header">
            <div className="we-mobile-headerRow">
              <div className="we-mobile-brand">
                <div className="we-mobile-brandMarkWrap">
                  <img src={weLogo} alt="" className="we-mobile-brandMark" />
                </div>
                <div className="we-mobile-userMeta">
                  <div className="we-mobile-kicker">WE Attendance</div>
                  <div className="we-mobile-user">{userLabel}</div>
                </div>
              </div>

              <div className="we-mobile-actions">
                <button
                  type="button"
                  className="we-mobile-themeSwitch"
                  onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
                  aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
                >
                  <Icon name={theme === "dark" ? "sun" : "moon"} size={16} />
                </button>
                <button
                  type="button"
                  className="we-mobile-avatar"
                  onClick={() => setTab("settings")}
                  aria-label="Open my profile"
                >
                  {avatarLabel}
                </button>
              </div>
            </div>

            <div className="we-mobile-hero">
              <div className="we-mobile-heroEyebrow">{tab === "clock" ? `${greeting} · ${dateLabel}` : dateLabel}</div>
              <h1 className="we-mobile-heroTitle">{copy.title(userLabel)}</h1>
              <p className="we-mobile-heroSub">{copy.description}</p>
            </div>

            {highlights.length > 0 ? (
              <div className="we-mobile-highlightGrid">
                {highlights.map((item) => (
                  <div key={item.label} className={`we-mobile-highlightCard ${item.tone ? `is-${item.tone}` : ""}`}>
                    <div className="we-mobile-highlightLabel">{item.label}</div>
                    <div className="we-mobile-highlightValue">{String(item.value)}</div>
                  </div>
                ))}
              </div>
            ) : null}
          </header>

          <main className={`we-mobile-content is-${tab}`}>
            {tab === "clock" && <ClockScreen onAuthError={onAuthError} user={user} embedded onSummary={onClockSummary} />}
            {tab === "schedule" && (
              <ScheduleCalendarTab user={user} onAuthError={onAuthError} embedded onSummary={onScheduleSummary} />
            )}
            {tab === "leave" && (
              <SettingsScreen
                user={user}
                initialTab="leave"
                showAccountTab={false}
                showLeaveTab
                embedded
                onSummary={onLeaveSummary}
              />
            )}
            {tab === "history" && <HistoryScreen onAuthError={onAuthError} embedded onSummary={onHistorySummary} />}
            {tab === "settings" && (
              <ProfilePanel
                user={user}
                onSignOut={() => setConfirmOut(true)}
              />
            )}
          </main>
        </div>

        <Tabs tab={tab} setTab={setTab} items={tabs} variant="contained" />
      </div>

      <ConfirmSheet
        open={confirmOut}
        title="Sign out?"
        message="You will need your username and password to sign in again."
        confirmLabel="Sign out"
        onConfirm={logout}
        onCancel={closeConfirm}
      />
    </div>
  );
}
