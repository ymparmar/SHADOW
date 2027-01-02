import { $, $$ } from "./core.js";

export const MORE_TABS = ["saved", "deals", "freeze", "money", "me", "pi", "profile", "news", "calendar", "games", "important", "jobs", "reminders", "notes"];
const LEARN_TABS = ["learn", "books", "listen", "articles", "videos", "ai"];

export function closeMoreSheet() {
  const more = $("#moreSheet");
  if (more) more.hidden = true;
  document.body.classList.remove("more-open");
}

export function currentTab() {
  return document.querySelector(".tab-panel.active")?.dataset.tab || "today";
}

export function syncNavActive(tab) {
  const learn = LEARN_TABS.includes(tab);
  const more = MORE_TABS.includes(tab);
  $$(".nav-btn").forEach((btn) => {
    if (btn.id === "btnMoreNav") btn.classList.toggle("active", more);
    else if (learn) btn.classList.toggle("active", btn.dataset.tab === "learn");
    else btn.classList.toggle("active", btn.dataset.tab === tab);
  });
}

export function applyTab(tab) {
  closeMoreSheet();
  $$(".tab-panel").forEach((panel) => panel.classList.toggle("active", panel.dataset.tab === tab));
  syncNavActive(tab);
}

export function openMoreSheet() {
  const more = $("#moreSheet");
  if (!more) return;
  more.hidden = false;
  document.body.classList.add("more-open");
  $$(".nav-btn").forEach((btn) => btn.classList.toggle("active", btn.id === "btnMoreNav"));
}

export function toggleMoreSheet() {
  const more = $("#moreSheet");
  if (!more) return;
  if (more.hidden) openMoreSheet();
  else {
    closeMoreSheet();
    syncNavActive(currentTab());
  }
}

function switchTab(tab) {
  applyTab(tab);
}

const historyStack = ["today"];
let lastBackAt = 0;
let ignoreHistory = false;

export function rememberTab(tab) {
  if (ignoreHistory || !tab) return;
  if (historyStack[historyStack.length - 1] !== tab) historyStack.push(tab);
  if (historyStack.length > 40) historyStack.shift();
}

function visible(node) {
  return node && !node.hidden && node.getAttribute("aria-hidden") !== "true";
}

export function closeTopOverlay() {
  const browser = $("#inAppBrowser");
  if (visible(browser)) {
    browser.hidden = true;
    return true;
  }
  const listenFull = $("#listenFull");
  if (visible(listenFull)) {
    listenFull.hidden = true;
    return true;
  }
  const reader = $("#bookReader");
  if (visible(reader)) {
    $("#btnReaderClose")?.click();
    return true;
  }
  const video = $("#videoStage");
  if (visible(video)) {
    video.hidden = true;
    video.innerHTML = "";
    return true;
  }
  const bookDetail = $("#bookDetail");
  if (visible(bookDetail)) {
    bookDetail.hidden = true;
    return true;
  }
  const more = $("#moreSheet");
  if (visible(more)) {
    closeMoreSheet();
    syncNavActive(currentTab());
    return true;
  }
  const overlays = [
    "#settingsModal",
    "#smartAlertsSheet",
    "#memoryDrawer",
    "#threadsSidebar",
    "#focusDrawer"
  ];
  for (const sel of overlays) {
    const node = $(sel);
    if (!node) continue;
    if (node.classList?.contains("open") || visible(node)) {
      node.classList?.remove("open");
      if ("hidden" in node) node.hidden = true;
      const backdrop = $("#drawerBackdrop");
      if (backdrop) backdrop.hidden = true;
      return true;
    }
  }
  const sheet = $$(".bottom-sheet, .modal-card").find((node) => visible(node));
  if (sheet) {
    sheet.hidden = true;
    const backdrop = $("#modalBackdrop");
    if (backdrop) backdrop.hidden = true;
    return true;
  }
  return false;
}

export function handleAppBack() {
  if (closeTopOverlay()) return "handled";
  if (historyStack.length > 1) {
    historyStack.pop();
    const prev = historyStack[historyStack.length - 1] || "today";
    ignoreHistory = true;
    switchTab(prev);
    window.dispatchEvent(new CustomEvent("shadow:tab", { detail: prev }));
    ignoreHistory = false;
    return "handled";
  }
  const now = Date.now();
  if (now - lastBackAt < 1800) return "exit";
  lastBackAt = now;
  window.dispatchEvent(new CustomEvent("shadow:toast", { detail: "Press back again to exit" }));
  return "handled";
}

export function initNavHistory() {
  window.addEventListener("shadow:tab", (event) => rememberTab(event.detail));
  window.ShadowBack = () => handleAppBack() === "handled";
  window.addEventListener("popstate", () => {
    handleAppBack();
  });
}
