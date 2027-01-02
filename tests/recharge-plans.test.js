import test from "node:test";
import assert from "node:assert/strict";
import {
  enrichPlan,
  parseAirtelPostpaidHtml,
  parseDataGb,
  parseValidityDays,
  parseViPostpaidHtml,
  parseRechargeComparePlans,
  parseViPrepaidLdJson,
  recommendPlans
} from "../src/services/rechargePlans.js";
import { decodeEntities, escapeHtml } from "../public/js/core.js";
import {
  cycleStartMs,
  latestPlanFromAlerts,
  planFromTelecomAlert,
  shouldReplacePlan,
  usagePercent
} from "../public/js/recharge-plan.js";
import { cleanDealTitle } from "../src/services/deals.js";
import { stripHtml } from "../src/services/aiFeed.js";
import { liveUpdatedLabel, isStale } from "../public/js/freshness.js";

const VI_PREPAID_FIXTURE = `
<script type="application/ld+json">{"@type":"Product","name":"Vi ₹299 Prepaid Recharge Plan","offers":{"price":"299"},"additionalProperty":[{"@type":"PropertyValue","name":"Validity","value":"28 days"},{"@type":"PropertyValue","name":"Benefit: Data","value":"1 GB/day"}]}</script>
<script type="application/ld+json">{"@type":"Product","name":"Vi ₹200 Prepaid Recharge Plan","offers":{"price":"200"},"additionalProperty":[{"@type":"PropertyValue","name":"Validity","value":"28 days"},{"@type":"PropertyValue","name":"Benefit: Data","value":"30 GB 4G data"}]}</script>
`;

test("Vi prepaid JSON-LD parser reads live price, validity, and data", () => {
  const plans = parseViPrepaidLdJson(VI_PREPAID_FIXTURE, "https://www.myvi.in/prepaid/best-prepaid-plans");
  assert.equal(plans.length, 2);
  const plan = plans.find((row) => row.priceInr === 299);
  assert.equal(plan.validityDays, 28);
  assert.equal(plan.dailyGb, 1);
  assert.equal(plan.costPerDay, Number((299 / 28).toFixed(2)));
  assert.ok(plan.costPerGb > 0);
});

test("Vi postpaid parser reads Vi Max prices and data from live HTML", () => {
  const html = "Vi Max ₹ 451 Postpaid Plan Data – 50GB + 50GB Additional Data Vi Max ₹ 551 Postpaid Plan Data – 90GB Data";
  const plans = parseViPostpaidHtml(html, "https://www.myvi.in/postpaid/vi-postpaid-plans");
  assert.equal(plans.length, 2);
  assert.equal(plans[0].priceInr, 451);
  assert.equal(plans[0].totalGb, 100);
  assert.equal(plans[1].totalGb, 90);
});

test("Airtel postpaid parser keeps individual unlimited plan prices only", () => {
  const html = "The ₹499 unlimited postpaid plan includes unlimited 4G and 5G data. approximately ₹375 per member.";
  const plans = parseAirtelPostpaidHtml(html, "https://www.airtel.in/myplan-infinity/");
  assert.equal(plans.length, 1);
  assert.equal(plans[0].priceInr, 499);
  assert.equal(plans[0].unlimited, true);
});

test("plan ranking recommends a live plan that covers daily usage", () => {
  const plans = [
    enrichPlan({ id: "a", priceInr: 200, validityDays: 28, totalGb: 30, dailyGb: 30 / 28 }),
    enrichPlan({ id: "b", priceInr: 299, validityDays: 28, totalGb: 28, dailyGb: 1 }),
    enrichPlan({ id: "c", priceInr: 399, validityDays: 28, totalGb: 56, dailyGb: 2 })
  ];
  const ranked = recommendPlans(plans, 1.4);
  assert.equal(ranked.bestValueId, "c");
  assert.equal(ranked.plans.find((plan) => plan.id === "c").bestValue, true);
  const fallback = recommendPlans(plans, null);
  assert.equal(fallback.bestValueId, "a");
});

