import { $, $$ } from "./core.js";
import { initTrade, openTradeCount } from "./trade.js";
import { frozenCount, initFreeze } from "./freeze.js";
import { initMoney } from "./money.js";
import { initProfile } from "./profile.js";
import { initPulse } from "./pulse.js";
import { initSheets } from "./sheets.js";
import { initDeals } from "./deals.js";
import { initAiFeed } from "./ai-feed.js";
import { initMe } from "./me.js";
import { initSmartAlerts } from "./smart-alerts.js";
import { initUpdater } from "./updater.js";
import { initSavedLibrary, captureSharedLink } from "./saved-library.js";
import { initToday } from "./today.js";
import { initGames } from "./games/feed.js";
import { initBooks } from "./books.js";
import { initListen } from "./listen.js";
import { initArticles } from "./articles.js";
import { initVideos } from "./videos.js";
import { initLearn } from "./learn.js";
import { initDaily } from "./daily.js";
import { initTheme } from "./theme.js";
import { hydrateIcons } from "./icons.js";
import { initNavHistory } from "./nav.js";
import { initInAppBrowser } from "./browser.js";

export function switchTab(tab) {
  $$(".tab-panel").forEach((panel) => panel.classList.toggle("active", panel.dataset.tab === tab));
  $$(".nav-btn").forEach((btn) => btn.classList.toggle("active", btn.dataset.tab === tab));
  $("#btnMoreNav")?.classList.toggle("active", ["saved", "deals", "freeze", "money", "me", "profile", "news", "calendar", "games", "important", "reminders", "notes"].includes(tab));
  if (["learn", "books", "listen", "articles", "videos", "ai"].includes(tab)) {
    $$(".nav-btn").forEach((btn) => btn.classList.toggle("active", btn.dataset.tab === "learn"));
  }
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
  initTheme();
  hydrateIcons();
  initNavHistory();
  initInAppBrowser();
  window.addEventListener("shadow:toast", (event) => {
    const toast = document.querySelector("#toast");
    if (!toast) return;
    toast.textContent = event.detail;
    toast.hidden = false;
  });

  $$(".nav-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!btn.dataset.tab) return;
      switchTab(btn.dataset.tab);
      window.dispatchEvent(new CustomEvent("shadow:tab", { detail: btn.dataset.tab }));
    });
  });

  $("#btnFocusDrawer")?.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopImmediatePropagation();
    switchTab("money");
  }, true);

  initSheets();
  initTrade();
  initFreeze();
  initMoney();
  initDeals();
  initAiFeed();
  initMe();
  initSmartAlerts();
  initSavedLibrary();
  initToday();
  initGames();
  initBooks();
  initListen();
  initArticles();
  initVideos();
  initLearn();
  initDaily();
  window.ShadowCaptureSavedLink = captureSharedLink;
  initProfile();
  initPulse();
  initUpdater();
  updateBadges();
  window.addEventListener("shadow:badges", updateBadges);
}
