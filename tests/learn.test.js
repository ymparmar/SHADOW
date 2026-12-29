import test from "node:test";
import assert from "node:assert/strict";
import { ARTICLE_CATALOG, ARTICLE_CATEGORIES } from "../src/data/articlesCatalog.js";
import { VIDEO_CATALOG, VIDEO_CATEGORIES } from "../src/data/videosCatalog.js";
import { parseArticleRss } from "../src/services/articles.js";
import { listenTextForBook, splitChapters, splitSentences } from "../src/services/listenText.js";
import { LIBRIVOX_MATCHES } from "../src/services/librivox.js";
import { BOOK_CATALOG } from "../src/data/bookCatalog.js";

test("article catalog uses real https or http originals and original notes", () => {
  assert.ok(ARTICLE_CATEGORIES.length >= 8);
  assert.ok(ARTICLE_CATALOG.length >= 12);
  for (const item of ARTICLE_CATALOG) {
    assert.match(item.url, /^https?:\/\//);
    assert.ok(item.title);
    assert.ok(item.author);
    assert.ok(item.source);
    assert.ok(item.why);
    assert.ok(item.minutes > 0);
    assert.equal(item.access === "link" || item.access === "open", true);
  }
  assert.ok(ARTICLE_CATALOG.some((item) => item.author === "Paul Graham"));
});

test("video catalog covers requested categories with official YouTube ids", () => {
  assert.ok(VIDEO_CATEGORIES.length >= 10);
  const ids = new Set();
  for (const category of VIDEO_CATEGORIES) {
    assert.ok(VIDEO_CATALOG.some((video) => video.category === category.id), category.id);
  }
  for (const video of VIDEO_CATALOG) {
    assert.match(video.youtubeId, /^[\w-]{11}$/);
    assert.equal(ids.has(video.youtubeId), false);
    ids.add(video.youtubeId);
    assert.match(video.embedUrl, /^https:\/\/www\.youtube-nocookie\.com\/embed\//);
    assert.ok(video.why);
  }
});

test("listen helpers keep copyrighted books on SHADOW key ideas", () => {
  const habits = BOOK_CATALOG.find((book) => book.title === "Atomic Habits");
  const spoken = listenTextForBook({ ...habits, access: "preview" }, "copyrighted chapter text");
  assert.equal(spoken.kind, "ideas");
  assert.match(spoken.text, /Atomic Habits/);
  assert.doesNotMatch(spoken.text, /copyrighted chapter text/);
  const free = listenTextForBook({ title: "Pride", access: "free", license: "Public domain" }, "It is a truth.");
  assert.equal(free.kind, "full");
  assert.equal(free.text, "It is a truth.");
  assert.deepEqual(splitSentences("Hello world. Next line!"), ["Hello world.", "Next line!"]);
  assert.ok(splitChapters("Intro\n\nCHAPTER I\nBody").length >= 1);
});

test("LibriVox matches only point at free catalog books", () => {
  for (const id of Object.keys(LIBRIVOX_MATCHES)) {
    const book = BOOK_CATALOG.find((row) => row.id === id);
    assert.ok(book?.free, id);
  }
});

test("article RSS parser keeps title and original link only", () => {
  const xml = `<rss><channel><item><title>Live chip</title><link>https://example.com/live-chip</link><description>Full copied article body should stay unused as the SHADOW note.</description></item></channel></rss>`;
  const items = parseArticleRss(xml, "Example", "tech");
  assert.equal(items.length, 1);
  assert.equal(items[0].url, "https://example.com/live-chip");
  assert.match(items[0].why, /Open the original page/);
  assert.doesNotMatch(items[0].why, /Full copied article body/);
});
