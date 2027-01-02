import { $, COINS, escapeHtml, haptic, loadJson, playChime, saveJson, toast, webNotify , apiOrigin } from "./core.js";
import { fetchKlines, fetchLivePrices } from "./market.js";
import { getAlertConfig, pingAlert } from "./alerts.js";
import { closeSheets, openSheet } from "./sheets.js";
import { istDayKey } from "./ist.js";
import { istDateTimeLabel, liveUpdatedLabel, relativeAgoLabel } from "./freshness.js";
import { COIN_LOGOS, hydrateMedia, mediaImg } from "./media.js";
import { pairAfterCoinTap } from "./trade-pair.js";
import {
  TRADE_DEFAULTS,
  evaluateExit,
  formatLiveFailureAlert,
  formatMinBalanceAlert,
  formatTradeAlert,
  isCoolingDown,
  realizedPnl,
  remainingCooldownMs,
  cooldownUntil,
  trendAllowsBuy,
  updatePositionRisk,
  autoTuneRisk
} from "./trade-risk.js";

const STATE_KEY = "shadow_trade_v7";
const ALERT_KEY = "shadow_price_alerts_v6";
const EX_KEY = "shadow_exchange_v6";
const SCAN_MS = 15000;
const LIVE_ERROR_ALERT_KEY = "shadow_live_error_alert_at";
const LIVE_ERROR_ALERT_MS = 10 * 60 * 1000;
const BALANCE_ALERT_KEY = "shadow_live_balance_alert_at";
const BALANCE_ALERT_MS = 30 * 60 * 1000;
const API_ORIGIN = apiOrigin();

