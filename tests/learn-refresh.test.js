import test from "node:test";
import assert from "node:assert/strict";
import { cronAuthorized, LEARN_CRON_SCHEDULE } from "../src/services/cronAuth.js";
import {
  classifySourceStatus,
  dailyRefreshDue,
  isSnapshotStale,
  mergePreviousArticles,
  mergePreviousBooks,
  mergePreviousVideos,
  pickNewestSnapshot
} from "../src/services/learnRefresh.js";

test("cron auth accepts the Vercel bearer secret and rejects a bare public call", () => {
  const env = { CRON_SECRET: "learn-secret" };
  assert.equal(cronAuthorized({ authorization: "Bearer learn-secret" }, env), true);
  assert.equal(cronAuthorized({ authorization: "Bearer wrong" }, env), false);
  assert.equal(cronAuthorized({
    "user-agent": "vercel-cron/1.0",
    "x-vercel-cron-schedule": LEARN_CRON_SCHEDULE,
    "x-vercel-cron": "1"
  }, env), false);
  assert.equal(cronAuthorized({}, env), false);
});

test("cron auth accepts Vercel cron headers only when CRON_SECRET is unset", () => {
  const env = { CRON_SECRET: "" };
  assert.equal(cronAuthorized({
    "user-agent": "vercel-cron/1.0",
    "x-vercel-cron-schedule": LEARN_CRON_SCHEDULE
  }, env), true);
  assert.equal(cronAuthorized({ "x-vercel-cron": "1" }, env), false);
  assert.equal(cronAuthorized({
    "user-agent": "Mozilla/5.0",
    "x-vercel-cron-schedule": LEARN_CRON_SCHEDULE
  }, env), false);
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
      live: [{ source: "Example RSS", url: "https://example.com/live", title: "Live" }]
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
