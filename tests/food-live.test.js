import test from "node:test";
import assert from "node:assert/strict";
import { searchFood } from "../src/services/food.js";
import { searchDeals } from "../src/services/deals.js";
import { reverseGeocode } from "../src/services/geo.js";

test("food search returns live coupons or labeled app links without fake prices", { timeout: 40000 }, async () => {
  const data = await searchFood("biryani");
  assert.equal(data.mode, "food");
  assert.equal(data.query, "biryani");
  assert.ok(data.fallbacks.length >= 6);
  for (const item of data.items || []) {
    if (item.priceInr != null) assert.ok(item.priceInr > 0);
  }
  for (const coupon of data.coupons || []) {
    assert.ok(coupon.title);
    assert.ok(coupon.store);
    assert.doesNotMatch(coupon.title, /CouponName/);
    assert.ok(coupon.dateLabel, `${coupon.title} missing source date`);
  }
  assert.ok((data.coupons || []).length > 0 || data.fallbacks.length > 0);
  if (!(data.coupons || []).some((coupon) => /biryani/i.test(coupon.title))) {
    assert.equal(data.couponMatched, false);
    assert.ok(Array.isArray(data.otherCoupons));
    if (!(data.items || []).length) assert.match(data.note, /No current offers matching "biryani"/);
    else assert.match(data.note, /never invent prices/);
  }
});

test("intent deal search extracts iPhone 16 and returns live priced or labeled results", { timeout: 40000 }, async () => {
  const data = await searchDeals("I'm thinking of buying iPhone 16");
  assert.equal(data.query, "iPhone 16");
  assert.ok(Array.isArray(data.coupons));
  assert.ok(data.nearbyMapsUrl.includes("google.com/maps"));
});

test("Nominatim reverse geocode returns a real Mumbai place name", { timeout: 20000 }, async () => {
  const data = await reverseGeocode(19.076, 72.8777);
  assert.equal(data.ok, true);
  assert.ok(data.displayName);
  assert.equal(data.source, "openstreetmap-nominatim");
});
