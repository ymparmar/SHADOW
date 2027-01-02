import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  fetchUsdInrQuote,
  parseFxTimestamp,
  pickFreshestFxQuote,
  resetFxCache
} from "../src/services/crypto.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body
  };
}

test("FX parser keeps the source date instead of stamping now", () => {
  assert.equal(parseFxTimestamp("2026-12-31"), "2026-12-31T00:00:00.000Z");
  assert.equal(parseFxTimestamp(1798848151), "2027-01-02T00:02:31.000Z");
});

test("freshest real USD/INR quote wins across free sources", async () => {
  resetFxCache();
  const quote = await fetchUsdInrQuote({
    refresh: true,
    now: Date.parse("2027-01-02T02:02:00Z"),
    fetchImpl: async (url) => {
      if (String(url).includes("frankfurter")) {
        return jsonResponse({ amount: 1, base: "USD", date: "2026-12-31", rates: { INR: 93.53 } });
      }
      if (String(url).includes("er-api")) {
        return jsonResponse({
          result: "success",
          time_last_update_unix: 1798848151,
          time_last_update_utc: "Sat, 02 Jan 2027 00:02:31 +0000",
          rates: { INR: 93.671708 }
        });
      }
      throw new Error(`unexpected ${url}`);
    }
  });
  assert.equal(quote.rate, 93.671708);
  assert.equal(quote.source, "open.er-api.com");
  assert.equal(quote.sourceUpdatedAt, "2027-01-02T00:02:31.000Z");
  assert.equal(quote.stale, false);
});

test("failed FX sources fall back to the last real cached rate with its date", async () => {
  resetFxCache();
  await fetchUsdInrQuote({
    refresh: true,
    now: Date.parse("2027-01-02T02:02:00Z"),
    fetchImpl: async (url) => {
      if (String(url).includes("er-api")) {
        return jsonResponse({
          rates: { INR: 93.671708 },
          time_last_update_unix: 1798848151
        });
      }
      return jsonResponse({ date: "2026-12-31", rates: { INR: 93.53 } });
    }
  });
  const stale = await fetchUsdInrQuote({
    refresh: true,
    now: Date.parse("2027-01-02T03:00:00Z"),
    fetchImpl: async () => {
      throw new Error("offline");
    }
  });
  assert.equal(stale.rate, 93.671708);
  assert.equal(stale.stale, true);
  assert.match(stale.note, /Last real USD\/INR rate/);
  assert.match(stale.note, /2027-01-02T00:02:31.000Z/);
});

test("FX stays unavailable when no real source or cache exists", async () => {
  resetFxCache();
  await assert.rejects(
    () => fetchUsdInrQuote({
      refresh: true,
      fetchImpl: async () => {
        throw new Error("offline");
      }
    }),
    /rate unavailable/
  );
});

test("pickFreshestFxQuote ignores quotes without a source timestamp", () => {
  const picked = pickFreshestFxQuote([
    { rate: 93.53, source: "Frankfurter", sourceUpdatedAt: "2026-12-31T00:00:00.000Z" },
    { rate: 83.5, source: "hardcoded", sourceUpdatedAt: null },
    { rate: 93.671708, source: "open.er-api.com", sourceUpdatedAt: "2027-01-02T00:02:31.000Z" }
  ]);
  assert.equal(picked.source, "open.er-api.com");
});

test("server and frontend no longer hardcode the 83.5 USD/INR fallback", () => {
  for (const file of ["src/services/crypto.js", "public/js/market.js", "public/js/trade.js", "src/routes/api.js"]) {
    const text = fs.readFileSync(path.join(ROOT, file), "utf8");
    assert.doesNotMatch(text, /83\.5/, file);
  }
});
