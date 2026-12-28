export const TRADE_DEFAULTS = {
  tp: 2.4,
  sl: 1.6,
  trail: 0.7,
  trailEnabled: true,
  trailActivate: 1.2,
  beTrigger: 0.8,
  beOffset: 0.15,
  cooldownHours: 2,
  trendFilter: true,
  minNotional: 5.5,
  feeRoundTripPct: 0.2,
  balanceUseRatio: 0.98
};

export function venueTag(live) {
  return live ? "LIVE" : "PAPER";
}

export function reasonLabel(reason) {
  const key = String(reason || "").toLowerCase();
  if (key === "tp" || key === "take profit") return "Take Profit";
  if (key === "sl" || key === "stop loss") return "Stop Loss";
  if (key === "trail" || key === "trailing sl") return "Trailing SL";
  if (key === "be" || key === "break-even sl" || key === "breakeven") return "Break-Even SL";
  if (key === "signal" || key === "momentum" || key === "dip" || key === "grid") return "Signal";
  if (key === "manual-close" || key === "manual") return "Signal";
  if (key === "quick-buy" || key === "quick-sell") return "Signal";
  return reason ? String(reason) : "Signal";
}

export function formatTradeAlert({
  live = false,
  background = false,
  side,
  symbol,
  price,
  reason,
  entry,
  exit,
  pnlPct,
  pnlUsd
} = {}) {
  const prefix = background
    ? `SHADOW [${venueTag(live)}] BG Trade`
    : `SHADOW [${venueTag(live)}] Trade`;
  const px = Number(price);
  const pxText = Number.isFinite(px) ? px.toFixed(2) : "—";
  const sideText = String(side || "").toUpperCase();
  if (sideText === "SELL" && Number.isFinite(Number(entry)) && Number.isFinite(Number(exit))) {
    const pct = Number(pnlPct);
    const usd = Number(pnlUsd);
    const pctText = `${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%`;
    const usdText = `${usd >= 0 ? "+" : ""}${usd.toFixed(2)} USDT`;
    return `${prefix}: SELL ${symbol} @ ${Number(exit).toFixed(2)} · Entry ${Number(entry).toFixed(2)} · Exit ${Number(exit).toFixed(2)} · P&L ${pctText} · ${usdText} net of ~0.2% fees · ${reasonLabel(reason)}`;
  }
  const why = reason ? ` · ${reasonLabel(reason)}` : "";
  return `${prefix}: ${sideText} ${symbol} @ ${pxText}${why}`;
}

export function formatLiveFailureAlert({ live = true, background = false, action = "order", reason } = {}) {
  const prefix = background
    ? `SHADOW [${venueTag(live)}] BG Trade`
    : `SHADOW [${venueTag(live)}] Trade`;
  return `${prefix}: ${action} failed · ${reason || "Live order rejected."}`;
}

export function formatMinBalanceAlert({ live = true, background = false, available, minNotional = TRADE_DEFAULTS.minNotional } = {}) {
  const prefix = background
    ? `SHADOW [${venueTag(live)}] BG Trade`
    : `SHADOW [${venueTag(live)}] Trade`;
  const have = Number(available);
  const need = Number(minNotional);
  return `${prefix}: Live BUY skipped · Spot USDT ${Number.isFinite(have) ? have.toFixed(3) : "—"} available, need at least ${need.toFixed(2)} USDT. Waiting until balance is sufficient.`;
}

export function realizedPnl({
  side = "buy",
  entry,
  exit,
  qty,
  notional,
  feePct = TRADE_DEFAULTS.feeRoundTripPct
} = {}) {
  const dir = String(side).toLowerCase() === "sell" ? -1 : 1;
  const entryPx = Number(entry) || 0;
  const exitPx = Number(exit) || 0;
  const quantity = Number(qty) || 0;
  const grossUsd = (exitPx - entryPx) * quantity * dir;
  const grossPct = entryPx > 0 ? ((exitPx - entryPx) / entryPx) * 100 * dir : 0;
  const basis = Number(notional) > 0 ? Number(notional) : entryPx * quantity;
  const feesUsd = basis * (Number(feePct) / 100);
  return {
    grossUsd,
    grossPct,
    feesUsd,
    netUsd: grossUsd - feesUsd,
    netPct: grossPct - Number(feePct)
  };
}

export function initialStopPrice(entry, slPct, side = "buy") {
  const px = Number(entry) || 0;
  const sl = Math.max(0.1, Number(slPct) || TRADE_DEFAULTS.sl);
  if (String(side).toLowerCase() === "sell") return px * (1 + sl / 100);
  return px * (1 - sl / 100);
}

