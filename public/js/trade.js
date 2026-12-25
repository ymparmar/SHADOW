import { $, $$, COINS, escapeHtml, haptic, loadJson, playChime, saveJson, toast, webNotify } from "./core.js";
import { fetchLivePrices } from "./market.js";
import { pingAlert } from "./alerts.js";

const STATE_KEY = "shadow_trade_v5";
const ALERT_KEY = "shadow_price_alerts_v5";

const defaultState = () => ({
  currency: "usd",
  auto: false,
  pair: "BTCUSDT",
  strategy: "momentum",
  size: 100,
  tp: 1.2,
  sl: 0.8,
  dailyMaxLoss: 50,
  dailyTarget: 40,
  cash: 1000,
  realized: 0,
  wins: 0,
  losses: 0,
  dayKey: new Date().toISOString().slice(0, 10),
  dayPnl: 0,
  halted: false,
  positions: [],
  history: [],
  lastPrices: {},
  ticks: {}
});

let market = null;
let timer = null;
let state = { ...defaultState(), ...loadJson(STATE_KEY, {}) };

function persist() {
  saveJson(STATE_KEY, state);
  window.dispatchEvent(new CustomEvent("shadow:badges"));
}

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function resetDayIfNeeded() {
  if (state.dayKey !== todayKey()) {
    state.dayKey = todayKey();
    state.dayPnl = 0;
    state.halted = false;
  }
}

function priceOf(symbol) {
  const coin = market?.coins?.find((c) => c.symbol === symbol);
  return coin ? Number(coin.priceUsd) : Number(state.lastPrices[symbol] || 0);
}

function fmt(n, currency = state.currency) {
  const value = Number(n) || 0;
  if (currency === "inr") {
    return "₹" + (value * (market?.usdInr || 83.5)).toLocaleString("en-IN", { maximumFractionDigits: 2 });
  }
  return "$" + value.toLocaleString("en-US", { maximumFractionDigits: value >= 100 ? 2 : 4 });
}

function unrealized() {
  return state.positions.reduce((sum, pos) => {
    const px = priceOf(pos.symbol);
    const dir = pos.side === "buy" ? 1 : -1;
    return sum + (px - pos.entry) * pos.qty * dir;
  }, 0);
}

function winRate() {
  const total = state.wins + state.losses;
  return total ? Math.round((state.wins / total) * 100) : 0;
}

function pushHistory(entry) {
  state.history.unshift({ ...entry, at: new Date().toISOString() });
  state.history = state.history.slice(0, 80);
}

async function notifyTrade(text) {
  playChime("success");
  haptic(24);
  webNotify("SHADOW Trade", text, "shadow-trade");
  await pingAlert(`SHADOW Trade\n${text}`);
}

function openPosition(side, reason = "manual") {
  resetDayIfNeeded();
  if (state.halted) {
    toast("Auto-trade halted by daily PnL guard.");
    return;
  }
  const symbol = state.pair;
  const px = priceOf(symbol);
  if (!px) {
    toast("Waiting for a live price.");
    return;
  }
  if (state.positions.some((p) => p.symbol === symbol)) {
    toast("Close the open position on this pair first.");
    return;
  }
  const notional = Math.min(Number(state.size) || 100, state.cash);
  if (notional < 10) {
    toast("Paper balance is too low.");
    return;
  }
  const qty = notional / px;
  state.cash -= notional;
  state.positions.push({
    id: `pos_${Date.now()}`,
    symbol,
    side,
    qty,
    entry: px,
    notional,
    tp: Number(state.tp) || 1.2,
    sl: Number(state.sl) || 0.8,
    reason
  });
  persist();
  renderTrade();
  notifyTrade(`${side.toUpperCase()} ${symbol} @ ${px.toFixed(2)} · ${reason}`);
}

function closePosition(pos, reason = "manual") {
  const px = priceOf(pos.symbol) || pos.entry;
  const dir = pos.side === "buy" ? 1 : -1;
  const pnl = (px - pos.entry) * pos.qty * dir;
  state.cash += pos.notional + pnl;
  state.realized += pnl;
  state.dayPnl += pnl;
  if (pnl >= 0) state.wins += 1;
  else state.losses += 1;
  state.positions = state.positions.filter((p) => p.id !== pos.id);
  pushHistory({ symbol: pos.symbol, side: pos.side, entry: pos.entry, exit: px, pnl, reason });
  if (state.dayPnl <= -Math.abs(state.dailyMaxLoss) || state.dayPnl >= Math.abs(state.dailyTarget)) {
    state.halted = true;
    state.auto = false;
    pingAlert(`SHADOW daily guard hit. Day PnL ${state.dayPnl.toFixed(2)} USDT.`);
  }
  persist();
  renderTrade();
  notifyTrade(`${reason.toUpperCase()} ${pos.symbol} PnL ${pnl.toFixed(2)} USDT`);
}

