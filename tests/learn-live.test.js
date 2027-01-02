import test from "node:test";
import assert from "node:assert/strict";
import { ARTICLE_CATALOG } from "../src/data/articlesCatalog.js";
import { VIDEO_CATALOG } from "../src/data/videosCatalog.js";
import { getArticles, resetArticleCache } from "../src/services/articles.js";
import { getLibriVoxAudio, resetLibriVoxCache } from "../src/services/librivox.js";
import { getVideos, resetVideoCache, verifyYoutubeId } from "../src/services/videos.js";

test("curated article URLs respond", { timeout: 60000 }, async () => {
  for (const item of ARTICLE_CATALOG) {
    const res = await fetch(item.url, { redirect: "follow", headers: { "User-Agent": "SHADOW-Learn/7.9" } });
    assert.ok(res.status < 400, `${item.id} ${res.status}`);
  }
});

test("every catalog video ID is live on YouTube oEmbed", { timeout: 90000 }, async () => {
  const dead = [];
  for (const video of VIDEO_CATALOG) {
    const live = await verifyYoutubeId(video.youtubeId);
    if (!live) dead.push(video.youtubeId);
  }
  assert.deepEqual(dead, []);
});

test("live article feeds return real headlines or an honest empty live list", { timeout: 45000 }, async () => {
  resetArticleCache();
  const payload = await getArticles({ refresh: true });
  assert.equal(payload.ok, true);
  assert.ok(payload.curated.length >= 12);
  const times = payload.live.map((item) => Date.parse(item.publishedAt));
  for (const item of payload.live) {
    assert.match(item.url, /^https?:\/\//);
    assert.ok(item.title);
    assert.ok(item.publishedAt, `${item.source} live article missing publishedAt`);
    assert.match(item.why, /Open the original page/);
  }
  for (let i = 1; i < times.length; i += 1) {
    assert.ok(times[i - 1] >= times[i], "live articles must be newest first");
  }
});

test("video catalog API skips nothing when oEmbed is healthy", { timeout: 90000 }, async () => {
  resetVideoCache();
  const payload = await getVideos({ refresh: true, verify: true });
  assert.equal(payload.ok, true);
  assert.equal(payload.skipped.length, 0);
  assert.equal(payload.videos.length, VIDEO_CATALOG.length);
});

test("LibriVox returns live Pride and Prejudice tracks", { timeout: 30000 }, async () => {
  resetLibriVoxCache();
  const payload = await getLibriVoxAudio("pride");
  assert.equal(payload.ok, true);
  assert.ok(payload.tracks.length >= 1);
  assert.match(payload.tracks[0].url, /^https:\/\//);
});
