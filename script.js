const root = document.documentElement;
const themeToggle = document.getElementById("theme-toggle");
const themeLabel = themeToggle?.querySelector(".theme-label");
const themeIcon = themeToggle?.querySelector(".theme-icon");
const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");

function applyTheme(theme, persist = false) {
  root.dataset.theme = theme;
  if (themeToggle) {
    themeToggle.setAttribute(
      "aria-label",
      theme === "dark" ? "Switch to light theme" : "Switch to dark theme"
    );
    themeToggle.setAttribute("aria-pressed", theme === "dark" ? "true" : "false");
  }
  if (themeLabel) themeLabel.textContent = theme === "dark" ? "Light" : "Dark";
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

const sectionLinks = [...document.querySelectorAll(".sidebar-link")];

function setActiveLink(id) {
  sectionLinks.forEach((link) => {
    link.classList.toggle("active", link.getAttribute("href") === `#${id}`);
  });
}

if ("IntersectionObserver" in window) {
  const sections = [...document.querySelectorAll(".section")];
  const observer = new IntersectionObserver(
    (entries) => {
      const visible = entries
        .filter((entry) => entry.isIntersecting)
        .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
      const current =
        visible[0]?.target ||
        sections.find((section) => section.getBoundingClientRect().top > 0) ||
        sections[sections.length - 1];
      if (current) setActiveLink(current.id);
    },
    {
      rootMargin: "-15% 0px -65% 0px",
      threshold: [0, 0.1, 0.25, 0.5],
    }
  );
  sections.forEach((section) => observer.observe(section));
}

window.addEventListener("hashchange", () => {
  const id = window.location.hash.replace("#", "");
  if (id) setActiveLink(id);
});
