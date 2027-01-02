import test from "node:test";
import assert from "node:assert/strict";
import { getNewsDigest, resetNewsCache } from "../src/services/newsDigest.js";

test("live news digest returns real RSS headlines or an empty honest failure", { timeout: 30000 }, async () => {
  resetNewsCache();
  const payload = await getNewsDigest({ topics: "india,tech", limit: 12, refresh: true });
  assert.ok(payload.fetchedAt);
  assert.ok(Array.isArray(payload.items));
  if (payload.ok) {
    assert.ok(payload.items.length > 0);
    const times = payload.items.map((item) => Date.parse(item.publishedAt));
    for (const item of payload.items) {
      assert.ok(item.title);
      assert.match(item.url, /^https?:\/\//);
      assert.ok(item.source);
      assert.ok(item.publishedAt, `${item.source} headline missing publishedAt`);
      assert.ok(Date.now() - Date.parse(item.publishedAt) <= 48 * 60 * 60_000, `${item.title} is older than 48h`);
    }
    for (let i = 1; i < times.length; i += 1) {
      assert.ok(times[i - 1] >= times[i], "headlines must be newest first");
    }
  } else {
    assert.equal(payload.items.length, 0);
    assert.equal(payload.note, "No fresh headlines right now.");
  }
});
