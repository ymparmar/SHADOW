import { $, COINS, escapeHtml, haptic, loadJson, playChime, saveJson, toast, webNotify } from "./core.js";
import { fetchKlines, fetchLivePrices } from "./market.js";
import { getAlertConfig, pingAlert } from "./alerts.js";
import { closeSheets, openSheet } from "./sheets.js";
import { istDayKey } from "./ist.js";
import { pairAfterCoinTap } from "./trade-pair.js";

const STATE_KEY = "shadow_trade_v7";
const ALERT_KEY = "shadow_price_alerts_v6";
const EX_KEY = "shadow_exchange_v6";
const SCAN_MS = 15000;
const LIVE_ERROR_ALERT_KEY = "shadow_live_error_alert_at";
const LIVE_ERROR_ALERT_MS = 10 * 60 * 1000;
const API_ORIGIN = location.hostname.endsWith("github.io")
  ? "https://shadow-v2-kohl.vercel.app"
  : "";

const defaultState = () => ({
  schema: 7,
  currency: "usd",
  auto: true,
  liveMode: false,
  pair: "BTCUSDT",
  strategy: "momentum",
  adaptiveMode: false,
  pauseEntries: false,
  size: 100,
  tp: 1.2,
  sl: 0.8,
  trail: 0.6,
  dailyMaxLoss: 50,
  dailyTarget: 40,
  maxOrderUsdt: 50,
  cash: 1000,
  realized: 0,
  wins: 0,
  losses: 0,
  dayKey: istDayKey(),
  dayPnl: 0,
  halted: false,
  positions: [],
  history: [],
  lastPrices: {},
  ticks: {},
  lastScanAt: 0,
  nextScanAt: 0,
  lastRsi: null,
  botNote: "Booting auto-trade scanner…"
});

let market = null;
let timer = null;
let heartbeatTimer = null;
let chartSymbol = "BTCUSDT";
let scanning = false;
let sentiment = null;
let sentimentAt = 0;
const loaded = loadJson(STATE_KEY, loadJson("shadow_trade_v6", loadJson("shadow_trade_v5", {})));
let state = { ...defaultState(), ...loaded };
if (loaded.schema !== 7) {
  state.schema = 7;
  state.auto = true;
  state.liveMode = Boolean(loaded.liveMode);
}

function persist(forcePositions = false) {
  saveJson(STATE_KEY, state);
  window.dispatchEvent(new CustomEvent("shadow:badges"));
  window.dispatchEvent(new CustomEvent("shadow:pulse"));
  syncNativeAutoTrade(forcePositions);
}

function nativeBridge() {
  return window.ShadowNative || null;
}

function nativeAvailable() {
  try {
    return Boolean(nativeBridge()?.syncAutoTrade);
  } catch {
    return false;
  }
}

