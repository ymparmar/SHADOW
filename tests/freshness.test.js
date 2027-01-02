import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { STALE_MS, updatedTodayLabel, isStale, istDateTimeLabel, relativeAgoLabel } from "../public/js/freshness.js";
import { isTransientOrderError, makeClientOrderId, placeIdempotentOrder } from "../src/services/orderRetry.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const LIVE_VIEWS = [
  { file: "public/js/books.js", stamp: /updatedTodayLabel\(/ },
  { file: "public/js/articles.js", stamp: /updatedTodayLabel\(/ },
  { file: "public/js/videos.js", stamp: /updatedTodayLabel\(/ },
  { file: "public/js/learn.js", stamp: /updatedTodayLabel\(/ },
  { file: "public/js/ai-feed.js", stamp: /updatedTodayLabel\(/ },
  { file: "public/js/today.js", stamp: /updatedTodayLabel\(/ },
  { file: "public/js/recharge.js", stamp: /updatedTodayLabel\(/ },
  { file: "public/js/trade.js", stamp: /liveUpdatedLabel\(/ },
  { file: "public/js/deals.js", stamp: /liveUpdatedLabel\(/ }
];

const BUNDLED = [
  { file: "src/data/bookCatalog.js", refresh: "/books/catalog" },
  { file: "src/data/articlesCatalog.js", refresh: "/articles" },
  { file: "src/data/videosCatalog.js", refresh: "/videos" }
];

test("every live view renders a freshness timestamp", () => {
  for (const view of LIVE_VIEWS) {
    const text = fs.readFileSync(path.join(ROOT, view.file), "utf8");
    assert.match(text, view.stamp, view.file);
  }
});

test("bundled catalogs have a live refresh path", () => {
  const api = fs.readFileSync(path.join(ROOT, "src/routes/api.js"), "utf8");
  const refresh = fs.readFileSync(path.join(ROOT, "src/services/learnRefresh.js"), "utf8");
  for (const row of BUNDLED) {
    assert.ok(fs.existsSync(path.join(ROOT, row.file)), row.file);
    assert.match(api, new RegExp(row.refresh.replaceAll("/", "\\/")));
  }
  assert.match(api, /\/cron\/refresh-learn/);
  assert.match(refresh, /refreshLearnSnapshot/);
  assert.match(refresh, /generatedAt/);
});

test("FX source time renders in IST with a relative age", () => {
  const iso = "2027-01-02T00:02:31.000Z";
  assert.equal(istDateTimeLabel(iso), "2 Jan, 5:32 AM IST");
  assert.equal(relativeAgoLabel(iso, Date.parse("2027-01-02T02:32:31.000Z")), "3 h ago");
});

test("updated today label warns after 36 hours", () => {
  const now = Date.parse("2026-12-29T12:00:00Z");
  assert.equal(STALE_MS, 36 * 60 * 60 * 1000);
  assert.match(updatedTodayLabel("2026-12-29T10:05:00Z", now), /^Updated today /);
  assert.equal(updatedTodayLabel("2026-12-27T10:00:00Z", now), "Stale · last update older than 36h");
  assert.equal(isStale("2026-12-27T10:00:00Z", STALE_MS, now), true);
});

test("connection abort retries only after looking up the same client order id", async () => {
  assert.equal(isTransientOrderError(new Error("Software caused connection abort")), true);
  const id = makeClientOrderId();
  assert.ok(id.length <= 36);
  let submits = 0;
  const recovered = await placeIdempotentOrder({
    clientOrderId: "shadow_same_id",
    submit: async (orderId) => {
      submits += 1;
      assert.equal(orderId, "shadow_same_id");
      if (submits === 1) throw new Error("Software caused connection abort");
      return { ok: true, orderId: 99 };
    },
    lookup: async (orderId) => {
      assert.equal(orderId, "shadow_same_id");
      return { ok: true, orderId: 42, recoveredFromLookup: true };
    }
  });
  assert.equal(recovered.orderId, 42);
  assert.equal(recovered.recovered, true);
  assert.equal(submits, 1);
});