export function updatePositionRisk(pos, price, cfg = {}) {
  const side = String(pos.side || "buy").toLowerCase();
  const entry = Number(pos.entry) || Number(price) || 0;
  const px = Number(price) || entry;
  const sl = Number(cfg.sl ?? pos.sl ?? TRADE_DEFAULTS.sl);
  const beTrigger = Number(cfg.beTrigger ?? pos.beTrigger ?? TRADE_DEFAULTS.beTrigger);
  const beOffset = Number(cfg.beOffset ?? pos.beOffset ?? TRADE_DEFAULTS.beOffset);
  const trailEnabled = cfg.trailEnabled ?? pos.trailEnabled ?? TRADE_DEFAULTS.trailEnabled;
  const trailActivate = Number(cfg.trailActivate ?? pos.trailActivate ?? TRADE_DEFAULTS.trailActivate);
  const trailPct = Number(cfg.trail ?? pos.trail ?? TRADE_DEFAULTS.trail);
  const peak = side === "buy"
    ? Math.max(Number(pos.peak) || entry, px)
    : Math.min(Number(pos.peak) || entry, px);
  const move = entry > 0 ? ((px - entry) / entry) * 100 * (side === "buy" ? 1 : -1) : 0;
  const peakMove = entry > 0 ? ((peak - entry) / entry) * 100 * (side === "buy" ? 1 : -1) : 0;
  let stopPrice = Number(pos.stopPrice) || initialStopPrice(entry, sl, side);
  let beArmed = Boolean(pos.beArmed);
  let trailArmed = Boolean(pos.trailArmed);

  if (move >= beTrigger || peakMove >= beTrigger) {
    beArmed = true;
    const beStop = side === "buy"
      ? entry * (1 + beOffset / 100)
      : entry * (1 - beOffset / 100);
    stopPrice = side === "buy" ? Math.max(stopPrice, beStop) : Math.min(stopPrice, beStop);
  }

  if (trailEnabled && (peakMove >= trailActivate || move >= trailActivate)) {
    trailArmed = true;
    const trailStop = side === "buy"
      ? peak * (1 - trailPct / 100)
      : peak * (1 + trailPct / 100);
    stopPrice = side === "buy" ? Math.max(stopPrice, trailStop) : Math.min(stopPrice, trailStop);
  }

  return {
    ...pos,
    peak,
    stopPrice,
    beArmed,
    trailArmed,
    sl,
    beTrigger,
    beOffset,
    trail: trailPct,
    trailEnabled,
    trailActivate
  };
}

export function evaluateExit(pos, price, cfg = {}) {
  const next = updatePositionRisk(pos, price, cfg);
  const side = String(next.side || "buy").toLowerCase();
  const px = Number(price) || 0;
  const entry = Number(next.entry) || px;
  const tp = Number(cfg.tp ?? next.tp ?? TRADE_DEFAULTS.tp);
  const move = entry > 0 ? ((px - entry) / entry) * 100 * (side === "buy" ? 1 : -1) : 0;
  if (tp > 0 && move >= tp) {
    return { close: true, reason: "tp", position: next, move };
  }
  const hitStop = side === "buy" ? px <= Number(next.stopPrice) : px >= Number(next.stopPrice);
  if (hitStop) {
    const reason = next.trailArmed ? "trail" : next.beArmed ? "be" : "sl";
    return { close: true, reason, position: next, move };
  }
  return { close: false, reason: null, position: next, move };
}

export function ema(values, period) {
  const list = (values || []).map(Number).filter((n) => Number.isFinite(n) && n > 0);
  if (list.length < period) return null;
  const k = 2 / (period + 1);
  let value = list.slice(0, period).reduce((sum, n) => sum + n, 0) / period;
  for (let i = period; i < list.length; i += 1) {
    value = list[i] * k + value * (1 - k);
  }
  return value;
}

export function trendAllowsBuy({ closes = [], strategy = "momentum", enabled = true } = {}) {
  if (!enabled) return { ok: true, reason: "Trend filter off" };
  const list = (closes || []).map(Number).filter((n) => Number.isFinite(n) && n > 0);
  if (list.length < 22) return { ok: true, reason: "Trend filter warming up" };
  const last = list[list.length - 1];
  const lookback = list[Math.max(0, list.length - 8)];
  const change = lookback > 0 ? ((last - lookback) / lookback) * 100 : 0;
  const fast = ema(list, 9);
  const slow = ema(list, 21);
  const fallingKnife = change <= -1.8;
  const downtrend = fast != null && slow != null && fast < slow && last < slow;
  if (fallingKnife) {
    return { ok: false, reason: `Falling knife · 15m Δ ${change.toFixed(2)}%`, change, fast, slow };
  }
  if (downtrend && strategy !== "dip") {
    return { ok: false, reason: `Downtrend filter · EMA9 below EMA21 · Δ ${change.toFixed(2)}%`, change, fast, slow };
  }
  if (downtrend && strategy === "dip" && change <= -1.2) {
    return { ok: false, reason: `Dip blocked · sharp 15m dump Δ ${change.toFixed(2)}%`, change, fast, slow };
  }
  return { ok: true, reason: "Trend OK", change, fast, slow };
}

