import test from "node:test";
import assert from "node:assert/strict";
import {
  enrichPlan,
  parseAirtelPostpaidHtml,
  parseDataGb,
  parseValidityDays,
  parseViPostpaidHtml,
  parseViPrepaidLdJson,
  recommendPlans
} from "../src/services/rechargePlans.js";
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

test("freshness helper labels live updated age", () => {
  const now = Date.parse("2026-12-28T12:00:00Z");
  assert.equal(liveUpdatedLabel("2026-12-28T11:58:00Z", now), "Live · Updated 2m ago");
  assert.equal(isStale("2026-12-28T11:00:00Z", 6 * 60 * 60_000, now), false);
  assert.equal(isStale("2026-12-28T05:00:00Z", 6 * 60 * 60_000, now), true);
});