const defaultState = () => ({
  schema: 8,
  currency: "usd",
  auto: true,
  liveMode: false,
  pair: "BTCUSDT",
  strategy: "momentum",
  adaptiveMode: false,
  pauseEntries: false,
  size: 100,
  tp: TRADE_DEFAULTS.tp,
  sl: TRADE_DEFAULTS.sl,
  trail: TRADE_DEFAULTS.trail,
  trailEnabled: TRADE_DEFAULTS.trailEnabled,
  trailActivate: TRADE_DEFAULTS.trailActivate,
  beTrigger: TRADE_DEFAULTS.beTrigger,
  beOffset: TRADE_DEFAULTS.beOffset,
  cooldownHours: TRADE_DEFAULTS.cooldownHours,
  trendFilter: TRADE_DEFAULTS.trendFilter,
  autoTune: true,
  cooldowns: {},
  spotUsdt: null,
  spotMinNotional: TRADE_DEFAULTS.minNotional,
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
if (loaded.schema !== 8) {
  state.schema = 8;
  state.auto = true;
  state.liveMode = Boolean(loaded.liveMode);
  if (!Number.isFinite(Number(loaded.sl)) || Number(loaded.sl) <= 0.8) state.sl = TRADE_DEFAULTS.sl;
  if (!Number.isFinite(Number(loaded.tp)) || Number(loaded.tp) <= 1.2) state.tp = TRADE_DEFAULTS.tp;
  if (!Number.isFinite(Number(loaded.trail)) || Number(loaded.trail) === 0.6) state.trail = TRADE_DEFAULTS.trail;
  state.trailEnabled = loaded.trailEnabled !== false;
  state.trailActivate = Number(loaded.trailActivate) || TRADE_DEFAULTS.trailActivate;
  state.beTrigger = Number(loaded.beTrigger) || TRADE_DEFAULTS.beTrigger;
  state.beOffset = Number(loaded.beOffset) || TRADE_DEFAULTS.beOffset;
  state.cooldownHours = Number(loaded.cooldownHours) || TRADE_DEFAULTS.cooldownHours;
  state.trendFilter = loaded.trendFilter !== false;
  state.autoTune = loaded.autoTune !== false;
  state.cooldowns = loaded.cooldowns && typeof loaded.cooldowns === "object" ? loaded.cooldowns : {};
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
    tp: Number(state.tp) || TRADE_DEFAULTS.tp,
    sl: Number(state.sl) || TRADE_DEFAULTS.sl,
    trail: Number(state.trail) || TRADE_DEFAULTS.trail,
    trailEnabled: state.trailEnabled !== false,
    trailActivate: Number(state.trailActivate) || TRADE_DEFAULTS.trailActivate,
    beTrigger: Number(state.beTrigger) || TRADE_DEFAULTS.beTrigger,
    beOffset: Number(state.beOffset) || TRADE_DEFAULTS.beOffset,
    cooldownHours: Number(state.cooldownHours) || TRADE_DEFAULTS.cooldownHours,
    trendFilter: state.trendFilter !== false,
    autoTune: state.autoTune !== false,
    cooldowns: state.cooldowns || {},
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
    if (native.cooldowns && typeof native.cooldowns === "object") state.cooldowns = native.cooldowns;
    if (Number.isFinite(Number(native.spotUsdt))) state.spotUsdt = Number(native.spotUsdt);
    if (Number.isFinite(Number(native.activeSl))) state.activeSl = Number(native.activeSl);
    if (Number.isFinite(Number(native.activeTp))) state.activeTp = Number(native.activeTp);
    if (Number.isFinite(Number(native.activeTrail))) state.activeTrail = Number(native.activeTrail);
    if (Number.isFinite(Number(native.activeCooldown))) state.activeCooldown = Number(native.activeCooldown);
    if (native.tuneRegime) state.tuneRegime = native.tuneRegime;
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

function fxLabel(payload) {
  const rate = Number(payload?.usdInr);
  if (!Number.isFinite(rate) || rate <= 0) return "USD/INR rate unavailable";
  const source = payload.usdInrSource || payload.source || "FX";
  const stamp = istDateTimeLabel(payload.usdInrUpdatedAt);
  const ago = relativeAgoLabel(payload.usdInrUpdatedAt);
  const stale = payload.usdInrStale ? " · last real rate" : "";
  return `USD/INR ${rate.toFixed(2)} · ${source}${stamp ? ` · ${stamp}` : ""}${ago ? ` · ${ago}` : ""}${stale}`;
}

function fmt(n, currency = state.currency) {
  const value = Number(n) || 0;
  if (currency === "inr") {
    const rate = Number(market?.usdInr);
    if (!Number.isFinite(rate) || rate <= 0) return "rate unavailable";
    return "₹" + (value * rate).toLocaleString("en-IN", { maximumFractionDigits: 2 });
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

function liveModeOn() {
  return Boolean(state.liveMode);
}

function applyAutoTune(closes = []) {
  if (state.autoTune === false) {
    state.activeSl = Number(state.sl) || TRADE_DEFAULTS.sl;
    state.activeTp = Number(state.tp) || TRADE_DEFAULTS.tp;
    state.activeTrail = Number(state.trail) || TRADE_DEFAULTS.trail;
    state.activeCooldown = Number(state.cooldownHours) || TRADE_DEFAULTS.cooldownHours;
    state.tuneRegime = "manual";
    return;
  }
  const tuned = autoTuneRisk({
    closes,
    fearGreed: sentiment?.fearGreed?.value,
    btcChangePct: sentiment?.btcChangePct,
    enabled: true
  });
  state.activeSl = tuned.sl;
  state.activeTp = tuned.tp;
  state.activeTrail = tuned.trail;
  state.activeCooldown = tuned.cooldownHours;
  state.tuneRegime = tuned.regime;
  state.tuneVol = tuned.vol;
}

function riskConfig() {
  const tuned = state.autoTune !== false;
  return {
    tp: Number(tuned ? state.activeTp : state.tp) || TRADE_DEFAULTS.tp,
    sl: Number(tuned ? state.activeSl : state.sl) || TRADE_DEFAULTS.sl,
    trail: Number(tuned ? state.activeTrail : state.trail) || TRADE_DEFAULTS.trail,
    trailEnabled: state.trailEnabled !== false,
    trailActivate: Number(state.trailActivate) || TRADE_DEFAULTS.trailActivate,
    beTrigger: Number(state.beTrigger) || TRADE_DEFAULTS.beTrigger,
    beOffset: Number(state.beOffset) || TRADE_DEFAULTS.beOffset
  };
}

function activeCooldownHours() {
  if (state.autoTune === false) return Number(state.cooldownHours) || TRADE_DEFAULTS.cooldownHours;
  return Number(state.activeCooldown) || Number(state.cooldownHours) || TRADE_DEFAULTS.cooldownHours;
}

function clock(ts) {
  if (!ts) return "—";
  return new Date(ts).toLocaleTimeString();
}

function botStatusLabel() {
  if (state.halted) return "HALTED";
  if (!state.auto) return "OFF";
  if (scanning) return "SCANNING";
  if (state.positions.length) return liveModeOn() ? "LIVE · IN POS" : "PAPER · IN POS";
  return liveModeOn() ? "LIVE · WATCHING" : "PAPER · WATCHING";
}

async function notifyTrade(text) {
  playChime("success");
  haptic(24);
  webNotify("SHADOW Trade", text, "shadow-trade");
  await pingAlert(text);
}

async function pingLiveOrderFailure(text, { balance = false } = {}) {
  const now = Date.now();
  const key = balance ? BALANCE_ALERT_KEY : LIVE_ERROR_ALERT_KEY;
  const wait = balance ? BALANCE_ALERT_MS : LIVE_ERROR_ALERT_MS;
  const last = Number(localStorage.getItem(key) || 0);
  if (Number.isFinite(last) && now - last < wait) return;
  localStorage.setItem(key, String(now));
  await pingAlert(text);
}

async function fetchSpotBalance() {
  if (!exchangeReady()) return null;
  const ex = exchangeConfig();
  try {
    const res = await fetch(`${API_ORIGIN}/api/trade/spot-balance`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        exchange: ex.name || "binance",
        apiKey: ex.key,
        apiSecret: ex.secret,
        symbol: state.pair
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) return null;
    state.spotUsdt = Number(data.usdtFree);
    state.spotMinNotional = Number(data.minNotional) || TRADE_DEFAULTS.minNotional;
    return data;
  } catch {
    return null;
  }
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
    price: px,
    clientOrderId: `shadow_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`.slice(0, 36)
  };
  const send = () => fetch(`${API_ORIGIN}/api/trade/live-order`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  let res;
  try {
    res = await send();
  } catch (err) {
    if (!/abort|network|fetch/i.test(err.message || "")) throw err;
    res = await send();
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) {
    const reasonText = data.error || data.reason || `Live order failed (${res.status || "network"})`;
    const err = new Error(reasonText);
    err.code = data.code || "";
    err.availableUsdt = data.availableUsdt;
    err.minNotional = data.minNotional;
    throw err;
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

  if (liveModeOn()) {
    if (!exchangeReady()) {
      state.botNote = "Live Mode is on, but trade-only API keys are missing. No paper fallback.";
      persist(true);
      renderTrade();
      toast(state.botNote);
      await pingLiveOrderFailure(formatLiveFailureAlert({
        live: true,
        action: `${side.toUpperCase()} ${symbol}`,
        reason: "Trade-only API key and secret are required. Live Mode stayed on."
      }));
      return;
    }
    try {
      if (side === "buy") {
        const bal = await fetchSpotBalance();
        const minNeed = Number(bal?.minNotional || state.spotMinNotional || TRADE_DEFAULTS.minNotional);
        if (bal && Number(bal.usdtFree) < minNeed) {
          state.botNote = `Live BUY waiting · Spot USDT ${Number(bal.usdtFree).toFixed(3)} < ${minNeed.toFixed(2)} minimum.`;
          persist(true);
          renderTrade();
          await pingLiveOrderFailure(formatMinBalanceAlert({
            live: true,
            available: bal.usdtFree,
            minNotional: minNeed
          }), { balance: true });
          return;
        }
      }
      const live = await placeLiveOrder(side, reason);
      fillPx = live.px || px;
      qty = live.qty;
      notional = Number(live.quoteQty || qty * fillPx);
      venue = "live";
    } catch (err) {
      const balanceSkip = err.code === "INSUFFICIENT_MIN_NOTIONAL" || /5\.50|minimum|insufficient/i.test(err.message || "");
      state.botNote = balanceSkip
        ? `Live BUY waiting · ${err.message}`
        : `Live order failed. Live Mode stayed on. ${err.message || ""}`.trim();
      persist(true);
      renderTrade();
      toast(state.botNote);
      if (balanceSkip) {
        await pingLiveOrderFailure(formatMinBalanceAlert({
          live: true,
          available: err.availableUsdt ?? state.spotUsdt,
          minNotional: err.minNotional || TRADE_DEFAULTS.minNotional
        }), { balance: true });
      } else {
        await pingLiveOrderFailure(formatLiveFailureAlert({
          live: true,
          action: `${side.toUpperCase()} ${symbol}`,
          reason: err.message || "Live order rejected."
        }));
      }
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

  const opened = updatePositionRisk({
    id: `pos_${Date.now()}`,
    symbol,
    side,
    qty,
    entry: fillPx,
    peak: fillPx,
    notional,
    tp: riskConfig().tp,
    sl: riskConfig().sl,
    trail: riskConfig().trail,
    trailEnabled: state.trailEnabled !== false,
    trailActivate: Number(state.trailActivate) || TRADE_DEFAULTS.trailActivate,
    beTrigger: Number(state.beTrigger) || TRADE_DEFAULTS.beTrigger,
    beOffset: Number(state.beOffset) || TRADE_DEFAULTS.beOffset,
    reason,
    venue
  }, fillPx, riskConfig());
  state.positions.push(opened);
  persist(true);
  renderTrade();
  notifyTrade(formatTradeAlert({
    live: venue === "live",
    side: side.toUpperCase(),
    symbol,
    price: fillPx,
    reason
  }));
}

async function closePosition(pos, reason = "manual") {
  let px = priceOf(pos.symbol) || pos.entry;
  const livePos = pos.venue === "live";
  if (livePos && !liveModeOn()) {
    toast("Turn Live Mode ON to close a live exchange position.");
    return;
  }
  if (livePos && liveModeOn()) {
    if (!exchangeReady()) {
      toast("Live Mode is on, but API keys are missing. Live position stays open.");
      return;
    }
    try {
      const live = await placeLiveOrder(pos.side === "buy" ? "sell" : "buy", reason, pos.symbol);
      px = live.px || px;
    } catch (err) {
      toast(err.message || "Live close failed.");
      await pingLiveOrderFailure(formatLiveFailureAlert({
        live: true,
        action: `close ${pos.symbol}`,
        reason: err.message || "unknown error"
      }));
      return;
    }
  }
  const pnlInfo = realizedPnl({
    side: pos.side,
    entry: pos.entry,
    exit: px,
    qty: pos.qty,
    notional: pos.notional
  });
  const pnl = pnlInfo.netUsd;
  if (pos.venue !== "live") state.cash += pos.notional + pnl;
  state.realized += pnl;
  state.dayPnl += pnl;
  if (pnl >= 0) state.wins += 1;
  else state.losses += 1;
  state.positions = state.positions.filter((p) => p.id !== pos.id);
  if (reason === "sl") {
    state.cooldowns = { ...(state.cooldowns || {}), [pos.symbol]: cooldownUntil(Date.now(), activeCooldownHours()) };
  }
  state.history.unshift({
    symbol: pos.symbol,
    side: pos.side,
    entry: pos.entry,
    exit: px,
    pnl,
    pnlPct: pnlInfo.netPct,
    reason,
    venue: pos.venue || "paper",
    at: new Date().toISOString()
  });
  state.history = state.history.slice(0, 80);
  const live = pos.venue === "live";
  if (state.dayPnl <= -Math.abs(state.dailyMaxLoss) || state.dayPnl >= Math.abs(state.dailyTarget)) {
    state.halted = true;
    state.auto = false;
    pingAlert(`SHADOW [${live ? "LIVE" : "PAPER"}] daily guard hit. Day PnL ${state.dayPnl.toFixed(2)} USDT.`, { whatsapp: true });
  }
  persist(true);
  renderTrade();
  const closeSide = pos.side === "buy" ? "SELL" : "BUY";
  notifyTrade(formatTradeAlert({
    live,
    side: closeSide,
    symbol: pos.symbol,
    price: px,
    reason,
    entry: pos.entry,
    exit: px,
    pnlPct: pnlInfo.netPct,
    pnlUsd: pnlInfo.netUsd
  }));
}

function managePositions() {
  for (const pos of [...state.positions]) {
    const px = priceOf(pos.symbol);
    if (!px) continue;
    const decision = evaluateExit(pos, px, riskConfig());
    Object.assign(pos, decision.position);
    if (decision.close) closePosition(pos, decision.reason);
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
  if (state.autoTune !== false && state.tuneRegime) {
    meta.textContent = `Self-tune ${state.tuneRegime} · SL ${Number(state.activeSl || state.sl).toFixed(2)}% · TP ${Number(state.activeTp || state.tp).toFixed(2)}% · Trail ${Number(state.activeTrail || state.trail).toFixed(2)}% · Cooldown ${Number(state.activeCooldown || state.cooldownHours).toFixed(1)}h`;
  } else if (!sentiment?.fearGreed) {
    meta.textContent = "Live Fear & Greed is unavailable right now. Auto-adaptive mode will retry on the next scan.";
    stats.innerHTML = "";
    news.innerHTML = "";
    return;
  } else {
    const rec = sentiment.recommendation || {};
    meta.textContent = `${liveUpdatedLabel(sentiment.fetchedAt)} · ${rec.regime || "Watching"} · ${rec.reason || sentiment.note || ""}`;
  }
  if (!sentiment?.fearGreed) {
    stats.innerHTML = "";
    news.innerHTML = "";
    return;
  }
  const rec = sentiment.recommendation || {};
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
  let closes = ticks;
  try {
    const candles = await fetchKlines(symbol, "15m", 48);
    closes = candles.map((c) => Number(c.c)).filter((n) => Number.isFinite(n));
    rsi = rsiFromCloses(closes);
    state.lastRsi = rsi;
  } catch {
    rsi = rsiFromCloses(ticks);
    state.lastRsi = rsi;
  }
  applyAutoTune(closes);

  if (state.positions.some((p) => p.symbol === symbol)) {
    state.botNote = `Managing open ${symbol} · RSI ${rsi == null ? "—" : rsi.toFixed(1)}`;
    return;
  }
  if (isCoolingDown(state.cooldowns, symbol)) {
    const mins = Math.ceil(remainingCooldownMs(state.cooldowns, symbol) / 60000);
    state.botNote = `Cooldown after stop-loss · ${symbol} · ${mins}m left`;
    return;
  }
  const trend = trendAllowsBuy({
    closes,
    strategy: state.strategy,
    enabled: state.trendFilter !== false
  });
  if (ticks.length < 4) {
    state.botNote = `Collecting ticks ${ticks.length}/4 · RSI ${rsi == null ? "—" : rsi.toFixed(1)}`;
    return;
  }
  const first = ticks[0];
  const change = ((px - first) / first) * 100;
  const rsiText = rsi == null ? "n/a" : rsi.toFixed(1);

  if (state.strategy === "momentum" && (change >= 0.12 || (rsi != null && rsi >= 55 && change > 0))) {
    if (!trend.ok) {
      state.botNote = trend.reason;
      return;
    }
    state.botNote = `Momentum signal · RSI ${rsiText} · Δ ${change.toFixed(2)}%`;
    await openPosition("buy", "momentum");
    return;
  }
  if (state.strategy === "dip" && (change <= -0.18 || (rsi != null && rsi <= 35))) {
    if (!trend.ok) {
      state.botNote = trend.reason;
      return;
    }
    state.botNote = `Dip signal · RSI ${rsiText} · Δ ${change.toFixed(2)}%`;
    await openPosition("buy", "dip");
    return;
  }
  if (state.strategy === "grid") {
    if (change <= -0.1 || (rsi != null && rsi <= 40)) {
      if (!trend.ok) {
        state.botNote = trend.reason;
        return;
      }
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

function batteryStatus() {
  try {
    const raw = nativeBridge()?.getBatteryStatus?.();
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function renderHeartbeat() {
  const box = $("#botHeartbeat");
  if (!box) return;
  const pos = (state.positions || [])[0];
  const px = pos ? priceOf(pos.symbol) : 0;
  const dir = pos?.side === "sell" ? -1 : 1;
  const pnl = pos && px ? ((px - pos.entry) / pos.entry) * 100 * dir : null;
  const battery = batteryStatus();
  box.innerHTML = `
    <div class="stat"><small>LAST CHECK</small><strong>${clock(state.lastScanAt)}</strong></div>
    <div class="stat"><small>OPEN POSITION</small><strong>${pos ? `${pos.side.toUpperCase()} ${pos.symbol}` : "None"}</strong></div>
    <div class="stat"><small>ENTRY</small><strong>${pos ? Number(pos.entry).toFixed(2) : "—"}</strong></div>
    <div class="stat"><small>LIVE P&L</small><strong>${pnl == null ? "—" : `${pnl >= 0 ? "+" : ""}${pnl.toFixed(2)}%`}</strong></div>
    <div class="stat"><small>SL / TP</small><strong>${Number(state.activeSl || state.sl || 1.6).toFixed(2)}% / ${Number(state.activeTp || state.tp || 2.4).toFixed(2)}%</strong></div>
    <div class="stat"><small>BOT STATUS</small><strong>${botStatusLabel()}</strong></div>
    <div class="stat"><small>BATTERY</small><strong>${battery ? battery.label : "Browser · no Android battery status"}</strong></div>
  `;
  const note = $("#botScanNote");
  if (note) note.textContent = state.botNote || "Scanner idle.";
}

function renderTrade() {
  const coinList = $("#coinList");
  if (!coinList) return;
  coinList.innerHTML = (market?.coins || []).map((c) => `
    <button type="button" class="coin-row ${c.symbol === chartSymbol ? "active" : ""}" data-coin="${c.symbol}">
      <div class="coin-id">${mediaImg(COIN_LOGOS[c.symbol], `${c.base} logo`, "coin-logo")}<strong>${escapeHtml(c.base)}</strong><div class="muted">${c.symbol}</div></div>
      <div class="coin-px spark">
        <div class="coin-price">${fmt(c.priceUsd)}</div>
        <span class="chg-badge ${c.changePct >= 0 ? "up" : "down"}">${c.changePct >= 0 ? "+" : ""}${Number(c.changePct).toFixed(2)}%</span>
      </div>
    </button>
  `).join("") || '<p class="muted">No prices yet.</p>';
  hydrateMedia(coinList);

  $("#marketMeta").textContent = market
    ? `${liveUpdatedLabel(market.updatedAt)} · ${market.source} · ${fxLabel(market)}`
    : "Fetching live prices…";

  const ready = exchangeReady();
  const live = liveModeOn();
  $("#tradeModePill").textContent = live ? "[LIVE] REAL EXCHANGE" : "[PAPER] SIMULATED FILLS";
  $("#tradeModePill").classList.toggle("ready", ready);
  $("#tradeModePill").classList.toggle("live", live);
  $("#tradeModeNote").textContent = live
    ? "Live Mode is on. SHADOW sends real signed exchange orders, never falls back to paper, and labels every Telegram alert [LIVE]."
    : "Paper Mode is on. Real market prices, simulated fills, and Telegram alerts labeled [PAPER].";

  $("#paperModeBtn")?.classList.toggle("active", !state.liveMode);
  $("#liveModeBtn")?.classList.toggle("active", Boolean(state.liveMode));

  const warn = $("#spotBalanceWarn");
  if (warn) {
    const minNeed = Number(state.spotMinNotional) || TRADE_DEFAULTS.minNotional;
    const usdt = Number(state.spotUsdt);
    const show = live && Number.isFinite(usdt) && usdt < minNeed;
    warn.hidden = !show;
    warn.textContent = show
      ? `Spot USDT ${usdt.toFixed(3)} is below the ${minNeed.toFixed(2)} USDT minimum. Live buys wait until the wallet is funded.`
      : "";
  }

  $("#pnlStats").innerHTML = `
    <div class="stat"><small>${live ? "LIVE DAY PNL" : "PAPER CASH"}</small><strong>${live ? state.dayPnl.toFixed(2) : fmt(state.cash)}</strong></div>
    <div class="stat"><small>DAY PNL</small><strong class="${state.dayPnl >= 0 ? "up" : "down"}">${state.dayPnl.toFixed(2)}</strong></div>
    <div class="stat"><small>${live ? "SPOT USDT" : "OPEN"}</small><strong>${live ? (Number.isFinite(Number(state.spotUsdt)) ? Number(state.spotUsdt).toFixed(3) : "—") : state.positions.length}</strong></div>
  `;
  renderHeartbeat();

  $("#openPositions").innerHTML = state.positions.map((p) => `
    <div class="trade-row">
      <div><strong>${p.side.toUpperCase()} ${p.symbol}</strong><div class="muted">${p.venue === "live" ? "[LIVE]" : "[PAPER]"} · Entry ${p.entry.toFixed(2)} · TP ${p.tp}% · SL ${p.sl}% · BE ${p.beArmed ? "ON" : "wait"} · Trail ${p.trailArmed ? "ON" : p.trailEnabled === false ? "off" : `${p.trail}%`}</div></div>
      <div>${fmt(priceOf(p.symbol))}</div>
    </div>
  `).join("") || '<p class="muted">No open positions.</p>';

  $("#tradeHistory").innerHTML = state.history.slice(0, 8).map((h) => `
    <div class="trade-row">
      <div><strong>${h.side.toUpperCase()} ${h.symbol}</strong><div class="muted">${h.reason} · ${h.venue === "live" ? "[LIVE]" : "[PAPER]"} · ${new Date(h.at).toLocaleTimeString()}</div></div>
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
    applyAutoTune(Object.values(state.lastPrices).length ? (state.ticks[state.pair] || []) : []);
    if (liveModeOn() && exchangeReady()) await fetchSpotBalance();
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
  if ($("#tradeTrailEnabled")) $("#tradeTrailEnabled").checked = state.trailEnabled !== false;
  if ($("#tradeBe")) $("#tradeBe").value = state.beTrigger;
  if ($("#tradeCooldown")) $("#tradeCooldown").value = state.cooldownHours;
  if ($("#tradeTrendFilter")) $("#tradeTrendFilter").checked = state.trendFilter !== false;
  if ($("#tradeAutoTune")) $("#tradeAutoTune").checked = state.autoTune !== false;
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
    toast(state.auto ? `Auto-trade ON · ${liveModeOn() ? "[LIVE]" : "[PAPER]"} mode` : "Auto-trade OFF");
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
    state.tp = Number($("#tradeTp").value) || TRADE_DEFAULTS.tp;
    state.sl = Number($("#tradeSl").value) || TRADE_DEFAULTS.sl;
    state.trail = Number($("#tradeTrail").value) || TRADE_DEFAULTS.trail;
    state.trailEnabled = $("#tradeTrailEnabled") ? $("#tradeTrailEnabled").checked : true;
    state.beTrigger = Number($("#tradeBe")?.value) || TRADE_DEFAULTS.beTrigger;
    state.cooldownHours = Number($("#tradeCooldown")?.value) || TRADE_DEFAULTS.cooldownHours;
    state.trendFilter = $("#tradeTrendFilter") ? $("#tradeTrendFilter").checked : true;
    state.autoTune = $("#tradeAutoTune") ? $("#tradeAutoTune").checked : true;
    state.dailyMaxLoss = Number($("#dailyMaxLoss").value) || 50;
    state.dailyTarget = Number($("#dailyTarget").value) || 40;
    for (const pos of state.positions) {
      pos.tp = state.tp;
      pos.sl = state.sl;
      pos.trail = state.trail;
      pos.trailEnabled = state.trailEnabled;
      pos.beTrigger = state.beTrigger;
      pos.trailActivate = state.trailActivate;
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

  $("#btnTradeRefresh")?.addEventListener("click", () => {
    refreshMarket();
    refreshChart();
  });
  $("#btnBatteryUnrestricted")?.addEventListener("click", () => {
    try {
      nativeBridge()?.requestUnrestrictedBattery?.();
      toast("Allow unrestricted battery so Auto-Trade can survive Doze and OEM killers.");
    } catch {
      toast("Open Android Settings → Apps → SHADOW → Battery → Unrestricted.");
    }
    renderHeartbeat();
  });
  window.addEventListener("shadow:tab", (event) => {
    if (event.detail === "trade") {
      refreshMarket();
      refreshChart();
    }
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
