import React from "react";
import { Icon } from "./Icon";

/**
 * Compact track switch for light/dark — appearance only.
 */
export default function ThemeModeSwitch({ theme, setTheme, className = "" }) {
  const isDark = theme === "dark";

  return (
    <button
      type="button"
      className={`we-themeTrack ${isDark ? "is-dark" : "is-light"} ${className}`.trim()}
      role="switch"
      aria-checked={isDark}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      onClick={() => setTheme(isDark ? "light" : "dark")}
    >
      <span className="we-themeTrack-rail" aria-hidden="true">
        <Icon name="sun" size={12} className="we-themeTrack-icon we-themeTrack-sun" />
        <Icon name="moon" size={12} className="we-themeTrack-icon we-themeTrack-moon" />
      </span>
      <span className="we-themeTrack-thumb" aria-hidden="true" />
    </button>
  );
}