test("validity and data parsers understand day, month, and per-day packs", () => {
  assert.equal(parseValidityDays("28 days"), 28);
  assert.equal(parseValidityDays("1 month"), 30);
  assert.equal(parseDataGb("1.5 GB/day", 28).totalGb, 42);
  assert.equal(parseDataGb("unlimited data", 30).unlimited, true);
});

test("rechargecompare parser keeps the source date and daily data", () => {
  const html = `
    <p>Last updated <time datetime="2026-12-27">27 Dec 2026</time></p>
    <article><button aria-label="Jio ₹299, view details">₹299</button><span>Data</span><strong>1.5 GB<small>/day</small></strong><span>Validity</span><strong>28 days</strong></article>
    <article><button aria-label="Jio ₹189, view details">₹189</button><span>Data</span><strong>No data</strong><span>Validity</span><strong>28 days</strong></article>
  `;
  const parsed = parseRechargeComparePlans(html, "jio", "prepaid", "https://www.rechargecompare.com/jio/");
  assert.equal(parsed.sourceDate, "2026-12-27");
  assert.equal(parsed.plans.length, 2);
  assert.equal(parsed.plans[0].dailyGb, 1.5);
  assert.equal(parsed.plans[0].sourceKind, "third-party");
  assert.equal(parsed.plans[1].totalGb, null);
});

test("telecom notifications fill a plan and ignore promotions", () => {
  const plan = planFromTelecomAlert({
    category: "telecom_usage",
    service: "Airtel",
    amount: "299",
    dueDate: "2027-01-25",
    title: "Airtel",
    body: "Recharge successful for ₹299. Validity ends on 25-Jan-2027.",
    timestamp: Date.parse("2027-01-02T04:00:00Z")
  });
  assert.equal(plan.operatorKey, "airtel");
  assert.equal(plan.dueDate, "2027-01-25");
  assert.equal(plan.price, "₹299");
  assert.equal(plan.sourceLabel, "Operator notification");
  assert.equal(planFromTelecomAlert({
    category: "telecom_usage",
    service: "Jio",
    title: "Jio",
    body: "Limited offer: recharge now and get cashback",
    timestamp: Date.now()
  }), null);
  const latest = latestPlanFromAlerts([
    { category: "telecom_usage", service: "Vi", dueDate: "2027-01-10", title: "Vi", body: "Plan expires on 10-Jan-2027", timestamp: 1 },
    { category: "telecom_usage", service: "Airtel", dueDate: "2027-01-25", title: "Airtel", body: "Recharge successful for ₹299. Validity ends on 25-Jan-2027.", timestamp: 2, amount: "299" }
  ]);
  assert.equal(latest.operatorKey, "airtel");
  assert.equal(shouldReplacePlan({ source: "manual", savedAt: "2027-01-03T00:00:00Z" }, plan), false);
});

test("usage percent uses the plan cycle and stays empty when the period is unknown", () => {
  assert.equal(cycleStartMs({ dueDate: "2027-01-25", validityDays: 28 }), Date.parse("2026-12-28T00:00:00+05:30"));
  assert.equal(cycleStartMs({ dueDate: "2027-01-25" }), null);
  assert.equal(usagePercent(1.5, 2), 75);
  assert.equal(usagePercent(1.5, 0), null);
});

test("HTML entities decode before display escaping", () => {
  assert.equal(decodeEntities("PHILIPS (55&#34;)"), 'PHILIPS (55")');
  assert.equal(escapeHtml("PHILIPS (55&#34;)"), "PHILIPS (55&quot;)");
  assert.equal(stripHtml("India&nbsp;&nbsp;headline &amp; more"), "India headline & more");
  assert.equal(cleanDealTitle("PHILIPS (55&#34;) LED"), 'PHILIPS (55") LED');
});

test("freshness helper labels live updated age", () => {
  const now = Date.parse("2026-12-28T12:00:00Z");
  assert.equal(liveUpdatedLabel("2026-12-28T11:58:00Z", now), "Live · Updated 2m ago");
  assert.equal(isStale("2026-12-28T11:00:00Z", 6 * 60 * 60_000, now), false);
  assert.equal(isStale("2026-12-28T05:00:00Z", 6 * 60 * 60_000, now), true);
});
