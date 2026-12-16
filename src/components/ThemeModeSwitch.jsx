import React from "react";
import { Icon } from "./Icon";

/**
 * Segmented light/dark control — appearance only; uses ThemeProvider setTheme.
 */
export default function ThemeModeSwitch({ theme, setTheme, className = "" }) {
  return (
    <div className={`we-themeMode ${className}`.trim()} role="group" aria-label="Colour mode">
      <button
        type="button"
        className={`we-themeMode-btn ${theme === "light" ? "is-active" : ""}`}
        aria-pressed={theme === "light"}
        onClick={() => setTheme("light")}
      >
        <Icon name="sun" size={15} />
        <span>Light</span>
      </button>
      <button
        type="button"
        className={`we-themeMode-btn ${theme === "dark" ? "is-active" : ""}`}
        aria-pressed={theme === "dark"}
        onClick={() => setTheme("dark")}
      >
        <Icon name="moon" size={15} />
        <span>Dark</span>
      </button>
    </div>
  );
}