export function cooldownUntil(now, hours = TRADE_DEFAULTS.cooldownHours) {
  return Number(now) + Math.max(0, Number(hours) || 0) * 60 * 60 * 1000;
}

export function isCoolingDown(cooldowns, symbol, now = Date.now()) {
  const until = Number(cooldowns?.[symbol] || 0);
  return until > Number(now);
}

export function remainingCooldownMs(cooldowns, symbol, now = Date.now()) {
  return Math.max(0, Number(cooldowns?.[symbol] || 0) - Number(now));
}

export function realizedVolPct(closes = []) {
  const list = (closes || []).map(Number).filter((n) => Number.isFinite(n) && n > 0);
  if (list.length < 8) return null;
  let sum = 0;
  let count = 0;
  for (let i = 1; i < list.length; i += 1) {
    sum += Math.abs((list[i] - list[i - 1]) / list[i - 1]) * 100;
    count += 1;
  }
  return count ? sum / count : null;
}

export function autoTuneRisk({
  closes = [],
  fearGreed = null,
  btcChangePct = null,
  enabled = true
} = {}) {
  const base = {
    sl: TRADE_DEFAULTS.sl,
    tp: TRADE_DEFAULTS.tp,
    trail: TRADE_DEFAULTS.trail,
    beTrigger: TRADE_DEFAULTS.beTrigger,
    cooldownHours: TRADE_DEFAULTS.cooldownHours,
    vol: realizedVolPct(closes),
    regime: "normal",
    tuned: false
  };
  if (!enabled) return base;
  const vol = base.vol;
  let sl = 1.6;
  let tp = 2.4;
  let trail = 0.7;
  let cooldownHours = 2;
  let regime = "normal";
  if (vol != null && vol < 0.22) {
    regime = "calm";
    sl = 1.5;
    tp = 2.2;
    trail = 0.6;
    cooldownHours = 1.5;
  } else if (vol != null && vol > 0.55) {
    regime = "volatile";
    sl = 1.8;
    tp = 2.8;
    trail = 0.8;
    cooldownHours = 3;
  }
  const fng = Number(fearGreed);
  if (Number.isFinite(fng) && fng <= 25) {
    sl = Math.min(1.8, sl + 0.1);
    cooldownHours = Math.min(4, cooldownHours + 0.5);
    regime = `${regime}+fear`;
  }
  if (Number.isFinite(fng) && fng >= 70 && Number(btcChangePct) > 0) {
    tp = Math.min(3.2, Number((tp + 0.2).toFixed(2)));
    regime = `${regime}+greed`;
  }
  return {
    sl: Number(sl.toFixed(2)),
    tp: Number(tp.toFixed(2)),
    trail: Number(trail.toFixed(2)),
    beTrigger: TRADE_DEFAULTS.beTrigger,
    cooldownHours: Number(cooldownHours.toFixed(2)),
    vol,
    regime,
    tuned: true
  };
}

export function sizeLiveBuyQuote({
  requested,
  maxOrderUsdt,
  freeUsdt,
  minNotional = TRADE_DEFAULTS.minNotional,
  useRatio = TRADE_DEFAULTS.balanceUseRatio
} = {}) {
  const minNeed = Math.max(TRADE_DEFAULTS.minNotional, Number(minNotional) || TRADE_DEFAULTS.minNotional);
  const free = Math.max(0, Number(freeUsdt) || 0);
  const cap = Math.max(minNeed, Number(maxOrderUsdt) || 50);
  const want = Math.max(0, Number(requested) || 0);
  const spendable = Math.floor(free * useRatio * 100) / 100;
  if (free < minNeed || spendable < minNeed) {
    return {
      ok: false,
      code: "INSUFFICIENT_MIN_NOTIONAL",
      quoteOrderQty: 0,
      freeUsdt: free,
      minNotional: minNeed,
      reason: `Available Spot USDT is ${free.toFixed(3)}. Need at least ${minNeed.toFixed(2)} USDT.`
    };
  }
  const quote = Math.min(want > 0 ? want : cap, cap, spendable);
  const rounded = Math.floor(quote * 100) / 100;
  if (rounded < minNeed) {
    return {
      ok: false,
      code: "INSUFFICIENT_MIN_NOTIONAL",
      quoteOrderQty: 0,
      freeUsdt: free,
      minNotional: minNeed,
      reason: `Sized live BUY ${rounded.toFixed(2)} USDT is below the ${minNeed.toFixed(2)} USDT minimum.`
    };
  }
  return {
    ok: true,
    quoteOrderQty: rounded,
    freeUsdt: free,
    minNotional: minNeed,
    spendable
  };
}