function managePositions() {
  for (const pos of [...state.positions]) {
    const px = priceOf(pos.symbol);
    if (!px) continue;
    const move = ((px - pos.entry) / pos.entry) * 100 * (pos.side === "buy" ? 1 : -1);
    if (move >= pos.tp) closePosition(pos, "tp");
    else if (move <= -pos.sl) closePosition(pos, "sl");
  }
}

function runStrategy() {
  if (!state.auto || state.halted) return;
  const symbol = state.pair;
  const px = priceOf(symbol);
  if (!px) return;
  const ticks = state.ticks[symbol] || [];
  ticks.push(px);
  state.ticks[symbol] = ticks.slice(-8);
  if (state.positions.some((p) => p.symbol === symbol) || ticks.length < 4) return;
  const first = ticks[0];
  const change = ((px - first) / first) * 100;
  if (state.strategy === "momentum" && change >= 0.12) openPosition("buy", "momentum");
  if (state.strategy === "dip" && change <= -0.18) openPosition("buy", "dip");
  if (state.strategy === "grid") {
    if (change <= -0.1) openPosition("buy", "grid");
    else if (change >= 0.1) openPosition("sell", "grid");
  }
}

function checkAlerts() {
  const alerts = loadJson(ALERT_KEY, []);
  let dirty = false;
  for (const alert of alerts) {
    if (alert.hit) continue;
    const px = priceOf(alert.symbol);
    if (!px) continue;
    const hit = alert.dir === "above" ? px >= alert.price : px <= alert.price;
    if (!hit) continue;
    alert.hit = true;
    dirty = true;
    const text = `${alert.symbol} hit ${alert.dir} ${alert.price} (now ${px})`;
    playChime();
    haptic(40);
    webNotify("SHADOW Price Alert", text, alert.id);
    pingAlert(`SHADOW Price Alert\n${text}`);
    toast(text);
  }
  if (dirty) saveJson(ALERT_KEY, alerts);
}

function renderTrade() {
  const coinList = $("#coinList");
  if (!coinList) return;
  coinList.innerHTML = (market?.coins || []).map((c) => `
    <div class="coin-row">
      <div><strong>${escapeHtml(c.base)}</strong><div class="muted">${c.symbol}</div></div>
      <div class="spark" style="text-align:right">
        <div>${fmt(c.priceUsd)}</div>
        <div class="${c.changePct >= 0 ? "up" : "down"}">${c.changePct >= 0 ? "+" : ""}${Number(c.changePct).toFixed(2)}%</div>
      </div>
    </div>
  `).join("") || '<p class="muted">No prices yet.</p>';

  $("#marketMeta").textContent = market
    ? `${market.source} · USD/INR ${Number(market.usdInr).toFixed(2)} · ${new Date(market.updatedAt).toLocaleTimeString()}`
    : "Fetching live prices…";

  $("#pnlStats").innerHTML = `
    <div class="stat"><small>PAPER CASH</small><strong>${fmt(state.cash)}</strong></div>
    <div class="stat"><small>REALIZED</small><strong class="${state.realized >= 0 ? "up" : "down"}">${state.realized.toFixed(2)}</strong></div>
    <div class="stat"><small>UNREALIZED</small><strong class="${unrealized() >= 0 ? "up" : "down"}">${unrealized().toFixed(2)}</strong></div>
    <div class="stat"><small>WIN RATE</small><strong>${winRate()}%</strong></div>
    <div class="stat"><small>DAY PNL</small><strong>${state.dayPnl.toFixed(2)}</strong></div>
    <div class="stat"><small>OPEN</small><strong>${state.positions.length}</strong></div>
  `;

  $("#openPositions").innerHTML = state.positions.map((p) => `
    <div class="trade-row">
      <div><strong>${p.side.toUpperCase()} ${p.symbol}</strong><div class="muted">Entry ${p.entry.toFixed(2)} · TP ${p.tp}% · SL ${p.sl}%</div></div>
      <div>${fmt(priceOf(p.symbol))}</div>
    </div>
  `).join("") || '<p class="muted">No open positions.</p>';

  $("#tradeHistory").innerHTML = state.history.slice(0, 12).map((h) => `
    <div class="trade-row">
      <div><strong>${h.side.toUpperCase()} ${h.symbol}</strong><div class="muted">${h.reason} · ${new Date(h.at).toLocaleTimeString()}</div></div>
      <div class="${h.pnl >= 0 ? "up" : "down"}">${h.pnl.toFixed(2)}</div>
    </div>
  `).join("") || '<p class="muted">No trades yet.</p>';

  const alerts = loadJson(ALERT_KEY, []);
  $("#alertList").innerHTML = alerts.map((a) => `
    <div class="alert-row">
      <div>${a.symbol} ${a.dir} ${a.price} ${a.hit ? "· HIT" : ""}</div>
      <button class="ghost-btn small" data-del-alert="${a.id}">Remove</button>
    </div>
  `).join("") || '<p class="muted">No price alerts.</p>';

  $("#autoTradeToggle").classList.toggle("on", state.auto);
  $("#autoTradeToggle").setAttribute("aria-pressed", String(state.auto));
}

