const KEY = "shadow_appearance_v80";

export function appearancePref() {
  return localStorage.getItem(KEY) || "system";
}

export function resolvedAppearance(pref = appearancePref()) {
  if (pref === "light" || pref === "dark" || pref === "amoled") return pref;
  return window.matchMedia?.("(prefers-color-scheme: light)")?.matches ? "light" : "dark";
}

export function applyAppearance(pref = appearancePref(), { animate = false } = {}) {
  const resolved = resolvedAppearance(pref);
  const root = document.documentElement;
  if (animate) root.classList.add("theme-animate");
  root.setAttribute("data-appearance", resolved);
  root.setAttribute("data-appearance-pref", pref);
  root.style.colorScheme = resolved === "light" ? "light" : "dark";
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", resolved === "light" ? "#f4f6fb" : resolved === "amoled" ? "#000000" : "#07090f");
  if (animate) {
    window.setTimeout(() => root.classList.remove("theme-animate"), 280);
  }
  window.dispatchEvent(new CustomEvent("shadow:appearance", { detail: resolved }));
  return resolved;
}

export function setAppearancePref(pref) {
  localStorage.setItem(KEY, pref);
  return applyAppearance(pref, { animate: true });
}

export function initTheme() {
  applyAppearance();
  window.matchMedia?.("(prefers-color-scheme: light)")?.addEventListener?.("change", () => {
    if (appearancePref() === "system") applyAppearance("system", { animate: true });
  });
  const pick = document.querySelector("#appearancePick");
  if (pick) {
    pick.value = appearancePref();
    pick.addEventListener("change", (event) => setAppearancePref(event.target.value));
  }
  document.querySelector("#btnThemeToggle")?.addEventListener("click", () => {
    const order = ["light", "dark", "amoled"];
    const current = resolvedAppearance();
    const next = order[(order.indexOf(current) + 1) % order.length];
    setAppearancePref(next);
    if (pick) pick.value = next;
  });
}
