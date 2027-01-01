import { $, $$ } from "./core.js";
import { frozenCount } from "./freeze.js";
import { getMoneyPulse } from "./money.js";
import { getTradePulse } from "./trade.js";
import { pulseLabel } from "./presence.js";

function jumpTab(tab) {
  $$(".tab-panel").forEach((panel) => panel.classList.toggle("active", panel.dataset.tab === tab));
  $$(".nav-btn").forEach((btn) => btn.classList.toggle("active", btn.dataset.tab === tab));
}

export function renderPulse() {
  const trade = getTradePulse();
  const money = getMoneyPulse();
  const pnl = (trade.dayPnl || 0) + (trade.unrealized || 0);
  const next = `${pnl >= 0 ? "+" : ""}${pnl.toFixed(2)}`;
  if ($("#pulsePnl").textContent !== next && $("#pulsePnl").textContent !== "—") {
    $("#pulsePnl").classList.remove("pnl-flash");
    void $("#pulsePnl").offsetWidth;
    $("#pulsePnl").classList.add("pnl-flash");
  }
  $("#pulsePnl").textContent = pulseLabel("pnl", pnl);
  $("#pulsePnl").classList.toggle("up", pnl > 0);
  $("#pulsePnl").classList.toggle("down", pnl < 0);
  $("#pulseCash").textContent = pulseLabel("cash", money.net || 0);
  $("#pulseFreeze").textContent = pulseLabel("freeze", frozenCount());
  $("#pulseStreak").textContent = pulseLabel("streak", money.streak || 0);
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