function readNativeState() {
  try {
    const raw = nativeBridge()?.getAutoTradeState?.();
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function nativeOwnsScanner() {
  if (!nativeAvailable()) return false;
  if (state.auto) return true;
  return Boolean(readNativeState()?.running);
}

function buildNativeConfig(forcePositions = false) {
  const ex = exchangeConfig();
  const alerts = getAlertConfig();
  return {
    auto: Boolean(state.auto),
    liveMode: Boolean(state.liveMode),
    pair: state.pair,
    strategy: state.strategy,
    adaptiveMode: Boolean(state.adaptiveMode),
    pauseEntries: Boolean(state.pauseEntries),
    size: Number(state.size) || 100,
    tp: Number(state.tp) || 1.2,
    sl: Number(state.sl) || 0.8,
    trail: Number(state.trail) || 0.6,
    dailyMaxLoss: Number(state.dailyMaxLoss) || 50,
    dailyTarget: Number(state.dailyTarget) || 40,
    maxOrderUsdt: Number(state.maxOrderUsdt) || 50,
    cash: Number(state.cash) || 0,
    realized: Number(state.realized) || 0,
    wins: Number(state.wins) || 0,
    losses: Number(state.losses) || 0,
    dayKey: state.dayKey,
    dayPnl: Number(state.dayPnl) || 0,
    halted: Boolean(state.halted),
    positions: state.positions,
    history: state.history,
    lastPrices: state.lastPrices,
    ticks: state.ticks,
    lastRsi: state.lastRsi,
    botNote: state.botNote,
    lastScanAt: state.lastScanAt,
    nextScanAt: state.nextScanAt,
    exchange: ex.name || "binance",
    apiKey: ex.key || "",
    apiSecret: ex.secret || "",
    telegramToken: alerts.telegramToken || "",
    telegramChatId: alerts.telegramChatId || "",
    nativeRevision: Number(state.nativeRevision) || 0,
    forcePositions: Boolean(forcePositions)
  };
}

export function syncNativeAutoTrade(forcePositions = false) {
  if (!nativeAvailable()) return null;
  try {
    if (!state.auto && !(state.positions || []).some((pos) => pos?.venue === "live")) {
      const raw = nativeBridge().stopAutoTrade();
      return raw ? JSON.parse(raw) : null;
    }
    const raw = nativeBridge().syncAutoTrade(JSON.stringify(buildNativeConfig(forcePositions)));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function mergeNativeAutoTradeState() {
  const native = readNativeState();
  if (!native) return false;
  const nativeRev = Number(native.nativeRevision) || 0;
  const localRev = Number(state.nativeRevision) || 0;
  if (nativeRev >= localRev) {
    if (Array.isArray(native.positions)) state.positions = native.positions;
    if (Array.isArray(native.history)) state.history = native.history;
    if (Number.isFinite(Number(native.cash))) state.cash = Number(native.cash);
    if (Number.isFinite(Number(native.realized))) state.realized = Number(native.realized);
    if (Number.isFinite(Number(native.wins))) state.wins = Number(native.wins);
    if (Number.isFinite(Number(native.losses))) state.losses = Number(native.losses);
    if (native.dayKey) state.dayKey = native.dayKey;
    if (Number.isFinite(Number(native.dayPnl))) state.dayPnl = Number(native.dayPnl);
    if (typeof native.halted === "boolean") state.halted = native.halted;
    if (typeof native.auto === "boolean") state.auto = native.auto;
    if (typeof native.liveMode === "boolean") state.liveMode = native.liveMode;
    if (native.lastPrices && typeof native.lastPrices === "object") {
      state.lastPrices = { ...state.lastPrices, ...native.lastPrices };
    }
    if (native.botNote) state.botNote = native.botNote;
    if (native.lastScanAt) state.lastScanAt = Number(native.lastScanAt) || state.lastScanAt;
    if (native.nextScanAt) state.nextScanAt = Number(native.nextScanAt) || state.nextScanAt;
    if (native.lastRsi != null) state.lastRsi = native.lastRsi;
    state.nativeRevision = nativeRev;
  }
  saveJson(STATE_KEY, state);
  window.dispatchEvent(new CustomEvent("shadow:badges"));
  window.dispatchEvent(new CustomEvent("shadow:pulse"));
  return true;
}

function renderBackgroundBadge() {
  const badge = $("#bgTradeBadge");
  if (!badge) return;
  badge.hidden = !(nativeAvailable() && state.auto);
}

function todayKey() {
  return istDayKey();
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

function exchangeConfig() {
  return loadJson(EX_KEY, loadJson("shadow_exchange_v5", {}));
}

function exchangeReady() {
  const ex = exchangeConfig();
  return Boolean(ex.key && ex.secret);
}

function liveArmed() {
  return Boolean(state.liveMode && exchangeReady());
}

function clock(ts) {
  if (!ts) return "—";
  return new Date(ts).toLocaleTimeString();
}

function botStatusLabel() {
  if (state.halted) return "HALTED";
  if (!state.auto) return "OFF";
  if (scanning) return "SCANNING";
  if (state.positions.length) return liveArmed() ? "LIVE · IN POS" : "PAPER · IN POS";
  return liveArmed() ? "LIVE · WATCHING" : "PAPER · WATCHING";
}

async function notifyTrade(text) {
  playChime("success");
  haptic(24);
  webNotify("SHADOW Trade", text, "shadow-trade");
  await pingAlert(`SHADOW Trade\n${text}`);
}

async function pingLiveOrderFailure(text) {
  const now = Date.now();
  const last = Number(localStorage.getItem(LIVE_ERROR_ALERT_KEY) || 0);
  if (Number.isFinite(last) && now - last < LIVE_ERROR_ALERT_MS) return;
  localStorage.setItem(LIVE_ERROR_ALERT_KEY, String(now));
  await pingAlert(text);
}

function rsiFromCloses(closes, period = 14) {
  if (!Array.isArray(closes) || closes.length < period + 1) return null;
  let gains = 0;
  let losses = 0;
  for (let i = closes.length - period; i < closes.length; i += 1) {
    const delta = closes[i] - closes[i - 1];
    if (delta >= 0) gains += delta;
    else losses -= delta;
  }
  if (losses === 0) return 100;
  const rs = gains / losses;
  return 100 - 100 / (1 + rs);
}

async function placeLiveOrder(side, reason, symbolOverride) {
  const ex = exchangeConfig();
  const symbol = symbolOverride || state.pair;
  const px = priceOf(symbol);
  const quote = Math.min(Number(state.size) || 100, Number(state.maxOrderUsdt) || 50);
  const payload = {
    exchange: ex.name || "binance",
    apiKey: ex.key,
    apiSecret: ex.secret,
    symbol,
    side: side === "sell" ? "SELL" : "BUY",
    quoteOrderQty: quote,
    maxOrderUsdt: Number(state.maxOrderUsdt) || 50,
    dayPnl: state.dayPnl,
    dailyMaxLoss: state.dailyMaxLoss,
    price: px
  };
  const res = await fetch(`${API_ORIGIN}/api/trade/live-order`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) {
    const reasonText = data.error || data.reason || `Live order failed (${res.status || "network"})`;
    throw new Error(reasonText);
  }
  return { ...data, reason, px: Number(data.fillPrice || px), qty: Number(data.executedQty || quote / px) };
}

async function openPosition(side, reason = "manual") {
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

  let fillPx = px;
  let qty;
  let notional;
  let venue = "paper";

  if (liveArmed()) {
    try {
      const live = await placeLiveOrder(side, reason);
      fillPx = live.px || px;
      qty = live.qty;
      notional = Number(live.quoteQty || qty * fillPx);
      venue = "live";
    } catch (err) {
      state.liveMode = false;
      state.botNote = "Live Mode paused, switched back to Paper Mode.";
      persist(true);
      renderTrade();
      toast(state.botNote);
      await pingLiveOrderFailure(`SHADOW live order failed\n${err.message || "Live order rejected."}`);
      return;
    }
  } else {
    notional = Math.min(Number(state.size) || 100, state.cash);
    if (notional < 10) {
      toast("Paper balance is too low.");
      return;
    }
    qty = notional / fillPx;
    state.cash -= notional;
  }

  state.positions.push({
    id: `pos_${Date.now()}`,
    symbol,
    side,
    qty,
    entry: fillPx,
    peak: fillPx,
    notional,
    tp: Number(state.tp) || 1.2,
    sl: Number(state.sl) || 0.8,
    trail: Number(state.trail) || 0.6,
    reason,
    venue
  });
  persist(true);
  renderTrade();
  notifyTrade(`${side.toUpperCase()} ${symbol} @ ${fillPx.toFixed(2)} · ${reason} · ${venue} fill`);
}

async function closePosition(pos, reason = "manual") {
  let px = priceOf(pos.symbol) || pos.entry;
  if (pos.venue === "live" && !liveArmed()) {
    toast("Turn Live Mode ON to close a live exchange position.");
    return;
  }
  if (pos.venue === "live" && liveArmed()) {
    try {
      const live = await placeLiveOrder(pos.side === "buy" ? "sell" : "buy", reason, pos.symbol);
      px = live.px || px;
    } catch (err) {
      toast(err.message || "Live close failed.");
      await pingLiveOrderFailure(`SHADOW live close failed\n${err.message || "unknown error"}`);
      return;
    }
  }
  const dir = pos.side === "buy" ? 1 : -1;
  const pnl = (px - pos.entry) * pos.qty * dir;
  if (pos.venue !== "live") state.cash += pos.notional + pnl;
  state.realized += pnl;
  state.dayPnl += pnl;
  if (pnl >= 0) state.wins += 1;
  else state.losses += 1;
  state.positions = state.positions.filter((p) => p.id !== pos.id);
  state.history.unshift({
    symbol: pos.symbol,
    side: pos.side,
    entry: pos.entry,
    exit: px,
    pnl,
    reason,
    venue: pos.venue || "paper",
    at: new Date().toISOString()
  });
  state.history = state.history.slice(0, 80);
  if (state.dayPnl <= -Math.abs(state.dailyMaxLoss) || state.dayPnl >= Math.abs(state.dailyTarget)) {
    state.halted = true;
    state.auto = false;
    pingAlert(`SHADOW daily guard hit. Day PnL ${state.dayPnl.toFixed(2)} USDT.`, { whatsapp: true });
  }
  persist(true);
  renderTrade();
  notifyTrade(`${reason.toUpperCase()} ${pos.symbol} PnL ${pnl.toFixed(2)} USDT · ${pos.venue || "paper"}`);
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

async function refreshSentiment() {
  if (sentiment && Date.now() - sentimentAt < 60_000) return sentiment;
  try {
    const res = await fetch(`${API_ORIGIN}/api/crypto/sentiment`, { headers: { Accept: "application/json" } });
    const data = await res.json();
    if (!res.ok || !data?.ok) throw new Error(data.error || "Sentiment unavailable");
    sentiment = data;
    sentimentAt = Date.now();
  } catch {
    sentiment = sentiment || null;
  }
  return sentiment;
}

function applyAdaptiveRegime() {
  if (!state.adaptiveMode || !sentiment?.recommendation) return;
  const rec = sentiment.recommendation;
  state.pauseEntries = Boolean(rec.pauseEntries);
  if (rec.strategy && rec.strategy !== state.strategy) {
    state.strategy = rec.strategy;
  }
}

function renderAdaptive() {
  const toggle = $("#adaptiveToggle");
  if (toggle) {
    toggle.classList.toggle("on", Boolean(state.adaptiveMode));
    toggle.setAttribute("aria-pressed", String(Boolean(state.adaptiveMode)));
  }
  const meta = $("#adaptiveMeta");
  const stats = $("#adaptiveStats");
  const news = $("#adaptiveHeadlines");
  if (!meta || !stats || !news) return;
  if (!sentiment?.fearGreed) {
    meta.textContent = "Live Fear & Greed is unavailable right now. Auto-adaptive mode will retry on the next scan.";
    stats.innerHTML = "";
    news.innerHTML = "";
    return;
  }
  const rec = sentiment.recommendation || {};
  meta.textContent = `${rec.regime || "Watching"} · ${rec.reason || sentiment.note || ""}`;
  stats.innerHTML = `
    <div class="stat"><small>FEAR & GREED</small><strong>${sentiment.fearGreed.value}</strong></div>
    <div class="stat"><small>REGIME</small><strong>${escapeHtml(rec.regime || "—")}</strong></div>
    <div class="stat"><small>BTC 24H</small><strong>${sentiment.btcChangePct == null ? "—" : `${Number(sentiment.btcChangePct).toFixed(2)}%`}</strong></div>
  `;
  news.innerHTML = (sentiment.headlines || []).slice(0, 4).map((item) => `
    <div class="trade-row"><a href="${escapeHtml(item.url)}" target="_blank" rel="noopener">${escapeHtml(item.title)}</a><span class="muted">${escapeHtml(item.source)}</span></div>
  `).join("") || '<p class="muted">No live headlines returned.</p>';
}

async function runStrategy() {
  if (!state.auto || state.halted) {
    state.botNote = state.halted ? "Daily guard halted the bot." : "Auto-trade is off.";
    return;
  }
  if (state.adaptiveMode && state.pauseEntries) {
    state.botNote = `Safe Pause · managing open risk only · TP/SL still active`;
    return;
  }
  const symbol = state.pair;
  const px = priceOf(symbol);
  if (!px) {
    state.botNote = "Waiting for a live price.";
    return;
  }
  const ticks = state.ticks[symbol] || [];
  ticks.push(px);
  state.ticks[symbol] = ticks.slice(-16);

  let rsi = state.lastRsi;
  try {
    const candles = await fetchKlines(symbol, "15m", 48);
    rsi = rsiFromCloses(candles.map((c) => Number(c.c)).filter((n) => Number.isFinite(n)));
    state.lastRsi = rsi;
  } catch {
    rsi = rsiFromCloses(ticks);
    state.lastRsi = rsi;
  }

  if (state.positions.some((p) => p.symbol === symbol)) {
    state.botNote = `Managing open ${symbol} · RSI ${rsi == null ? "—" : rsi.toFixed(1)}`;
    return;
  }
  if (ticks.length < 4) {
    state.botNote = `Collecting ticks ${ticks.length}/4 · RSI ${rsi == null ? "—" : rsi.toFixed(1)}`;
    return;
  }
  const first = ticks[0];
  const change = ((px - first) / first) * 100;
  const rsiText = rsi == null ? "n/a" : rsi.toFixed(1);

  if (state.strategy === "momentum" && (change >= 0.12 || (rsi != null && rsi >= 55 && change > 0))) {
    state.botNote = `Momentum signal · RSI ${rsiText} · Δ ${change.toFixed(2)}%`;
    await openPosition("buy", "momentum");
    return;
  }
  if (state.strategy === "dip" && (change <= -0.18 || (rsi != null && rsi <= 35))) {
    state.botNote = `Dip signal · RSI ${rsiText} · Δ ${change.toFixed(2)}%`;
    await openPosition("buy", "dip");
    return;
  }
  if (state.strategy === "grid") {
    if (change <= -0.1 || (rsi != null && rsi <= 40)) {
      state.botNote = `Grid buy · RSI ${rsiText}`;
      await openPosition("buy", "grid");
      return;
    }
    if (change >= 0.1 || (rsi != null && rsi >= 60)) {
      state.botNote = `Grid sell · RSI ${rsiText}`;
      await openPosition("sell", "grid");
      return;
    }
  }
  state.botNote = `No entry · RSI ${rsiText} · Δ ${change.toFixed(2)}%`;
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
  ctx.fillStyle = "rgba(15, 19, 32, 0.92)";
  ctx.fillRect(0, 0, width, height);

  const highs = candles.map((c) => Number(c.h ?? c.c));
  const lows = candles.map((c) => Number(c.l ?? c.c));
  const min = Math.min(...lows);
  const max = Math.max(...highs);
  const span = Math.max(max - min, max * 0.002);
  const yOf = (price) => height - 10 - ((price - min) / span) * (height - 24);
  const slot = (width - 12) / candles.length;
  const bodyW = Math.max(2.4, slot * 0.62);

  candles.forEach((candle, i) => {
    const open = Number(candle.o ?? candle.c);
    const close = Number(candle.c);
    const high = Number(candle.h ?? Math.max(open, close));
    const low = Number(candle.l ?? Math.min(open, close));
    const up = close >= open;
    const color = up ? "#22c55e" : "#fb7185";
    const x = 6 + i * slot + slot / 2;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x, yOf(high));
    ctx.lineTo(x, yOf(low));
    ctx.stroke();
    const top = Math.min(yOf(open), yOf(close));
    const bodyH = Math.max(1.6, Math.abs(yOf(close) - yOf(open)));
    ctx.fillRect(x - bodyW / 2, top, bodyW, bodyH);
  });

  const last = Number(candles[candles.length - 1].c);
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

function renderHeartbeat() {
  const box = $("#botHeartbeat");
  if (!box) return;
  box.innerHTML = `
    <div class="stat"><small>LAST SCAN</small><strong>${clock(state.lastScanAt)}</strong></div>
    <div class="stat"><small>NEXT SCAN</small><strong>${state.auto && !state.halted ? clock(state.nextScanAt) : "—"}</strong></div>
    <div class="stat"><small>BOT STATUS</small><strong>${botStatusLabel()}</strong></div>
  `;
  const note = $("#botScanNote");
  if (note) note.textContent = state.botNote || "Scanner idle.";
}

function renderTrade() {
  const coinList = $("#coinList");
  if (!coinList) return;
  coinList.innerHTML = (market?.coins || []).map((c) => `
    <button type="button" class="coin-row ${c.symbol === chartSymbol ? "active" : ""}" data-coin="${c.symbol}">
      <div class="coin-id"><strong>${escapeHtml(c.base)}</strong><div class="muted">${c.symbol}</div></div>
      <div class="coin-px spark">
        <div class="coin-price">${fmt(c.priceUsd)}</div>
        <span class="chg-badge ${c.changePct >= 0 ? "up" : "down"}">${c.changePct >= 0 ? "+" : ""}${Number(c.changePct).toFixed(2)}%</span>
      </div>
    </button>
  `).join("") || '<p class="muted">No prices yet.</p>';

  $("#marketMeta").textContent = market
    ? `${market.source} · USD/INR ${Number(market.usdInr).toFixed(2)} · ${new Date(market.updatedAt).toLocaleTimeString()}`
    : "Fetching live prices…";

  const ready = exchangeReady();
  const live = liveArmed();
  $("#tradeModePill").textContent = live ? "REAL LIVE EXCHANGE" : ready ? "EXCHANGE KEYS SAVED" : "LIVE PAPER MODE";
  $("#tradeModePill").classList.toggle("ready", ready);
  $("#tradeModeNote").textContent = live
    ? "Live Mode is on. SHADOW sends real signed exchange orders and never fakes a fill."
    : "Paper Mode is default. Real market prices, automatic RSI/momentum/dip scans, TP/SL, and Telegram alerts.";

  $("#paperModeBtn")?.classList.toggle("active", !state.liveMode);
  $("#liveModeBtn")?.classList.toggle("active", Boolean(state.liveMode));

  $("#pnlStats").innerHTML = `
    <div class="stat"><small>${live ? "LIVE DAY PNL" : "PAPER CASH"}</small><strong>${live ? state.dayPnl.toFixed(2) : fmt(state.cash)}</strong></div>
    <div class="stat"><small>DAY PNL</small><strong class="${state.dayPnl >= 0 ? "up" : "down"}">${state.dayPnl.toFixed(2)}</strong></div>
    <div class="stat"><small>OPEN</small><strong>${state.positions.length}</strong></div>
  `;
  renderHeartbeat();

  $("#openPositions").innerHTML = state.positions.map((p) => `
    <div class="trade-row">
      <div><strong>${p.side.toUpperCase()} ${p.symbol}</strong><div class="muted">${p.venue || "paper"} · Entry ${p.entry.toFixed(2)} · TP ${p.tp}% · SL ${p.sl}% · Trail ${p.trail}%</div></div>
      <div>${fmt(priceOf(p.symbol))}</div>
    </div>
  `).join("") || '<p class="muted">No open positions.</p>';

  $("#tradeHistory").innerHTML = state.history.slice(0, 8).map((h) => `
    <div class="trade-row">
      <div><strong>${h.side.toUpperCase()} ${h.symbol}</strong><div class="muted">${h.reason} · ${h.venue || "paper"} · ${new Date(h.at).toLocaleTimeString()}</div></div>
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
  renderAdaptive();
  renderBackgroundBadge();
}

async function refreshMarket() {
  scanning = true;
  renderHeartbeat();
  try {
    market = await fetchLivePrices();
    for (const coin of market.coins) state.lastPrices[coin.symbol] = coin.priceUsd;
    await refreshSentiment();
    applyAdaptiveRegime();
    if (nativeOwnsScanner()) {
      mergeNativeAutoTradeState();
    } else {
      managePositions();
      await runStrategy();
    }
    checkAlerts();
    if (!nativeOwnsScanner()) {
      state.lastScanAt = Date.now();
      state.nextScanAt = state.lastScanAt + SCAN_MS;
    }
    persist();
    renderTrade();
  } catch (err) {
    $("#marketMeta").textContent = err.message || "Price feed unavailable";
    state.botNote = err.message || "Price feed unavailable";
    renderHeartbeat();
  } finally {
    scanning = false;
    renderHeartbeat();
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
  $("#adaptiveToggle")?.addEventListener("click", () => {
    state.adaptiveMode = !state.adaptiveMode;
    if (!state.adaptiveMode) state.pauseEntries = false;
    applyAdaptiveRegime();
    persist(true);
    renderTrade();
    toast(state.adaptiveMode ? "Auto-adaptive regime ON. TP/SL and size limits stay unchanged." : "Auto-adaptive regime OFF.");
  });
  $("#autoTradeToggle").addEventListener("click", () => {
    state.auto = !state.auto;
    if (state.auto) state.halted = false;
    persist(true);
    if (!state.auto) {
      try { nativeBridge()?.stopAutoTrade?.(); } catch { /* browser preview */ }
    }
    renderTrade();
    toast(state.auto ? `Auto-trade ON · ${liveArmed() ? "live exchange" : "paper"} mode` : "Auto-trade OFF");
    haptic();
  });
  $("#paperModeBtn")?.addEventListener("click", () => {
    state.liveMode = false;
    persist(true);
    renderTrade();
    toast("Paper Mode · live-price fills only.");
  });
  $("#liveModeBtn")?.addEventListener("click", () => {
    if (!exchangeReady()) {
      toast("Save a trade-only API key and secret in Profile first.");
      return;
    }
    state.liveMode = true;
    persist(true);
    renderTrade();
    toast("Real Live Exchange Mode armed. Orders will be signed and sent for real.");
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
    for (const pos of state.positions) {
      pos.tp = state.tp;
      pos.sl = state.sl;
      pos.trail = state.trail;
    }
    persist(true);
    renderTrade();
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
    const tapped = row.dataset.coin;
    chartSymbol = tapped;
    const nextPair = pairAfterCoinTap(state.pair, tapped, state.positions.length);
    if (nextPair !== state.pair) {
      state.pair = nextPair;
    } else if (tapped !== state.pair && state.positions.length) {
      toast(`Chart ${tapped}. Auto-Trade stays on ${state.pair} while a position is open.`);
    }
    persist();
    renderTrade();
    refreshChart();
  });
  $("#btnPayAlert").addEventListener("click", async () => {
    const text = "SHADOW: Request payment / add funds for the trading desk.";
    await pingAlert(text, { whatsapp: true });
    toast("Payment request prepared.");
  });

  mergeNativeAutoTradeState();
  if (state.auto) syncNativeAutoTrade(true);
  window.ShadowOnAutoTradeResume = () => {
    mergeNativeAutoTradeState();
    renderTrade();
  };
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    mergeNativeAutoTradeState();
    renderTrade();
  });

  renderTrade();
  refreshMarket();
  refreshChart();
  timer = setInterval(() => {
    refreshMarket();
    refreshChart();
  }, SCAN_MS);
  heartbeatTimer = setInterval(() => {
    if (nativeOwnsScanner()) mergeNativeAutoTradeState();
    renderHeartbeat();
    renderBackgroundBadge();
  }, 1000);
}

export function getTradeState() {
  return state;
}
