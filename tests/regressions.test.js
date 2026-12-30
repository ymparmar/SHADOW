import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pickOpenLibraryDoc, titlesMatch } from "../src/services/bookMatch.js";
import { filterDealsForMode, isFoodDeal } from "../src/services/deals.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("Open Library hits must match the catalog title and author", () => {
  assert.equal(titlesMatch("The Psychology of Money", "Psychology of Money"), true);
  assert.equal(titlesMatch("The Psychology of Money", "Rich Dad Poor Dad"), false);
  const doc = pickOpenLibraryDoc([
    { title: "Rich Dad Poor Dad", author_name: ["Robert Kiyosaki"], cover_i: 1, key: "/works/OL1W" },
    { title: "The Psychology of Money", author_name: ["Morgan Housel"], cover_i: 2, key: "/works/OL2W" }
  ], "The Psychology of Money", "Morgan Housel");
  assert.equal(doc.cover_i, 2);
});

test("shopping and food deal lists stay separate", () => {
  const items = [
    { title: "iPhone 16 deal", store: "Amazon", category: "mobiles" },
    { title: "Swiggy biryani coupon", store: "Swiggy", category: "grocery" },
    { title: "Aashirvaad atta 5kg", store: "Blinkit", category: "grocery" },
    { title: "TOOBIL Wooden Blocks/Domino Game for Kids", store: "Amazon", category: "all" },
    { title: "Wall Mounted Soap Dish Holder", store: "Flipkart", category: "home" }
  ];
  const shopping = filterDealsForMode(items, "shopping", "all");
  const food = filterDealsForMode(items, "food", "grocery");
  assert.equal(shopping.some((row) => /iphone/i.test(row.title)), true);
  assert.equal(shopping.some((row) => /biryani|atta/i.test(row.title)), false);
  assert.equal(food.every((row) => isFoodDeal(row)), true);
  assert.equal(food.some((row) => /iphone|domino game|soap dish/i.test(row.title)), false);
  assert.equal(shopping.some((row) => /domino game|soap dish/i.test(row.title)), true);
});

test("cron refresh rejects the old query flag", () => {
  const api = fs.readFileSync(path.join(ROOT, "src/routes/api.js"), "utf8");
  const auth = fs.readFileSync(path.join(ROOT, "src/services/cronAuth.js"), "utf8");
  assert.match(api, /cronAuthorized/);
  assert.match(api, /cronSecretConfigured/);
  assert.match(auth, /CRON_SECRET/);
  assert.doesNotMatch(auth, /vercel-cron/);
  assert.doesNotMatch(api, /query\.cron/);
});

test("book and video openers use stable ids", () => {
  const books = fs.readFileSync(path.join(ROOT, "public/js/books.js"), "utf8");
  const videos = fs.readFileSync(path.join(ROOT, "public/js/videos.js"), "utf8");
  assert.match(books, /data-book-id/);
  assert.match(books, /row\.id === id/);
  assert.match(videos, /data-video-play/);
  assert.match(videos, /row\.id === id/);
});
