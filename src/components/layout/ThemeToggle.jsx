import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { useLocale } from "../../context/LocaleContext.tsx";
import "./ThemeToggle.css";

/* Two themes (Ahmed 2026-12-18): creamy light / black dark, identity
   otherwise fixed. Default = visitor device (prefers-color-scheme,
   applied pre-paint in index.html); toggling persists the choice and
   stops following the device. Clearing site data returns to device. */
function currentTheme() {
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}
export function ThemeToggle() {
  const { locale } = useLocale();
  const [theme, setTheme] = useState(currentTheme);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const onChange = () => {
      let saved = null;
      try { saved = localStorage.getItem("harraz-theme"); } catch { /* private mode */ }
      if (saved !== "light" && saved !== "dark") {
        const next = mq.matches ? "light" : "dark";
        document.documentElement.dataset.theme = next;
        document.documentElement.style.colorScheme = next;
        setTheme(next);
      }
    };
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);
  const toggle = () => {
    const next = theme === "light" ? "dark" : "light";
    document.documentElement.dataset.theme = next;
    document.documentElement.style.colorScheme = next;
    try { localStorage.setItem("harraz-theme", next); } catch { /* private mode */ }
    setTheme(next);
  };
  const label = theme === "light"
    ? (locale === "ar" ? "التبديل إلى الثيم الأسود" : "Switch to black theme")
    : (locale === "ar" ? "التبديل إلى الثيم الكريمي" : "Switch to creamy theme");
  return (
    <button type="button" className="theme-toggle" onClick={toggle} aria-label={label} aria-pressed={theme === "light"} title={label}>
      {theme === "light" ? <Moon size={16} aria-hidden="true" /> : <Sun size={16} aria-hidden="true" />}
    </button>
  );
}
