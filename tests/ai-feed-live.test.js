import test from "node:test";
import assert from "node:assert/strict";
import { getAiFeed, resetAiFeedCache } from "../src/services/aiFeed.js";

test("live AI feed returns real items across categories", { timeout: 45000 }, async () => {
  resetAiFeedCache();
  const data = await getAiFeed({ category: "all", limit: 40, refresh: true });
  assert.equal(data.ok, true);
  assert.ok(Array.isArray(data.items));
  assert.ok(data.items.length > 0, "live aggregator returned no items");
  assert.ok(data.sourcesActive >= 4, `expected several live sources, got ${data.sourcesActive}`);
  assert.ok(data.fetchedAt);
  assert.ok(Array.isArray(data.highlights));

  const categories = new Set(data.items.map((item) => item.category));
  for (const item of data.items) {
    assert.ok(item.id);
    assert.ok(item.title);
    assert.ok(item.url);
    assert.match(item.url, /^https?:\/\//);
    assert.ok(item.source);
    assert.ok(["breaking", "tips", "models", "tools"].includes(item.category));
    assert.equal(typeof item.isHot, "boolean");
  }

  for (const category of ["breaking", "tips", "models", "tools"]) {
    const slice = await getAiFeed({ category, limit: 20 });
    assert.ok(slice.items.length > 0, `live feed missing ${category} items`);
    assert.ok(slice.items.every((item) => item.category === category));
    categories.add(category);
  }
  assert.deepEqual([...categories].sort(), ["breaking", "models", "tips", "tools"]);
});
