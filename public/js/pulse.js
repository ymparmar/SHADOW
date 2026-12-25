import { $, $$ } from "./core.js";
import { frozenCount } from "./freeze.js";
import { getMoneyPulse } from "./money.js";
import { getTradePulse } from "./trade.js";

function jumpTab(tab) {
  $$(".tab-panel").forEach((panel) => panel.classList.toggle("active", panel.dataset.tab === tab));
  $$(".nav-btn").forEach((btn) => btn.classList.toggle("active", btn.dataset.tab === tab));
}

export function renderPulse() {
  const trade = getTradePulse();
  const money = getMoneyPulse();
  const pnl = (trade.dayPnl || 0) + (trade.unrealized || 0);
  $("#pulsePnl").textContent = `${pnl >= 0 ? "+" : ""}${pnl.toFixed(2)}`;
  $("#pulsePnl").className = pnl >= 0 ? "up" : "down";
  $("#pulseCash").textContent = `₹${Number(money.net || 0).toFixed(0)}`;
  $("#pulseFreeze").textContent = String(frozenCount());
  $("#pulseStreak").textContent = `${money.streak || 0}d`;
}

export function initPulse() {
  renderPulse();
  window.addEventListener("shadow:pulse", renderPulse);
  window.addEventListener("shadow:badges", renderPulse);
  document.querySelectorAll("[data-jump]").forEach((btn) => {
    btn.addEventListener("click", () => jumpTab(btn.dataset.jump));
  });
  setInterval(renderPulse, 20000);
}
