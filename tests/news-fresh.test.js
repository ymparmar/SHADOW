import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  dedupeNewsItems,
  fetchNewsText,
  getNewsDigest,
  isFreshNewsItem,
  parseNewsDate,
  parseNewsRss,
  resetNewsCache,
  sortNewsNewestFirst
} from "../src/services/newsDigest.js";
import { buildBriefing } from "../public/js/presence.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const NOW = Date.parse("2027-01-02T02:02:00Z");

test("Hindu CDATA pubDate and RFC-822 dates parse to ISO timestamps", () => {
  assert.equal(parseNewsDate("<![CDATA[Sat, 02 Jan 2027 03:37:16 +0530]]>"), "2027-01-01T22:07:16.000Z");
  assert.equal(parseNewsDate("Fri, 01 Jan 2027 22:23:24 GMT"), "2027-01-01T22:23:24.000Z");
  assert.equal(parseNewsDate("2027-01-02T01:15:00Z"), "2027-01-02T01:15:00.000Z");
  const xml = `<rss><channel><item><title><![CDATA[Morning headline]]></title><link><![CDATA[https://www.thehindu.com/news/national/example/article1.ece]]></link><pubDate><![CDATA[Sat, 02 Jan 2027 03:37:16 +0530]]></pubDate></item></channel></rss>`;
  const items = parseNewsRss(xml, "The Hindu", "india");
  assert.equal(items.length, 1);
  assert.equal(items[0].publishedAt, "2027-01-01T22:07:16.000Z");
});

test("stale, undated, and duplicate headlines are dropped and the rest sort newest first", () => {
  const items = [
    { title: "Old BBC story", url: "https://bbc.example/old", topic: "india", publishedAt: "2026-12-21T08:00:00.000Z" },
    { title: "Undated Hindu story", url: "https://thehindu.example/undated", topic: "india", publishedAt: null },
    { title: "Fresh morning story", url: "https://thehindu.example/fresh", topic: "india", publishedAt: "2027-01-01T22:07:16.000Z" },
    { title: "Fresh morning story - BBC", url: "https://news.google.example/fresh", topic: "india", publishedAt: "2027-01-01T21:00:00.000Z" },
    { title: "Later update", url: "https://express.example/later", topic: "india", publishedAt: "2027-01-02T01:40:00.000Z" }
  ];
  const fresh = sortNewsNewestFirst(dedupeNewsItems(items.filter((item) => isFreshNewsItem(item, { now: NOW }))));
  assert.deepEqual(fresh.map((item) => item.title), ["Later update", "Fresh morning story"]);
});

test("Google 429 backs off and alternative feeds still fill the digest", async () => {
  resetNewsCache();
  let googleCalls = 0;
  const fetchImpl = async (url) => {
    if (String(url).includes("news.google.com")) {
      googleCalls += 1;
      return {
        ok: false,
        status: 429,
        headers: { get: () => "0" },
        text: async () => "rate limited"
      };
    }
    return {
      ok: true,
      status: 200,
      headers: { get: () => null },
      text: async () => `<rss><channel><item><title>Live India headline</title><link>https://example.com/${encodeURIComponent(url)}</link><pubDate>Sat, 02 Jan 2027 01:10:00 GMT</pubDate></item></channel></rss>`
    };
  };
  const payload = await getNewsDigest({
    topics: "india",
    limit: 12,
    refresh: true,
    fetchImpl,
    now: NOW,
    wait: async () => {}
  });
  assert.ok(googleCalls >= 2, "429 responses should retry with backoff");
  assert.equal(payload.ok, true);
  assert.ok(payload.items.length > 0);
  assert.ok(payload.items.every((item) => item.publishedAt));
  assert.ok(payload.sources.some((row) => row.source === "Google News India" && row.liveStatus === "unavailable"));
  assert.ok(payload.sources.some((row) => row.source === "The Hindu" && row.liveStatus === "live"));
});

test("digest returns an honest empty state when every fresh headline is missing", async () => {
  resetNewsCache();
  const fetchImpl = async () => ({
    ok: true,
    status: 200,
    headers: { get: () => null },
    text: async () => `<rss><channel><item><title>December archive</title><link>https://example.com/old</link><pubDate>Mon, 21 Dec 2026 08:00:00 GMT</pubDate></item></channel></rss>`
  });
  const payload = await getNewsDigest({
    topics: "india,tech,business,sports,cricket,science,health,entertainment",
    refresh: true,
    fetchImpl,
    now: NOW,
    wait: async () => {}
  });
  assert.equal(payload.ok, false);
  assert.equal(payload.items.length, 0);
  assert.equal(payload.note, "No fresh headlines right now.");
});

test("morning briefing and news UI refuse stale cached headlines", () => {
  const briefing = buildBriefing({
    name: "Yashrajsinh",
    pulse: { pnl: "+0.00", cash: "₹0" },
    bills: [],
    learn: null,
    news: { items: [] },
    calendar: null,
    hasBridge: false,
    now: new Date("2027-01-02T02:02:00Z")
  });
  assert.match(briefing.spoken, /No fresh headlines right now\./);
  const today = fs.readFileSync(path.join(ROOT, "public/js/today.js"), "utf8");
  assert.match(today, /No fresh headlines right now/);
  assert.match(today, /keepFreshNews/);
  assert.doesNotMatch(today, /Dec 21/);
});

test("fetchNewsText retries a 429 before succeeding", async () => {
  let calls = 0;
  const text = await fetchNewsText("https://news.google.com/rss", {
    retries: 2,
    wait: async () => {},
    fetchImpl: async () => {
      calls += 1;
      if (calls === 1) {
        return { ok: false, status: 429, headers: { get: () => "0" }, text: async () => "nope" };
      }
      return { ok: true, status: 200, headers: { get: () => null }, text: async () => "<rss></rss>" };
    }
  });
  assert.equal(calls, 2);
  assert.equal(text, "<rss></rss>");
});
