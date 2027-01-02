import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
import {
  isCurrentCoupon,
  isUsableCouponTitle,
  mixCouponsByStore,
  parseCouponExpiry,
  parseCouponStamp,
  parseGrabOnCouponsHtml
} from "../src/services/coupons.js";
import { classifyDealCategory, cleanDealTitle, filterDealsForMode, isActualPhone, isFoodDeal, isPhoneAccessory, selectDiscountedPhones, sourceDateLabel } from "../src/services/deals.js";
import { dedupeArticles, parseArticleRss, presentArticleCatalog, splitLiveArticles } from "../src/services/articles.js";
import { dedupeCoupons, isFoodCoupon, isOlderCoupon } from "../src/services/coupons.js";
import { cleanLearnSnapshot, retainPreviousCatalog } from "../src/services/learnRefresh.js";

const NOW = Date.parse("2027-01-02T03:00:00Z");

test("coupon parser drops template junk and keeps source dates", () => {
  const html = `
    <div class="gc-box" data-merchant="Swiggy" data-cid="1" data-date="2026-12-20 10:00:00" data-code="SAVE">
      <p class="title">Flat 50% OFF</p>
      <span>Valid Till: Jan 31, 2027 (SUN)</span>
    </div>
    <div class="gc-box" data-merchant="Swiggy" data-cid="2" data-date="2021-02-16 23:08:45">
      <p class="title">' + cpn.CouponName + '</p>
    </div>`;
  const items = parseGrabOnCouponsHtml(html, "Swiggy");
  assert.equal(items.length, 1);
  assert.equal(items[0].updatedAt, "2026-12-20T04:30:00.000Z");
  assert.ok(items[0].expiresAt);
  assert.match(items[0].dateLabel, /Updated/);
  assert.match(items[0].dateLabel, /source expiry/);
  assert.equal(isUsableCouponTitle("' + cpn.CouponName + '"), false);
});

test("expired and undated stale coupons are not current", () => {
  assert.equal(isCurrentCoupon({
    title: "Old cashback",
    updatedAt: parseCouponStamp("2021-02-16 23:08:45")
  }, NOW), false);
  assert.equal(isCurrentCoupon({
    title: "Still valid",
    updatedAt: parseCouponStamp("2026-07-18 21:27:13"),
    expiresAt: parseCouponExpiry("Jan 31, 2027")
  }, NOW), false);
  assert.equal(isCurrentCoupon({
    title: "Recent Amazon deal",
    updatedAt: parseCouponStamp("2026-12-31 16:19:09")
  }, NOW), true);
});

test("unfiltered coupon lists mix stores and stay newest first", () => {
  const mixed = mixCouponsByStore([
    { store: "Amazon", title: "Amazon old", updatedAt: "2026-12-16T00:00:00.000Z" },
    { store: "Amazon", title: "Amazon new", updatedAt: "2026-12-31T00:00:00.000Z" },
    { store: "Flipkart", title: "Flipkart new", updatedAt: "2026-12-30T00:00:00.000Z" }
  ], 30);
  assert.equal(mixed.some((item) => item.store === "Flipkart"), true);
  assert.equal(mixed.some((item) => item.store === "Amazon"), true);
  assert.ok(Date.parse(mixed[0].updatedAt) >= Date.parse(mixed[1].updatedAt));
  const capped = mixCouponsByStore(Array.from({ length: 8 }, (_, index) => ({
    store: "BigBasket",
    title: `Basket ${index}`,
    updatedAt: `2026-12-${String(10 + index).padStart(2, "0")}T00:00:00.000Z`
  })).concat([{ store: "Zepto", title: "Zepto meal", updatedAt: "2026-12-18T00:00:00.000Z" }]), 30);
  assert.equal(capped.filter((item) => item.store === "BigBasket").length, 4);
  assert.equal(capped.some((item) => item.store === "Zepto"), true);
});

test("shopping categories keep only products that belong to them", () => {
  const items = [
    { title: "Amazon Basics 2 Burner Glass Top Gas Stove - 5G Brass Burners", store: "Amazon.in" },
    { title: "Jewels Galaxy Gold Plated White Pearl Necklace Set", store: "Amazon.in" },
    { title: "Tizum 7-in-1 USB C HUB with 4K HDMI", store: "Amazon.in" },
    { title: "Samsung Galaxy S24 5G", store: "Amazon.in" },
    { title: "SUGAR POP Gift Set Perfume-60 ml Each", store: "Myntra" },
    { title: "Tower Electric Kettle 1.7L", store: "Amazon.in" },
    { title: "Dr Luxur Musclerice Gaming Office Chair", store: "Amazon.in" },
    { title: "Bata Men Sandal", store: "Flipkart" },
    { title: "Open Secret Dates 1kg Healthy Snacks", store: "Amazon.in" },
    { title: "Garbage Bags Medium 90 Bags", store: "Amazon.in" },
    { title: "WROGN Men's Lace-up Sneakers", store: "Amazon.in" }
  ];
  assert.equal(classifyDealCategory(items[0]), "all");
  assert.equal(classifyDealCategory(items[1]), "all");
  assert.equal(classifyDealCategory(items[2]), "electronics");
  assert.equal(classifyDealCategory(items[3]), "mobiles");
  assert.deepEqual(filterDealsForMode(items, "shopping", "mobiles").map((item) => item.title), ["Samsung Galaxy S24 5G"]);
  const grocery = filterDealsForMode(items, "shopping", "grocery").map((item) => item.title);
  assert.equal(grocery.some((title) => /perfume|kettle|chair|sandal/i.test(title)), false);
  assert.equal(grocery.some((title) => /Dates/i.test(title)), true);
  assert.equal(classifyDealCategory(items[9]), "all");
  assert.equal(classifyDealCategory(items[10]), "fashion");
});

