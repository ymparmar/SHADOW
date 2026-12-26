import { $, COINS, escapeHtml, haptic, loadJson, playChime, saveJson, toast, webNotify } from "./core.js";
import { fetchKlines, fetchLivePrices } from "./market.js";
import { pingAlert } from "./alerts.js";
import { closeSheets, openSheet } from "./sheets.js";

const STATE_KEY = "shadow_trade_v6";
const ALERT_KEY = "shadow_price_alerts_v6";
const EX_KEY = "shadow_exchange_v6";

const defaultState = () => ({
  currency: "usd",
  auto: false,
  pair: "BTCUSDT",
  strategy: "momentum",
  size: 100,
  tp: 1.2,
  sl: 0.8,
  trail: 0.6,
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
let chartSymbol = "BTCUSDT";
let state = { ...defaultState(), ...loadJson(STATE_KEY, loadJson("shadow_trade_v5", {})) };

function persist() {
  saveJson(STATE_KEY, state);
  window.dispatchEvent(new CustomEvent("shadow:badges"));
  window.dispatchEvent(new CustomEvent("shadow:pulse"));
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

function exchangeReady() {
  const ex = loadJson(EX_KEY, loadJson("shadow_exchange_v5", {}));
  return Boolean(ex.live && ex.key && ex.secret);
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
    peak: px,
    notional,
    tp: Number(state.tp) || 1.2,
    sl: Number(state.sl) || 0.8,
    trail: Number(state.trail) || 0.6,
    reason
  });
  persist();
  renderTrade();
  notifyTrade(`${side.toUpperCase()} ${symbol} @ ${px.toFixed(2)} · ${reason} · paper fill`);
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
  state.history.unshift({ symbol: pos.symbol, side: pos.side, entry: pos.entry, exit: px, pnl, reason, at: new Date().toISOString() });
  state.history = state.history.slice(0, 80);
  if (state.dayPnl <= -Math.abs(state.dailyMaxLoss) || state.dayPnl >= Math.abs(state.dailyTarget)) {
    state.halted = true;
    state.auto = false;
    pingAlert(`SHADOW daily guard hit. Day PnL ${state.dayPnl.toFixed(2)} USDT.`, { whatsapp: true });
  }
  persist();
  renderTrade();
  notifyTrade(`${reason.toUpperCase()} ${pos.symbol} PnL ${pnl.toFixed(2)} USDT`);
}

function managePositions() {
  for (const pos of [...state.positions]) {
    const px = priceOf(pos.symbol);
    if (!px) continue;
    if (pos.side === "buy") pos.peak = Math.max(pos.peak || pos.entry, px);
    else pos.peak = Math.min(pos.peak || pos.entry, px);
    const move = ((px - pos.entry) / pos.entry) * 100 * (pos.side === "buy" ? 1 : -1);
    const trailMove = pos.side === "buy"
      ? ((pos.peak - px) / pos.peak) * 100
      : ((px - pos.peak) / pos.peak) * 100;
    if (move >= pos.tp) closePosition(pos, "tp");
    else if (move <= -pos.sl) closePosition(pos, "sl");
    else if (move > 0 && trailMove >= (pos.trail || state.trail)) closePosition(pos, "trail");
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
  const alerts = loadJson(ALERT_KEY, loadJson("shadow_price_alerts_v5", []));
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

function drawChart(candles) {
  const canvas = $("#priceChart");
  if (!canvas || !candles?.length) return;
  const ctx = canvas.getContext("2d");
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = canvas.clientWidth || 320;
  const height = 180;
  canvas.width = Math.floor(width * dpr);
  canvas.height = Math.floor(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const closes = candles.map((c) => c.c);
  const min = Math.min(...closes);
  const max = Math.max(...closes);
  const span = Math.max(max - min, max * 0.002);
  ctx.strokeStyle = "rgba(34,240,255,0.9)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  closes.forEach((price, i) => {
    const x = (i / (closes.length - 1)) * (width - 8) + 4;
    const y = height - 10 - ((price - min) / span) * (height - 24);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();
  const last = closes[closes.length - 1];
  $("#chartMeta").textContent = `${fmt(last)} · ${candles.length} real candles`;
}

async function refreshChart() {
  try {
    const candles = await fetchKlines(chartSymbol, "15m", 48);
    $("#chartTitle").textContent = `${chartSymbol} · 15m`;
    drawChart(candles);
  } catch (err) {
    $("#chartMeta").textContent = err.message || "Chart unavailable";
  }
}

function renderTrade() {
  const coinList = $("#coinList");
  if (!coinList) return;
  coinList.innerHTML = (market?.coins || []).map((c) => `
    <button type="button" class="coin-row ${c.symbol === chartSymbol ? "active" : ""}" data-coin="${c.symbol}">
      <div><strong>${escapeHtml(c.base)}</strong><div class="muted">${c.symbol}</div></div>
      <div class="spark" style="text-align:right">
        <div>${fmt(c.priceUsd)}</div>
        <div class="${c.changePct >= 0 ? "up" : "down"}">${c.changePct >= 0 ? "+" : ""}${Number(c.changePct).toFixed(2)}%</div>
      </div>
    </button>
  `).join("") || '<p class="muted">No prices yet.</p>';

  $("#marketMeta").textContent = market
    ? `${market.source} · USD/INR ${Number(market.usdInr).toFixed(2)} · ${new Date(market.updatedAt).toLocaleTimeString()}`
    : "Fetching live prices…";

  const ready = exchangeReady();
  $("#tradeModePill").textContent = ready ? "EXCHANGE API READY" : "LIVE PAPER MODE";
  $("#tradeModePill").classList.toggle("ready", ready);
  $("#tradeModeNote").textContent = ready
    ? "Exchange keys are saved. SHADOW still executes paper fills on live prices and never fakes a live order."
    : "Real market prices. Paper fills only. TP, SL, trailing stop, and daily guards execute automatically.";

  $("#pnlStats").innerHTML = `
    <div class="stat"><small>PAPER CASH</small><strong>${fmt(state.cash)}</strong></div>
    <div class="stat"><small>DAY PNL</small><strong class="${state.dayPnl >= 0 ? "up" : "down"}">${state.dayPnl.toFixed(2)}</strong></div>
    <div class="stat"><small>OPEN</small><strong>${state.positions.length}</strong></div>
  `;

  $("#openPositions").innerHTML = state.positions.map((p) => `
    <div class="trade-row">
      <div><strong>${p.side.toUpperCase()} ${p.symbol}</strong><div class="muted">Entry ${p.entry.toFixed(2)} · TP ${p.tp}% · SL ${p.sl}% · Trail ${p.trail}%</div></div>
      <div>${fmt(priceOf(p.symbol))}</div>
    </div>
  `).join("") || '<p class="muted">No open positions.</p>';

  $("#tradeHistory").innerHTML = state.history.slice(0, 8).map((h) => `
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

export function getTradePulse() {
  return {
    dayPnl: state.dayPnl,
    unrealized: unrealized(),
    auto: state.auto
  };
}

function fillStrategyForm() {
  $("#tradePair").value = state.pair;
  $("#tradeStrategy").value = state.strategy;
  $("#tradeSize").value = state.size;
  $("#tradeTp").value = state.tp;
  $("#tradeSl").value = state.sl;
  $("#tradeTrail").value = state.trail;
  $("#dailyMaxLoss").value = state.dailyMaxLoss;
  $("#dailyTarget").value = state.dailyTarget;
}

export function initTrade() {
  const pairSelects = [$("#tradePair"), $("#alertCoin")];
  pairSelects.forEach((sel) => {
    if (!sel) return;
    sel.innerHTML = COINS.map((s) => `<option value="${s}">${s}</option>`).join("");
  });
  fillStrategyForm();

  $("#btnUsd").addEventListener("click", () => {
    state.currency = "usd";
    $("#btnUsd").classList.add("active");
    $("#btnInr").classList.remove("active");
    persist();
    renderTrade();
    refreshChart();
  });
  $("#btnInr").addEventListener("click", () => {
    state.currency = "inr";
    $("#btnInr").classList.add("active");
    $("#btnUsd").classList.remove("active");
    persist();
    renderTrade();
    refreshChart();
  });
  $("#autoTradeToggle").addEventListener("click", () => {
    state.auto = !state.auto;
    if (state.auto) state.halted = false;
    persist();
    renderTrade();
    toast(state.auto ? "Auto-trade ON · live paper mode" : "Auto-trade OFF");
    haptic();
  });
  $("#btnQuickBuy").addEventListener("click", () => openPosition("buy", "quick-buy"));
  $("#btnQuickSell").addEventListener("click", () => openPosition("sell", "quick-sell"));
  $("#btnClosePos").addEventListener("click", () => {
    const pos = state.positions.find((p) => p.symbol === state.pair) || state.positions[0];
    if (!pos) return toast("No open position.");
    closePosition(pos, "manual-close");
  });
  $("#btnOpenStrategy").addEventListener("click", () => {
    fillStrategyForm();
    openSheet("#strategySheet");
  });
  $("#btnSaveStrategy").addEventListener("click", () => {
    state.pair = $("#tradePair").value;
    state.strategy = $("#tradeStrategy").value;
    state.size = Number($("#tradeSize").value) || 100;
    state.tp = Number($("#tradeTp").value) || 1.2;
    state.sl = Number($("#tradeSl").value) || 0.8;
    state.trail = Number($("#tradeTrail").value) || 0.6;
    state.dailyMaxLoss = Number($("#dailyMaxLoss").value) || 50;
    state.dailyTarget = Number($("#dailyTarget").value) || 40;
    persist();
    closeSheets();
    toast("Strategy saved.");
  });
  const openAlert = () => openSheet("#alertSheet");
  $("#btnOpenAlerts").addEventListener("click", openAlert);
  $("#btnOpenAlertsSecondary").addEventListener("click", openAlert);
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
    closeSheets();
    renderTrade();
    toast("Price alert armed.");
  });
  $("#alertList").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-del-alert]");
    if (!btn) return;
    saveJson(ALERT_KEY, loadJson(ALERT_KEY, []).filter((a) => a.id !== btn.dataset.delAlert));
    renderTrade();
  });
  $("#coinList").addEventListener("click", (e) => {
    const row = e.target.closest("[data-coin]");
    if (!row) return;
    chartSymbol = row.dataset.coin;
    state.pair = chartSymbol;
    persist();
    renderTrade();
    refreshChart();
  });
  $("#btnPayAlert").addEventListener("click", async () => {
    const text = "SHADOW: Request payment / add funds for the trading desk.";
    await pingAlert(text, { whatsapp: true });
    toast("Payment request prepared.");
  });

  renderTrade();
  refreshMarket();
  refreshChart();
  timer = setInterval(() => {
    refreshMarket();
    refreshChart();
  }, 15000);
}

export function getTradeState() {
  return state;
}
