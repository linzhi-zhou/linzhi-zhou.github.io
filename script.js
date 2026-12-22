const root = document.documentElement;
const themeToggle = document.getElementById("theme-toggle");
const themeLabel = themeToggle?.querySelector(".theme-label");
const themeIcon = themeToggle?.querySelector(".theme-icon");
const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
const isChinese = root.lang.toLowerCase().startsWith("zh");
const themeLabels = isChinese
  ? { toLight: "切换到浅色主题", toDark: "切换到深色主题", light: "浅色", dark: "深色" }
  : { toLight: "Switch to light theme", toDark: "Switch to dark theme", light: "Light", dark: "Dark" };

function applyTheme(theme, persist = false) {
  root.dataset.theme = theme;
  if (themeToggle) {
    themeToggle.setAttribute(
      "aria-label",
      theme === "dark" ? themeLabels.toLight : themeLabels.toDark
    );
    themeToggle.setAttribute("aria-pressed", theme === "dark" ? "true" : "false");
  }
  if (themeLabel) themeLabel.textContent = theme === "dark" ? themeLabels.light : themeLabels.dark;
  if (themeIcon) themeIcon.textContent = theme === "dark" ? "☀" : "☾";
  if (persist) {
    try {
      localStorage.setItem("color-theme", theme);
    } catch {
      // The page still works when storage is unavailable.
    }
  }
}

function initialTheme() {
  let saved = null;
  try {
    saved = localStorage.getItem("color-theme");
  } catch {
    saved = null;
  }
  if (saved === "dark" || saved === "light") return saved;
  return mediaQuery.matches ? "dark" : "light";
}

applyTheme(initialTheme());

themeToggle?.addEventListener("click", () => {
  const nextTheme = root.dataset.theme === "dark" ? "light" : "dark";
  applyTheme(nextTheme, true);
});

mediaQuery.addEventListener?.("change", (event) => {
  let saved = null;
  try {
    saved = localStorage.getItem("color-theme");
  } catch {
    saved = null;
  }
  if (!saved) applyTheme(event.matches ? "dark" : "light");
});
