import test from "node:test";
import assert from "node:assert/strict";
import { cronAuthorized, cronSecretConfigured } from "../src/services/cronAuth.js";
import {
  classifySourceStatus,
  dailyRefreshDue,
  isSnapshotStale,
  mergePreviousArticles,
  mergePreviousBooks,
  mergePreviousVideos,
  pickFullerSnapshot,
  pickNewestSnapshot,
  retainPreviousCatalog
} from "../src/services/learnRefresh.js";

test("cron auth accepts only the Vercel bearer secret", () => {
  const env = { CRON_SECRET: "learn-secret" };
  assert.equal(cronSecretConfigured(env), true);
  assert.equal(cronAuthorized({ authorization: "Bearer learn-secret" }, env), true);
  assert.equal(cronAuthorized({ authorization: "Bearer wrong" }, env), false);
  assert.equal(cronAuthorized({
    "user-agent": "vercel-cron/1.0",
    "x-vercel-cron-schedule": "0 2 * * *",
    "x-vercel-cron": "1"
  }, env), false);
  assert.equal(cronAuthorized({}, env), false);
});

test("cron auth fails closed when CRON_SECRET is unset", () => {
  const env = { CRON_SECRET: "" };
  assert.equal(cronSecretConfigured(env), false);
  assert.equal(cronAuthorized({
    authorization: "Bearer anything",
    "user-agent": "vercel-cron/1.0",
    "x-vercel-cron-schedule": "0 2 * * *"
  }, env), false);
  assert.equal(cronAuthorized({ "x-vercel-cron": "1" }, env), false);
});

test("a temporary source failure keeps previously verified catalog items", () => {
  const books = mergePreviousBooks(
    [{ title: "New Book", author: "A", coverUrl: "https://example.com/a.jpg" }],
    [{ title: "Kept Book", author: "B", coverUrl: "https://example.com/b.jpg", discovered: true }]
  );
  assert.equal(books.length, 2);

  const articles = mergePreviousArticles(
    { curated: [], live: [], unknownIds: ["pg-essay"], failedSources: ["Example RSS"] },
    {
      curated: [{ id: "pg-essay", url: "https://example.com/essay" }],
      live: [{ source: "Example RSS", url: "https://example.com/live", title: "Live", publishedAt: new Date().toISOString() }]
    }
  );
  assert.equal(articles.curated.length, 1);
  assert.equal(articles.live.length, 1);

  const videos = mergePreviousVideos(
    [{ youtubeId: "aaaaaaaaaaa", title: "Still live" }],
    [{ youtubeId: "bbbbbbbbbbb", title: "Kept after 503" }],
    ["bbbbbbbbbbb"]
  );
  assert.deepEqual(videos.map((video) => video.youtubeId), ["aaaaaaaaaaa", "bbbbbbbbbbb"]);
});

test("a smaller refresh keeps previous items that were not confirmed gone", () => {
  const previous = {
    generatedAt: "2027-01-01T09:40:38.782Z",
    books: { books: [{ title: "Kept Book", author: "B", coverUrl: "https://example.com/b.jpg" }] },
    articles: { curated: [{ id: "kept", url: "https://example.com/kept" }], live: [{ url: "https://example.com/live", title: "Live", publishedAt: new Date().toISOString() }], dropped: [] },
    videos: { videos: [{ youtubeId: "bbbbbbbbbbb", title: "Kept" }], skipped: [] }
  };
  const fresh = {
    generatedAt: "2027-01-01T14:40:39.543Z",
    books: { books: [] },
    articles: { curated: [], live: [], dropped: [] },
    videos: { videos: [], skipped: [] }
  };
  const kept = retainPreviousCatalog(fresh, previous);
  assert.equal(kept.books.books.length, 1);
  assert.equal(kept.articles.curated.length, 1);
  assert.equal(kept.articles.live.length, 1);
  assert.equal(kept.videos.videos.length, 1);
  const fuller = pickFullerSnapshot([fresh, previous]);
  assert.equal(fuller.books.books.length, 1);
  assert.equal(fuller.videos.videos.length, 1);
});

test("confirmed missing sources are classified separately from temporary failures", () => {
  assert.equal(classifySourceStatus(200), "live");
  assert.equal(classifySourceStatus(404), "gone");
  assert.equal(classifySourceStatus(503), "unknown");
});

test("daily refresh is due after the morning cron window, and stale stays 36 hours", () => {
  const morning = Date.parse("2026-12-30T03:30:00Z");
  assert.equal(dailyRefreshDue("2026-12-29T10:29:37.813Z", morning), true);
  assert.equal(dailyRefreshDue("2026-12-30T02:10:00Z", morning), false);
  assert.equal(isSnapshotStale("2026-12-29T10:29:37.813Z", morning), false);
  assert.equal(isSnapshotStale("2026-12-28T10:00:00Z", morning), true);
  const newest = pickNewestSnapshot([
    { generatedAt: "2026-12-29T10:29:37.813Z" },
    { generatedAt: "2026-12-30T02:15:00.000Z" }
  ]);
  assert.equal(newest.generatedAt, "2026-12-30T02:15:00.000Z");
});
