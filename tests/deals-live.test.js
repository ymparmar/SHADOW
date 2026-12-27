import test from "node:test";
import assert from "node:assert/strict";
import { searchDeals, trendingDeals } from "../src/services/deals.js";

test("live deal search returns genuine priced results or labeled fallbacks", { timeout: 30000 }, async () => {
  const data = await searchDeals("airpods");
  assert.equal(data.query, "airpods");
  assert.ok(Array.isArray(data.items));
  assert.ok(Array.isArray(data.fallbacks));
  assert.ok(data.fallbacks.length >= 4);
  for (const item of data.items) {
    assert.ok(item.title);
    assert.ok(item.url);
    if (item.livePrice) {
      assert.equal(typeof item.priceInr, "number");
      assert.ok(item.priceInr > 0);
    }
  }
  if (data.items.length) {
    const priced = data.items.filter((item) => Number.isFinite(item.priceInr));
    assert.ok(priced.length > 0, "live search returned items without any real prices");
  }
});

test("live trending deals come from public feeds with real titles", { timeout: 30000 }, async () => {
  const data = await trendingDeals("all");
  assert.ok(Array.isArray(data.items));
  assert.ok(data.sources.length > 0 || data.errors.length > 0);
  for (const item of data.items) {
    assert.ok(item.title);
    assert.ok(item.url);
    if (item.priceInr != null) assert.ok(item.priceInr > 0);
  }
  if (data.ok) assert.ok(data.items.length > 0);
});