async function refreshMarket() {
  try {
    market = await fetchLivePrices();
    for (const coin of market.coins) state.lastPrices[coin.symbol] = coin.priceUsd;
    managePositions();
    runStrategy();
    checkAlerts();
    persist();
    renderTrade();
  } catch (err) {
    $("#marketMeta").textContent = err.message || "Price feed unavailable";
  }
}

export function openTradeCount() {
  return state.positions.length;
}

export function initTrade() {
  const pairSelects = [$("#tradePair"), $("#alertCoin")];
  pairSelects.forEach((sel) => {
    if (!sel) return;
    sel.innerHTML = COINS.map((s) => `<option value="${s}">${s}</option>`).join("");
  });
  $("#tradePair").value = state.pair;
  $("#tradeStrategy").value = state.strategy;
  $("#tradeSize").value = state.size;
  $("#tradeTp").value = state.tp;
  $("#tradeSl").value = state.sl;
  $("#dailyMaxLoss").value = state.dailyMaxLoss;
  $("#dailyTarget").value = state.dailyTarget;

  const syncForm = () => {
    state.pair = $("#tradePair").value;
    state.strategy = $("#tradeStrategy").value;
    state.size = Number($("#tradeSize").value) || 100;
    state.tp = Number($("#tradeTp").value) || 1.2;
    state.sl = Number($("#tradeSl").value) || 0.8;
    state.dailyMaxLoss = Number($("#dailyMaxLoss").value) || 50;
    state.dailyTarget = Number($("#dailyTarget").value) || 40;
    persist();
  };
  ["tradePair", "tradeStrategy", "tradeSize", "tradeTp", "tradeSl", "dailyMaxLoss", "dailyTarget"].forEach((id) => {
    $("#" + id)?.addEventListener("change", syncForm);
  });

  $("#btnUsd").addEventListener("click", () => {
    state.currency = "usd";
    $("#btnUsd").classList.add("active");
    $("#btnInr").classList.remove("active");
    persist();
    renderTrade();
  });
  $("#btnInr").addEventListener("click", () => {
    state.currency = "inr";
    $("#btnInr").classList.add("active");
    $("#btnUsd").classList.remove("active");
    persist();
    renderTrade();
  });
  $("#autoTradeToggle").addEventListener("click", () => {
    state.auto = !state.auto;
    if (state.auto) state.halted = false;
    persist();
    renderTrade();
    toast(state.auto ? "Auto-trade ON · paper mode" : "Auto-trade OFF");
    haptic();
  });
  $("#btnQuickBuy").addEventListener("click", () => openPosition("buy", "quick-buy"));
  $("#btnQuickSell").addEventListener("click", () => openPosition("sell", "quick-sell"));
  $("#btnClosePos").addEventListener("click", () => {
    const pos = state.positions.find((p) => p.symbol === state.pair) || state.positions[0];
    if (!pos) return toast("No open position.");
    closePosition(pos, "manual-close");
  });
  $("#btnAddAlert").addEventListener("click", () => {
    const price = Number($("#alertPrice").value);
    if (!price) return toast("Enter a target price.");
    const alerts = loadJson(ALERT_KEY, []);
    alerts.unshift({
      id: `al_${Date.now()}`,
      symbol: $("#alertCoin").value,
      dir: $("#alertDir").value,
      price,
      hit: false
    });
    saveJson(ALERT_KEY, alerts);
    renderTrade();
    toast("Price alert armed.");
  });
  $("#alertList").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-del-alert]");
    if (!btn) return;
    saveJson(ALERT_KEY, loadJson(ALERT_KEY, []).filter((a) => a.id !== btn.dataset.delAlert));
    renderTrade();
  });
  $("#btnPayAlert").addEventListener("click", async () => {
    const text = "SHADOW: Request payment / add funds for the trading desk.";
    await pingAlert(text, { whatsapp: true });
    toast("Payment request prepared.");
  });

  renderTrade();
  refreshMarket();
  timer = setInterval(refreshMarket, 12000);
}

export function getTradeState() {
  return state;
}