test("phone classifier keeps discounted phones and drops accessories", () => {
  assert.equal(isActualPhone({ title: "Ai+ Pulse 2 FE (Purple, 64 GB)" }), true);
  assert.equal(isActualPhone({ title: "Samsung Galaxy F07 (Green, 64 GB)" }), true);
  assert.equal(isActualPhone({ title: "realme P4 Lite (Sea Blue, 64 GB)" }), true);
  assert.equal(isPhoneAccessory("Samsung Galaxy F07 Back Cover"), true);
  assert.equal(isActualPhone({ title: "Samsung Galaxy F07 Back Cover" }), false);
  assert.equal(isActualPhone({ title: "USB C Charger Cable for realme P4" }), false);
  assert.equal(isActualPhone({ title: "boAt Airdopes Earbuds" }), false);
  const picked = selectDiscountedPhones([
    { title: "Ai+ Pulse 2 FE (Purple, 64 GB)", priceInr: 10999, mrpInr: 16999, discountPct: 35 },
    { title: "Ai+ Pulse 2 FE (Purple, 64 GB)", priceInr: 10999, mrpInr: 16999, discountPct: 35 },
    { title: "LAVA Bold N4 Lite (Ghost Silver, 32 GB)", priceInr: 9999 },
    { title: "realme P4 Lite Tempered Glass", priceInr: 199, mrpInr: 499, discountPct: 60 }
  ]);
  assert.equal(picked.length, 1);
  assert.equal(picked[0].sourceDateLabel, "source date not published");
});

test("deal cards use the source date and never the fetch time", () => {
  assert.equal(sourceDateLabel({ updatedLabel: "31st December, 2026" }), "Source date 31 Dec 2026 IST");
  assert.equal(sourceDateLabel({}), "source date not published");
  const ui = fs.readFileSync(path.join(ROOT, "public/js/deals.js"), "utf8");
  assert.match(ui, /source date not published/);
  assert.doesNotMatch(ui, /updatedLabel \|\| item\.fetchedAtIst/);
  assert.doesNotMatch(ui, /fetchedAtIst: data\.fetchedAtIst/);
});

test("food mode rejects furniture and keeps grocery", () => {
  const items = [
    { title: "Little eXtra Small Wooden Tray Coffee Table", store: "Amazon.in" },
    { title: "Zinus Green Tea Memory Foam Mattress", store: "Amazon.in" },
    { title: "Tata Coffee Classic Instant Coffee, 90 g Jar", store: "Deal feed" },
    { title: "Swiggy Instamart: Fast & Up 75% OFF", store: "Deal feed" },
    { title: "Himalaya Dark Spot Clearing Turmeric Skin Care Combo", store: "Myntra" },
    { title: "Skore Fruit Basket Condoms Combo", store: "Amazon.in" }
  ];
  const food = filterDealsForMode(items, "food", "grocery");
  assert.equal(food.some((item) => /coffee table|mattress|skin care|condom/i.test(item.title)), false);
  assert.equal(food.some((item) => /Tata Coffee|Instamart/i.test(item.title)), true);
  assert.equal(isFoodDeal(items[0]), false);
});

test("Federal Reserve CDATA pubDate parses and live articles sort newest first", () => {
  const xml = `<rss><channel><item>
    <title>Minutes of the Federal Open Market Committee</title>
    <link><![CDATA[https://www.federalreserve.gov/newsevents/pressreleases/monetary20261230a.htm]]></link>
    <pubDate><![CDATA[Wed, 30 Dec 2026 19:00:00 GMT]]></pubDate>
  </item></channel></rss>`;
  const parsed = parseArticleRss(xml, "Federal Reserve", "finance");
  assert.equal(parsed[0].publishedAt, "2026-12-30T19:00:00.000Z");
  const split = splitLiveArticles([
    { title: "Quanta old", url: "https://example.com/q", publishedAt: "2026-12-14T14:50:19.000Z" },
    { title: "HN new", url: "https://example.com/h", publishedAt: "2027-01-01T04:28:53.000Z" },
    { title: "Undated", url: "https://example.com/u", publishedAt: null }
  ], NOW);
  assert.deepEqual(split.live.map((item) => item.title), ["HN new", "Quanta old"]);
  assert.equal(split.archive.some((item) => item.title === "Undated"), true);
});

