import { extractProductQuery } from "./intent.js";
import { fetchCoupons } from "./coupons.js";
import { parseRssItems, parseDealMagnetDescription, sanitizeQuery } from "./deals.js";

const UA =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

export const FOOD_SEARCH_LINKS = [
  { store: "Swiggy", url: (q) => `https://www.swiggy.com/search?query=${encodeURIComponent(q)}` },
  { store: "Zomato", url: (q) => `https://www.zomato.com/search?q=${encodeURIComponent(q)}` },
  { store: "Blinkit", url: (q) => `https://blinkit.com/s/?q=${encodeURIComponent(q)}` },
  { store: "Zepto", url: (q) => `https://www.zeptonow.com/search?query=${encodeURIComponent(q)}` },
  { store: "Swiggy Instamart", url: (q) => `https://www.swiggy.com/instamart/search?query=${encodeURIComponent(q)}` },
  { store: "BigBasket", url: (q) => `https://www.bigbasket.com/ps/?q=${encodeURIComponent(q)}` },
  { store: "EatSure", url: (q) => `https://www.eatsure.com/search?q=${encodeURIComponent(q)}` },
  { store: "Domino's", url: (q) => `https://www.dominos.co.in/` }
];

const FOOD_WORDS = [
  "biryani", "pizza", "burger", "milk", "bread", "coffee", "tea", "rice", "atta", "dal",
  "grocery", "snack", "chocolate", "juice", "paneer", "chicken", "meal", "combo", "zepto",
  "blinkit", "swiggy", "zomato", "instamart", "bigbasket", "dominos", "domino", "eatsure",
  "restaurant", "food", "grocery"
];

function looksLikeFoodDeal(title) {
  const hay = String(title || "").toLowerCase();
  return FOOD_WORDS.some((word) => hay.includes(word));
}

async function loadDealMagnetFood(query) {
  const res = await fetch("https://www.dealsmagnet.com/feed/", {
    headers: { "User-Agent": UA, Accept: "application/rss+xml,application/xml,text/xml" }
  });
  if (!res.ok) throw new Error(`Dealsmagnet HTTP ${res.status}`);
  const xml = await res.text();
  const tokens = query.toLowerCase().split(/\s+/).filter((token) => token.length > 2);
  return parseRssItems(xml)
    .map((item) => {
      const parsed = parseDealMagnetDescription(item.description);
      return {
        id: item.link,
        title: item.title,
        store: /swiggy|zomato|blinkit|zepto|bigbasket|instamart|domino|eatsure/i.test(`${item.title} ${item.description}`)
          ? (item.title.match(/swiggy|zomato|blinkit|zepto|bigbasket|instamart|domino'?s?|eatsure/i) || ["Deal feed"])[0]
          : "Deal feed",
        priceInr: parsed.priceInr,
        mrpInr: parsed.mrpInr,
        discountPct: parsed.discountPct,
        url: item.link,
        source: "dealsmagnet-rss",
        livePrice: parsed.priceInr != null,
        updatedLabel: parsed.updatedLabel
      };
    })
    .filter((item) => {
      const hay = item.title.toLowerCase();
      const queryHit = tokens.length ? tokens.some((token) => hay.includes(token)) : true;
      return queryHit && (looksLikeFoodDeal(item.title) || tokens.length > 0);
    });
}

export async function searchFood(rawQuery) {
  const extracted = extractProductQuery(rawQuery);
  const query = sanitizeQuery(extracted);
  if (query.length < 2) {
    const err = new Error("Enter a dish, restaurant, or grocery item.");
    err.status = 400;
    throw err;
  }

  const sources = [];
  const errors = [];
  const items = [];

  const [coupons, deals] = await Promise.allSettled([
    fetchCoupons(query, "food"),
    loadDealMagnetFood(query)
  ]);

  let couponPayload = { items: [], storeLinks: [], note: "" };
  if (coupons.status === "fulfilled") {
    sources.push("grabon-food-coupons");
    couponPayload = coupons.value;
    if (!couponPayload.items.length) {
      const allFood = await fetchCoupons("", "food");
      couponPayload = {
        ...allFood,
        note: `No coupon title matched "${query}". Showing live Swiggy, Zomato, Blinkit, Zepto, Instamart, BigBasket, EatSure, and Domino's offers from the public feed.`
      };
    }
  } else {
    errors.push(`Coupons: ${coupons.reason?.message || "unavailable"}`);
  }

  if (deals.status === "fulfilled") {
    sources.push("dealsmagnet-rss");
    items.push(...deals.value);
  } else {
    errors.push(`Dealsmagnet: ${deals.reason?.message || "unavailable"}`);
  }

  return {
    ok: items.length > 0 || (couponPayload.items || []).length > 0,
    mode: "food",
    query,
    originalQuery: String(rawQuery || ""),
    sources,
    errors,
    items: items.slice(0, 30),
    coupons: (couponPayload.items || []).slice(0, 30),
    fallbacks: FOOD_SEARCH_LINKS.map((row) => ({
      store: row.store,
      url: row.url(query),
      label: `Open live ${row.store} search`,
      livePrice: false
    })),
    couponLinks: couponPayload.storeLinks || [],
    note: "Live food and grocery coupons/deals from public feeds. App search links are labeled separately and never invent prices."
  };
}
