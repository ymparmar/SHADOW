import test from "node:test";
import assert from "node:assert/strict";
import { classifyProductMatch, couponMatchesQuery, rankProductResults } from "../public/js/product-match.js";
import { cleanLearnSnapshot } from "../src/services/learnRefresh.js";

test("exact model matches outrank cheaper nearby models", () => {
  assert.equal(classifyProductMatch("Samsung Galaxy F07 (Green, 64 GB)", "Samsung Galaxy F07"), "exact");
  assert.equal(classifyProductMatch("Samsung Galaxy A05 (Light Green, 128 GB)", "Samsung Galaxy F07"), "variant");
  assert.equal(classifyProductMatch("Samsung Galaxy F70e", "Samsung Galaxy F07"), "variant");
  assert.equal(classifyProductMatch("Apple iPhone 16 (Black, 128 GB)", "iPhone 16"), "exact");
  assert.equal(classifyProductMatch("Apple iPhone 16e (Black, 256 GB)", "iPhone 16"), "variant");
  assert.equal(classifyProductMatch("Apple iPhone 16 Plus (Black, 128 GB)", "iPhone 16"), "variant");
  assert.equal(classifyProductMatch("Apple iPhone 16 Pro (Black, 128 GB)", "iPhone 16"), "variant");
  assert.equal(classifyProductMatch("boAt Rockerz 550 Bluetooth", "boAt Rockerz 550"), "exact");
  assert.equal(classifyProductMatch("boAt Rockerz 413 Bluetooth", "boAt Rockerz 550"), "variant");
  assert.equal(classifyProductMatch("boAt Rockerz Plus 550 Bluetooth", "boAt Rockerz 550"), "variant");
  assert.equal(classifyProductMatch("Daawat Rozana Rice 5 kg", "rice 5kg"), "exact");
  assert.equal(classifyProductMatch("Value Life Kalimoonch Rice 5 kgs", "rice 5kg"), "exact");
  assert.equal(classifyProductMatch("Daawat Rozana Rice 1 kg", "rice 5kg"), "variant");
  assert.equal(classifyProductMatch("Sony WH-CH520 Headphones", "headphones"), "exact");
});

test("ranking puts the cheapest exact match first and labels a missing exact item", () => {
  const ranked = rankProductResults([
    { title: "Samsung Galaxy A05", priceInr: 7999, store: "Flipkart" },
    { title: "Samsung Galaxy F07 (Green, 64 GB)", priceInr: 11999, store: "Flipkart" },
    { title: "Samsung Galaxy F07 (Black, 64 GB)", priceInr: 11399, store: "Flipkart", discountPct: 12 }
  ], "Samsung Galaxy F07");
  assert.equal(ranked.exact[0].priceInr, 11399);
  assert.equal(ranked.cheapest.title.includes("F07"), true);
  assert.equal(ranked.alternatives[0].title.includes("A05"), true);

  const missing = rankProductResults([
    { title: "Apple iPhone 16e (Black, 256 GB)", priceInr: 69900 },
    { title: "Apple iPhone 14", priceInr: 64900 }
  ], "iPhone 16");
  assert.equal(missing.exactFound, false);
  assert.match(missing.note, /Exact item/);
  assert.equal(missing.alternatives[0].title.includes("16e"), true);
});

test("coupon matching requires the searched product tokens", () => {
  assert.equal(couponMatchesQuery("Amazon Hot New Releases: Price Starting From Rs 149", "Amazon.in", "rice 5kg"), false);
  assert.equal(couponMatchesQuery("Headphones and Speakers Up To 60% OFF", "Flipkart", "headphones"), true);
});

test("learn snapshot decoding clears leftover video title entities", () => {
  const cleaned = cleanLearnSnapshot({
    articles: { live: [], archive: [] },
    videos: { videos: [{ title: "Hacking &amp; NSA", liveTitle: "Claude &amp; Code" }] }
  });
  assert.equal(cleaned.videos.videos[0].title, "Hacking & NSA");
  assert.equal(cleaned.videos.videos[0].liveTitle, "Claude & Code");
});
