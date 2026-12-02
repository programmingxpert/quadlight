import React, { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

const key = "quadlight.theme";
const systemTheme = window.matchMedia("(prefers-color-scheme: dark)");

function storedChoice() {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export default function ThemeSwitch() {
  const [theme, setTheme] = useState(document.documentElement.dataset.theme);
  function apply(value) {
    const resolved =
      value === "light" || value === "dark"
        ? value
        : systemTheme.matches
          ? "dark"
          : "light";
    document.documentElement.dataset.theme = resolved;
    document.querySelector('meta[name="theme-color"]').content =
      resolved === "dark" ? "#14191f" : "#e6edf0";
    setTheme(resolved);
  }

  const [choice, setChoice] = useState(storedChoice);
  useEffect(() => {
    apply(choice);
    const onSystemChange = () => apply(choice);
    const onStorage = (event) => {
      if (
        event.storageArea === localStorage &&
        (event.key === key || event.key === null)
      )
        setChoice(storedChoice());
    };
    systemTheme.addEventListener("change", onSystemChange);
    window.addEventListener("storage", onStorage);
    return () => {
      systemTheme.removeEventListener("change", onSystemChange);
      window.removeEventListener("storage", onStorage);
    };
  }, [choice]);

  const dark = theme === "dark";
  return (
    <button
      className="themeSwitch"
      type="button"
      role="switch"
      aria-label="Dark mode"
      aria-checked={dark}
      title={dark ? "Switch to light mode" : "Switch to dark mode"}
      onClick={() => {
        const next = dark ? "light" : "dark";
        apply(next);
        setChoice(next);
        try {
          localStorage.setItem(key, next);
        } catch {
          /* keep the choice in this tab */
        }
      }}
    >
      <Sun size={15} aria-hidden="true" />
      <Moon size={15} aria-hidden="true" />
    </button>
  );
}
