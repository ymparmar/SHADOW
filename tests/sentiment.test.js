import test from "node:test";
import assert from "node:assert/strict";
import {
  parseRssHeadlines,
  recommendRegime,
  scoreHeadlines,
  getMarketSentiment
} from "../src/services/sentiment.js";

test("RSS parser keeps live headline title and link", () => {
  const items = parseRssHeadlines(`
    <rss><channel>
      <item>
        <title>Bitcoin ETF inflow hits weekly high</title>
        <link>https://cointelegraph.com/news/example</link>
        <pubDate>Sun, 27 Dec 2026 12:00:00 +0000</pubDate>
      </item>
    </channel></rss>
  `, "CoinTelegraph");
  assert.equal(items.length, 1);
  assert.match(items[0].title, /ETF inflow/);
});

test("regime recommends Safe Pause, Momentum, or Dip Buyer from live-style inputs", () => {
  assert.equal(recommendRegime({ fearGreed: 12, btcChangePct: -5.2, headlineScore: { crash: 1, bull: 0 } }).regime, "Safe Pause");
  assert.equal(recommendRegime({ fearGreed: 70, btcChangePct: 2.4, headlineScore: { crash: 0, bull: 2 } }).regime, "Momentum");
  assert.equal(recommendRegime({ fearGreed: 40, btcChangePct: -0.6, headlineScore: { crash: 0, bull: 1 } }).regime, "Dip Buyer");
  assert.equal(recommendRegime({ fearGreed: 16, btcChangePct: -1.1, headlineScore: { crash: 0, bull: 0 } }).pauseEntries, false);
});

test("headline scoring counts crash and bull words without inventing prices", () => {
  const score = scoreHeadlines([
    { title: "Exchange hack triggers bitcoin plunge" },
    { title: "ETF inflow and rally continue" }
  ]);
  assert.equal(score.crash, 1);
  assert.equal(score.bull, 1);
});

test("live sentiment endpoint payload includes real Fear and Greed", { timeout: 25000 }, async () => {
  const data = await getMarketSentiment();
  assert.equal(data.ok, true);
  assert.ok(data.fearGreed.value >= 0 && data.fearGreed.value <= 100);
  assert.ok(["Safe Pause", "Momentum", "Dip Buyer"].includes(data.recommendation.regime));
  assert.ok(Array.isArray(data.headlines));
  if (data.headlines.length) {
    assert.ok(data.headlines[0].title);
    assert.ok(data.headlines[0].url);
  }
});
