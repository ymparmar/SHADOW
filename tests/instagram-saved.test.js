import test from "node:test";
import assert from "node:assert/strict";
import {
  categorizeSaved,
  extractInstagramUrl,
  parseInstagramSavedExport
} from "../public/js/instagram-saved.js";
import { parseNewsRss, normalizeTopics } from "../src/services/newsDigest.js";

test("Instagram share text yields a canonical post or reel URL", () => {
  assert.equal(
    extractInstagramUrl("Watch this https://www.instagram.com/reel/AbC123xyz/ more"),
    "https://www.instagram.com/reel/AbC123xyz/"
  );
});

test("legacy saved_posts export keeps author, link, and saved time", () => {
  const rows = parseInstagramSavedExport({
    saved_saved_media: [
      {
        title: "some.baker",
        string_map_data: {
          "Saved on": { href: "https://www.instagram.com/p/AbC123xYz/", timestamp: 1760140800 }
        }
      }
    ]
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].author, "some.baker");
  assert.equal(rows[0].kind, "post");
  assert.equal(rows[0].savedAt, "2025-10-11T00:00:00.000Z");
});

test("label_values export reads URL and caption without inventing media", () => {
  const rows = parseInstagramSavedExport([
    {
      timestamp: 1760140800,
      media: [],
      label_values: [
        { label: "URL", href: "https://www.instagram.com/reel/ReelCode1/" },
        { label: "Caption", value: "Goa travel reel" }
      ],
      title: ""
    }
  ]);
  assert.equal(rows[0].kind, "reel");
  assert.equal(rows[0].caption, "Goa travel reel");
  assert.equal(categorizeSaved(rows[0]), "travel");
});

test("news RSS parser keeps only titled items with real links", () => {
  const xml = `<rss><channel><item><title>Live headline</title><link>https://example.com/a</link><pubDate>Mon, 28 Dec 2026 10:00:00 GMT</pubDate></item><item><title></title><link>https://example.com/b</link></item></channel></rss>`;
  const items = parseNewsRss(xml, "Example", "india");
  assert.equal(items.length, 1);
  assert.equal(items[0].title, "Live headline");
  assert.equal(items[0].publishedAt, "2026-12-28T10:00:00.000Z");
  assert.deepEqual(normalizeTopics("tech,unknown,cricket"), ["tech", "cricket"]);
});
