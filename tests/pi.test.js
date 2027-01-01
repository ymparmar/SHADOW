import test from "node:test";
import assert from "node:assert/strict";
import { alertPriority, buildInsights } from "../public/js/pi-engine.js";

test("P.I. cards use only real quantified signals", () => {
  const cards = buildInsights({
    spentToday: 200,
    usualDailySpend: 500,
    sleepMin: 310,
    billDue: { amount: 650, daysUntil: 1, service: "Electricity" },
    topSocial: { name: "Instagram", minutes: 160, averageMin: 120 },
    btcMovePct: -3,
    botPosition: "BTC paper"
  });
  assert.equal(cards.length, 5);
  assert.match(cards.find((card) => card.kind === "spend").title, /₹300/);
  assert.match(cards.find((card) => card.kind === "sleep").title, /5h 10m/);
  assert.match(cards.find((card) => card.kind === "bill").title, /₹650/);
  assert.match(cards.find((card) => card.kind === "usage").title, /40m over/);
  assert.match(cards.find((card) => card.kind === "trade").title, /does not|holds BTC paper|-3.0%/);
  assert.equal(buildInsights({}).length, 0);
});

test("dismissals hide a repeated P.I. card", () => {
  const cards = buildInsights({ sleepMin: 300 }, { sleep: 2 });
  assert.equal(cards.length, 0);
});

test("alert priority skips OTP and keeps quiet hours quiet", () => {
  assert.equal(alertPriority({ kind: "money", text: "OTP 112233 do not share", quiet: false }).action, "skip");
  assert.equal(alertPriority({ kind: "bill", text: "Bill due", quiet: false }).action, "heads-up");
  assert.equal(alertPriority({ kind: "bill", text: "Bill due", quiet: true }).action, "digest");
  assert.equal(alertPriority({ kind: "promo", text: "Sale", quiet: false }).action, "skip");
});
