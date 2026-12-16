import React, { useEffect, useMemo, useState } from "react";
import { ThemeContext } from "./context";

const STORAGE_KEY = "we-theme";

/**
 * v1 ships light mode only (WE_Attendance_Policies §7).
 * Dark class is forced off; toggle is a no-op kept for call-site compatibility.
 */
function detectInitialTheme() {
  return "light";
}

export default function ThemeProvider({ children }) {
  const [theme] = useState(detectInitialTheme);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, "light");
    } catch {
      // ignore storage issues
    }

    const root = document.documentElement;
    root.dataset.theme = "light";
    root.classList.remove("theme-light", "theme-dark");
    root.classList.add("theme-light");
  }, [theme]);

  const value = useMemo(
    () => ({
      theme: "light",
      setTheme: () => {},
      toggleTheme: () => {},
    }),
    []
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
