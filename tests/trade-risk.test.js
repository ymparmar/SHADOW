import test from "node:test";
import assert from "node:assert/strict";
import {
  autoTuneRisk,
  evaluateExit,
  formatLiveFailureAlert,
  formatMinBalanceAlert,
  formatTradeAlert,
  isCoolingDown,
  realizedPnl,
  sizeLiveBuyQuote,
  trendAllowsBuy,
  updatePositionRisk
} from "../public/js/trade-risk.js";
import { isNewerVersion, pickBestUpdate } from "../public/js/updater.js";

test("trade alerts always start with [LIVE] or [PAPER]", () => {
  const liveBuy = formatTradeAlert({ live: true, background: true, side: "BUY", symbol: "BTCUSDT", price: 64000 });
  const paperSell = formatTradeAlert({
    live: false,
    background: true,
    side: "SELL",
    symbol: "SOLUSDT",
    price: 140,
    entry: 138,
    exit: 140,
    pnlPct: 1.25,
    pnlUsd: 0.42,
    reason: "trail"
  });
  assert.match(liveBuy, /^SHADOW \[LIVE\] BG Trade: BUY BTCUSDT/);
  assert.match(paperSell, /^SHADOW \[PAPER\] BG Trade: SELL SOLUSDT/);
  assert.match(paperSell, /Entry 138\.00/);
  assert.match(paperSell, /P&L \+1\.25%/);
  assert.match(paperSell, /Trailing SL/);
  assert.match(formatLiveFailureAlert({ live: true, background: true, reason: "Account has insufficient balance" }), /^SHADOW \[LIVE\]/);
  assert.match(formatMinBalanceAlert({ available: 4.129, minNotional: 5.5 }), /4\.129/);
  assert.match(formatMinBalanceAlert({ available: 4.129, minNotional: 5.5 }), /5\.50/);
});

test("live buy sizing uses 98% of free USDT and blocks below $5.50", () => {
  const low = sizeLiveBuyQuote({ requested: 50, maxOrderUsdt: 50, freeUsdt: 4.129, minNotional: 5.5 });
  assert.equal(low.ok, false);
  assert.equal(low.code, "INSUFFICIENT_MIN_NOTIONAL");
  const sized = sizeLiveBuyQuote({ requested: 50, maxOrderUsdt: 50, freeUsdt: 20, minNotional: 5.5 });
  assert.equal(sized.ok, true);
  assert.equal(sized.quoteOrderQty, 19.6);
});

test("break-even and trailing stop protect winners", () => {
  let pos = {
    side: "buy",
    entry: 100,
    peak: 100,
    sl: 1.6,
    tp: 2.4,
    trail: 0.7,
    trailEnabled: true,
    trailActivate: 1.2,
    beTrigger: 0.8,
    beOffset: 0.15
  };
  pos = updatePositionRisk(pos, 100.9, pos);
  assert.equal(pos.beArmed, true);
  assert.ok(pos.stopPrice >= 100.15);
  const beHit = evaluateExit(pos, 100.1, pos);
  assert.equal(beHit.close, true);
  assert.equal(beHit.reason, "be");

  pos = updatePositionRisk({ ...pos, beArmed: false, trailArmed: false, peak: 100, stopPrice: 98.4 }, 101.5, pos);
  assert.equal(pos.trailArmed, true);
  const trailHit = evaluateExit(pos, 100.7, pos);
  assert.equal(trailHit.close, true);
  assert.equal(trailHit.reason, "trail");
});

test("hard stop still fires before break-even is armed", () => {
  const pos = { side: "buy", entry: 100, peak: 100, sl: 1.6, tp: 2.4, trailEnabled: true };
  const hit = evaluateExit(pos, 98.3, pos);
  assert.equal(hit.close, true);
  assert.equal(hit.reason, "sl");
});

test("trend filter blocks falling-knife buys", () => {
  const dump = Array.from({ length: 30 }, (_, i) => 100 - i * 0.8);
  const blocked = trendAllowsBuy({ closes: dump, strategy: "momentum", enabled: true });
  assert.equal(blocked.ok, false);
  const up = Array.from({ length: 30 }, (_, i) => 100 + i * 0.4);
  const allowed = trendAllowsBuy({ closes: up, strategy: "momentum", enabled: true });
  assert.equal(allowed.ok, true);
});

test("cooldown map blocks the same pair until expiry", () => {
  const now = 1_000_000;
  assert.equal(isCoolingDown({ BTCUSDT: now + 1000 }, "BTCUSDT", now), true);
  assert.equal(isCoolingDown({ BTCUSDT: now - 1 }, "BTCUSDT", now), false);
});

test("realized P&L subtracts 0.2% round-trip fees", () => {
  const pnl = realizedPnl({ side: "buy", entry: 100, exit: 101, qty: 1, notional: 100 });
  assert.equal(Number(pnl.netPct.toFixed(2)), 0.8);
  assert.equal(Number(pnl.netUsd.toFixed(2)), 0.8);
});

test("self-tune widens risk in volatile tape and tightens it when calm", () => {
  const calm = Array.from({ length: 24 }, (_, i) => 100 + (i % 2) * 0.05);
  const hot = Array.from({ length: 24 }, (_, i) => 100 + (i % 2 === 0 ? 1.4 : -1.2) * i * 0.08);
  const calmTune = autoTuneRisk({ closes: calm, fearGreed: 50, btcChangePct: 0.2, enabled: true });
  const hotTune = autoTuneRisk({ closes: hot, fearGreed: 18, btcChangePct: -2.4, enabled: true });
  assert.equal(calmTune.sl, 1.5);
  assert.ok(hotTune.sl >= 1.7);
  assert.ok(hotTune.cooldownHours >= 3);
  assert.equal(isNewerVersion("7.3.1", "7.3.0"), true);
  assert.equal(isNewerVersion("7.3.0", "7.3.0"), false);
});

test("same-version updater merge keeps the GitHub APK URL", () => {
  const best = pickBestUpdate([
    {
      version: "7.3.0",
      versionCode: 73,
      notes: "",
      apkUrl: "",
      source: "https://ymparmar.github.io/SHADOW/version.json"
    },
    {
      version: "7.3.0",
      versionCode: 0,
      notes: "GitHub release notes",
      apkUrl: "https://github.com/ymparmar/SHADOW/releases/latest/download/SHADOW-app-debug.apk",
      source: "github-releases"
    }
  ]);
  assert.equal(best.version, "7.3.0");
  assert.equal(best.versionCode, 73);
  assert.equal(best.apkUrl, "https://github.com/ymparmar/SHADOW/releases/latest/download/SHADOW-app-debug.apk");
  assert.equal(best.notes, "GitHub release notes");
  assert.equal(best.source, "github-releases");
});
