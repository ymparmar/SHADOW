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
    for (const item of payload.items) {
      assert.ok(item.title);
      assert.match(item.url, /^https?:\/\//);
      assert.ok(item.source);
    }
  } else {
    assert.equal(payload.items.length, 0);
  }
});
