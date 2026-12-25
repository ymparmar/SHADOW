import { $, $$, haptic } from "./core.js";
import { initTrade, openTradeCount } from "./trade.js";
import { frozenCount, initFreeze } from "./freeze.js";
import { initMoney } from "./money.js";
import { initProfile } from "./profile.js";

export function switchTab(tab) {
  $$(".tab-panel").forEach((panel) => panel.classList.toggle("active", panel.dataset.tab === tab));
  $$(".nav-btn").forEach((btn) => btn.classList.toggle("active", btn.dataset.tab === tab));
  haptic(12);
  if (tab === "chat") {
    const room = $("#roomStage");
    if (room?.classList.contains("active-mobile")) {
      window.dispatchEvent(new Event("resize"));
    }
  }
}

function updateBadges() {
  const trade = openTradeCount();
  const freeze = frozenCount();
  const tradeBadge = $("#badgeTrade");
  const freezeBadge = $("#badgeFreeze");
  tradeBadge.textContent = String(trade);
  freezeBadge.textContent = String(freeze);
  tradeBadge.classList.toggle("show", trade > 0);
  freezeBadge.classList.toggle("show", freeze > 0);
}

export function initSuperApp() {
  const saved = localStorage.getItem("shadow_theme_v5") || "midnight";
  document.documentElement.setAttribute("data-theme", saved);

  $$(".nav-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  $("#btnFocusDrawer")?.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopImmediatePropagation();
    switchTab("money");
  }, true);

  initTrade();
  initFreeze();
  initMoney();
  initProfile();
  updateBadges();
  window.addEventListener("shadow:badges", updateBadges);
}
