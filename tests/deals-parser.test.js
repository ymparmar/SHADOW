import test from "node:test";
import assert from "node:assert/strict";
import {
  parseDealMagnetDescription,
  parseFlipkartSearchHtml,
  parseGrabOnDealsHtml,
  parseRssItems,
  sanitizeQuery
} from "../src/services/deals.js";

test("sanitizeQuery trims and caps product searches", () => {
  assert.equal(sanitizeQuery("  iPhone   16  "), "iPhone 16");
  assert.equal(sanitizeQuery("x".repeat(120)).length, 80);
});

test("Dealsmagnet description parser reads live offer price and MRP", () => {
  const parsed = parseDealMagnetDescription(
    "52% off. Buy DENVER online in India at an offer price of ₹105. MRP: ₹220, Discount: ₹115. Last Updated on 25th December, 2026."
  );
  assert.equal(parsed.priceInr, 105);
  assert.equal(parsed.mrpInr, 220);
  assert.equal(parsed.discountPct, 52);
  assert.equal(parsed.updatedLabel, "25th December, 2026");
});

test("RSS parser extracts title and link without inventing prices", () => {
  const items = parseRssItems(`
    <rss><channel>
      <item>
        <title>AirPods deal</title>
        <link>https://www.dealsmagnet.com/deal/airpods</link>
        <description>Offer details coming from the feed.</description>
      </item>
    </channel></rss>
  `);
  assert.equal(items.length, 1);
  assert.equal(items[0].title, "AirPods deal");
  assert.equal(parseDealMagnetDescription(items[0].description).priceInr, null);
});

test("title prices like Rs.107 are read when the feed published them", async () => {
  const { parseInr } = await import("../src/services/deals.js");
  assert.equal(parseInr("Hot Wheels Toys | Starts At Rs.107/-"), 107);
});

test("Flipkart INITIAL_STATE parser keeps only products with real display prices", () => {
  const html = `<script>window.__INITIAL_STATE__ = {"multiWidgetState":{"widgetsData":{"slots":[{"slotData":{"widget":{"data":{"products":[{"value":{"titles":{"title":"Apple AirPods"},"pricing":{"displayPrice":9999,"strikeOffPrice":12999,"discountPercentage":23},"productMeta":{"productId":"ABC123"}}}]}}}}]}}}};</script>`;
  const items = parseFlipkartSearchHtml(html);
  assert.equal(items.length, 1);
  assert.equal(items[0].priceInr, 9999);
  assert.equal(items[0].store, "Flipkart");
  assert.match(items[0].url, /pid=ABC123/);
});

test("GrabOn parser reads published deal prices only", () => {
  const html = `<p data-type="dealName" title="HRX Suitcase">HRX Suitcase</p>
    <span data-type="byMerc">By Amazon</span>
    <p class="price">₹1399 <strike>₹7999</strike></p>`;
  const items = parseGrabOnDealsHtml(html);
  assert.equal(items.length, 1);
  assert.equal(items[0].priceInr, 1399);
  assert.equal(items[0].mrpInr, 7999);
  assert.equal(items[0].store, "Amazon");
});