test("food coupons block tobacco, electronics, fashion, and non-grocery Amazon offers", () => {
  assert.equal(isFoodCoupon({ store: "Blinkit", title: "Grab Up To 11% OFF On Rolling Paper & Tobacco" }), false);
  assert.equal(isFoodCoupon({ store: "Amazon", title: "Sale: Up To 80% OFF On Electronics, Mobile & Accessories" }), false);
  assert.equal(isFoodCoupon({ store: "Amazon", title: "Get Up To 70% OFF On EveryDay Needs" }), true);
  assert.equal(isFoodCoupon({ store: "Swiggy", title: "Flat Rs 175 OFF On Food Orders" }), true);
  const unique = dedupeCoupons([
    { store: "Amazon", title: "Get Up To 70% OFF On EveryDay Needs | All Users", code: "" },
    { store: "Amazon", title: "Get Up To 70% OFF On EveryDay Needs | All Users", code: "" }
  ]);
  assert.equal(unique.length, 1);
});

test("a future month-end expiry does not keep a coupon current after 45 days", () => {
  const stale = {
    title: "Get Up To 50% OFF",
    updatedAt: parseCouponStamp("2026-07-18 21:27:13"),
    expiresAt: parseCouponExpiry("Jan 31, 2027")
  };
  assert.equal(isCurrentCoupon(stale, NOW), false);
  assert.equal(isOlderCoupon(stale, NOW), true);
});

test("deal titles drop scraped sort labels", () => {
  assert.equal(
    cleanDealTitle("Swiggy Instamart Loot : Haldiram Chips Starts AT Rs.11/- | Sort - Discount High to Low"),
    "Swiggy Instamart Loot : Haldiram Chips Starts AT Rs.11/-"
  );
});

test("articles dedupe by canonical URL and normalized title", () => {
  const rows = dedupeArticles([
    { title: "Meteor shower to light up sky", url: "https://www.bbc.co.uk/news/a?at_medium=RSS&at_campaign=rss" },
    { title: "Meteor shower to light up sky", url: "https://www.bbc.co.uk/news/b" },
    { title: "Fed rule", url: "https://www.federalreserve.gov/newsevents/pressreleases/other20261201a.htm" },
    { title: "Fed rule", url: "https://www.federalreserve.gov/newsevents/pressreleases/other20261201a.htm" }
  ]);
  assert.equal(rows.length, 2);
  const presented = presentArticleCatalog({
    live: [
      { title: "Same story", url: "https://example.com/live", publishedAt: "2027-01-01T04:00:00.000Z" },
      { title: "Same story", url: "https://example.com/live-copy", publishedAt: "2027-01-01T03:00:00.000Z" }
    ],
    archive: [
      { title: "Old fed", url: "https://www.federalreserve.gov/a.htm", publishedAt: "2026-11-01T00:00:00.000Z" },
      { title: "Old fed", url: "https://www.federalreserve.gov/a.htm", publishedAt: "2026-11-01T00:00:00.000Z" }
    ]
  }, NOW);
  assert.equal(presented.live.length, 1);
  assert.equal(presented.archive.length, 1);
});

test("learn snapshot cleaning drops duplicate live and archive articles", () => {
  const cleaned = cleanLearnSnapshot({
    articles: {
      live: [
        { title: "Same story", url: "https://example.com/live", publishedAt: "2027-01-01T04:00:00.000Z" },
        { title: "Same story", url: "https://example.com/live", publishedAt: "2027-01-01T04:00:00.000Z" }
      ],
      archive: [
        { title: "Old fed", url: "https://www.federalreserve.gov/a.htm", publishedAt: "2026-11-01T00:00:00.000Z" },
        { title: "Old fed", url: "https://www.federalreserve.gov/a.htm", publishedAt: "2026-11-01T00:00:00.000Z" }
      ]
    }
  });
  assert.equal(cleaned.articles.live.length, 1);
  assert.equal(cleaned.articles.archive.length, 1);
});

test("snapshot presentation resorts live articles and does not keep missing dates in live", () => {
  const presented = presentArticleCatalog({
    curated: [{ id: "essay", title: "Curated" }],
    live: [
      { title: "Quanta", url: "https://example.com/q", publishedAt: "2026-12-23T15:18:59.000Z" },
      { title: "Fed", url: "https://example.com/f", publishedAt: null },
      { title: "HN", url: "https://example.com/h", publishedAt: "2027-01-01T04:28:53.000Z" }
    ]
  }, NOW);
  assert.equal(presented.live[0].title, "HN");
  assert.equal(presented.live.some((item) => !item.publishedAt), false);
  assert.equal(presented.curated[0].title, "Curated");
  const retained = retainPreviousCatalog(
    { articles: presented, books: { books: [] }, videos: { videos: [] } },
    { articles: { curated: [], live: [{ title: "Older", url: "https://example.com/old", publishedAt: "2026-11-01T00:00:00.000Z" }] }, books: { books: [] }, videos: { videos: [] } }
  );
  assert.equal(retained.articles.live[0].title, "HN");
  assert.equal(retained.articles.archive.some((item) => item.title === "Older"), true);
});
