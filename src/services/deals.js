import { extractProductQuery } from "./intent.js";
import { fetchCoupons } from "./coupons.js";
import { nearbyMapsUrl } from "./geo.js";
import { rankProductResults } from "../../public/js/product-match.js";

const UA =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const FETCH_MS = 12_000;
const CACHE_MS = 90_000;

const cache = new Map();

const STORE_SEARCH = [
  { store: "Amazon.in", url: (q) => `https://www.amazon.in/s?k=${encodeURIComponent(q)}` },
  { store: "Flipkart", url: (q) => `https://www.flipkart.com/search?q=${encodeURIComponent(q)}` },
  { store: "Myntra", url: (q) => `https://www.myntra.com/${encodeURIComponent(q)}` },
  { store: "Croma", url: (q) => `https://www.croma.com/searchB?q=${encodeURIComponent(q)}` },
  { store: "Reliance Digital", url: (q) => `https://www.reliancedigital.in/search?q=${encodeURIComponent(q)}` },
  { store: "Tata CLiQ", url: (q) => `https://www.tatacliq.com/search/?searchCategory=all&text=${encodeURIComponent(q)}` },
  { store: "Meesho", url: (q) => `https://www.meesho.com/search?q=${encodeURIComponent(q)}` }
];

const CATEGORY_KEYWORDS = {
  electronics: ["laptop", "tv", "earbud", "headphone", "charger", "camera", "speaker", "ssd", "monitor", "tablet", "power bank", "router"],
  mobiles: ["iphone", "mobile", "phone", "galaxy", "pixel", "oneplus", "redmi", "realme", "vivo", "oppo", "5g"],
  fashion: ["shirt", "shoe", "sneaker", "dress", "jean", "kurta", "saree", "nike", "adidas", "watch", "bag", "tshirt", "t-shirt"],
  home: ["kitchen", "bed", "sofa", "furniture", "lamp", "curtain", "mattress", "cooker", "mixer", "vacuum"],
  grocery: ["atta", "rice", "oil", "soap", "shampoo", "dal", "sugar", "masala", "grocery"]
};

function cached(key) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  return null;
}

function setCache(key, value) {
  cache.set(key, { at: Date.now(), value });
}

export function sanitizeQuery(raw) {
  return String(raw || "")
    .replace(/[\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}

export function parseInr(text) {
  const match = String(text || "").replace(/,/g, "").match(/(?:₹|rs\.?|inr)\s*([0-9]+(?:\.[0-9]{1,2})?)/i);
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) && value > 0 ? value : null;
}

export function parseDealMagnetDescription(description) {
  const text = decodeXml(String(description || "")).replace(/<[^>]+>/g, " ");
  const price = parseInr((text.match(/offer price of\s*₹\s*[0-9,]+(?:\.[0-9]{1,2})?/i) || [])[0] || "");
  const mrpMatch = text.match(/MRP:\s*₹\s*([0-9,]+(?:\.[0-9]{1,2})?)/i);
  const discountAmt = text.match(/Discount:\s*₹\s*([0-9,]+(?:\.[0-9]{1,2})?)/i);
  const pct = text.match(/([0-9]+(?:\.[0-9]+)?)\s*%\s*off/i);
  const updated = text.match(/Last Updated on\s+([0-9]{1,2}(?:st|nd|rd|th)?\s+[A-Za-z]+,?\s+[0-9]{4})/i);
  return {
    priceInr: price,
    mrpInr: mrpMatch ? Number(mrpMatch[1].replace(/,/g, "")) : null,
    discountInr: discountAmt ? Number(discountAmt[1].replace(/,/g, "")) : null,
    discountPct: pct ? Number(pct[1]) : null,
    updatedLabel: updated ? updated[1] : ""
  };
}

export function parseRssItems(xml) {
  const items = [];
  const blocks = String(xml || "").match(/<item>([\s\S]*?)<\/item>/gi) || [];
  for (const block of blocks) {
    const title = decodeXml(inner(block, "title"));
    const link = decodeXml(inner(block, "link"));
    const description = inner(block, "description");
    const category = decodeXml(inner(block, "category"));
    if (!title || !link) continue;
    items.push({ title, link, description, category });
  }
  return items;
}

function extractAssignedJson(html, marker) {
  const source = String(html || "");
  const start = source.indexOf(marker);
  if (start < 0) return null;
  const brace = source.indexOf("{", start + marker.length);
  if (brace < 0) return null;
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let i = brace; i < source.length; i += 1) {
    const ch = source[i];
    if (inString) {
      if (escape) escape = false;
      else if (ch === "\\") escape = true;
      else if (ch === "\"") inString = false;
      continue;
    }
    if (ch === "\"") inString = true;
    else if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(brace, i + 1);
    }
  }
  return null;
}

export function parseFlipkartSearchHtml(html) {
  const raw = extractAssignedJson(html, "window.__INITIAL_STATE__");
  if (!raw) return [];
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  const slots = data?.multiWidgetState?.widgetsData?.slots;
  if (!Array.isArray(slots)) return [];
  const out = [];
  for (const slot of slots) {
    const products = slot?.slotData?.widget?.data?.products;
    if (!Array.isArray(products)) continue;
    for (const product of products) {
      const value = product?.value || {};
      const titles = value.titles || {};
      const pricing = value.pricing || {};
      const title = titles.title || titles.newTitle || "";
      const price = Number(pricing.displayPrice);
      if (!title || !Number.isFinite(price) || price <= 0) continue;
      const pid = value.productMeta?.productId || product?.action?.params?.productId || "";
      const mrp = Number(pricing.strikeOffPrice);
      const discountPct = Number(pricing.discountPercentage);
      out.push({
        id: pid || title,
        title,
        store: "Flipkart",
        priceInr: price,
        mrpInr: Number.isFinite(mrp) && mrp > price ? mrp : null,
        discountPct: Number.isFinite(discountPct) && discountPct > 0 ? discountPct : null,
        url: pid ? `https://www.flipkart.com/p/item?pid=${encodeURIComponent(pid)}` : `https://www.flipkart.com/search?q=${encodeURIComponent(title)}`,
        source: "flipkart-search",
        livePrice: true
      });
    }
  }
  return out;
}

export function parseGrabOnDealsHtml(html) {
  const text = String(html || "");
  const cards = [];
  const re = /<p data-type="dealName"[^>]*title="([^"]+)"[^>]*>[\s\S]*?<span data-type="byMerc">By\s*([^<]+)<\/span>[\s\S]*?<p class="price">₹\s*([0-9,]+)\s*(?:<strike>₹\s*([0-9,]+)<\/strike>)?/gi;
  let match;
  while ((match = re.exec(text))) {
    const title = cleanDealTitle(decodeXml(match[1]).trim());
    const store = decodeXml(match[2]).trim();
    const price = Number(match[3].replace(/,/g, ""));
    const mrp = match[4] ? Number(match[4].replace(/,/g, "")) : null;
    if (!title || !Number.isFinite(price) || price <= 0) continue;
    cards.push({
      id: `${store}:${title}:${price}`,
      title,
      store: store || "GrabOn",
      priceInr: price,
      mrpInr: Number.isFinite(mrp) && mrp > price ? mrp : null,
      discountPct: Number.isFinite(mrp) && mrp > price ? Math.round(((mrp - price) / mrp) * 100) : null,
      url: "https://www.grabon.in/deals/",
      source: "grabon-deals",
      livePrice: true
    });
  }
  return cards;
}

function inner(block, tag) {
  const match = String(block).match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, "i"));
  return match ? match[1].replace(/<!\[CDATA\[|\]\]>/g, "").trim() : "";
}

export function cleanDealTitle(title) {
  return decodeXml(String(title || ""))
    .replace(/\s*\|\s*Sort\s*-\s*[^|]+/gi, "")
    .replace(/\s*\|\s*(Discount High to Low|Price Low to High|Popularity|Newest First)\s*$/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function decodeXml(value) {
  return String(value || "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)));
}

function storeFromText(text) {
  const lower = String(text || "").toLowerCase();
  if (lower.includes("flipkart")) return "Flipkart";
  if (lower.includes("amazon")) return "Amazon.in";
  if (lower.includes("myntra")) return "Myntra";
  if (lower.includes("croma")) return "Croma";
  if (lower.includes("reliance")) return "Reliance Digital";
  if (lower.includes("tata cliq") || lower.includes("tatacliq")) return "Tata CLiQ";
  if (lower.includes("meesho")) return "Meesho";
  if (lower.includes("ajio")) return "AJIO";
  if (lower.includes("nykaa")) return "Nykaa";
  return "Deal feed";
}

function matchesQuery(title, query) {
  const tokens = query.toLowerCase().split(" ").filter((token) => token.length > 1);
  if (!tokens.length) return true;
  const hay = title.toLowerCase();
  return tokens.every((token) => hay.includes(token));
}

function hasTerm(hay, terms) {
  return terms.some((term) => new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(hay));
}

export function classifyDealCategory(item) {
  const hay = String(item?.title || "").toLowerCase();
  const mobileDeny = /\b(stove|burner|necklace|jewel|jewels|hub|usb|charger|galaxy gift)\b/;
  const mobileAllow = ["iphone", "smartphone", "mobile phone", "pixel", "oneplus", "redmi", "realme", "vivo", "oppo", "iqoo", "nothing phone"];
  if (!mobileDeny.test(hay) && (hasTerm(hay, mobileAllow) || /\bgalaxy\s*[samfz]\d/i.test(hay) || (/\b(phone|mobile)\b/.test(hay) && !/\b(case|cover|holder|stand)\b/.test(hay)))) {
    return "mobiles";
  }
  const electronicsDeny = /\b(backpack|trolley|bag|desk|chair|stove|necklace|cabinet|unit|table|stand|light)\b/;
  const electronicsAllow = ["laptop", "television", "tv", "earbud", "earbuds", "headphone", "headphones", "earphone", "speaker", "ssd", "monitor", "tablet", "power bank", "router", "hdmi", "bluetooth speaker"];
  if (!electronicsDeny.test(hay) && hasTerm(hay, electronicsAllow)) return "electronics";
  const fashionDeny = /\b(garbage|trash|dustbin|shoe rack|shoe cabinets?|lunch box|suitcase|trolley|bean bag|dresser|mirror|flask|bottle)\b/;
  const fashionAllow = ["shirt", "tshirt", "t-shirt", "shoe", "shoes", "sneaker", "sneakers", "sandal", "sandals", "dress", "jean", "jeans", "kurta", "saree", "sweatshirt", "hoodie", "jacket", "kurti", "watch"];
  if (!fashionDeny.test(hay) && hasTerm(hay, fashionAllow)) return "fashion";
  const groceryDeny = /\b(perfume|kettle|chair|sandal|shoe|furniture|stove|necklace|suitcase|table|mattress|cup|saucer|shaker|sponge|scrubber|eraser)\b/;
  const groceryAllow = ["atta", "rice", "dal", "sugar", "masala", "grocery", "dates", "khajoor", "khajur", "kombucha", "snack", "snacks", "oil", "flour", "salt", "spice", "rasgulla", "gulab jamun", "shampoo", "soap", "tissue", "diaper"];
  if (!groceryDeny.test(hay) && hasTerm(hay, groceryAllow)) return "grocery";
  const homeDeny = /\b(toy|preschool|necklace|perfume)\b/;
  const homeAllow = ["kitchen", "bed", "sofa", "furniture", "lamp", "curtain", "mattress", "cooker", "mixer", "vacuum", "kettle", "chair", "table", "storage"];
  if (!homeDeny.test(hay) && hasTerm(hay, homeAllow)) return "home";
  return "all";
}

export function sourceDateLabel(item) {
  const raw = String(item?.updatedLabel || item?.sourceDate || "").trim();
  if (!raw) return "source date not published";
  const cleaned = raw.replace(/(\d+)(st|nd|rd|th)\b/gi, "$1");
  const ms = Date.parse(cleaned);
  if (!Number.isFinite(ms)) return `Source date ${raw}`;
  const stamp = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric"
  }).format(new Date(ms));
  return `Source date ${stamp} IST`;
}

const PHONE_ACCESSORY = /\b(case|cover|charger|cable|screen guard|tempered glass|screen protector|earbuds?|headphones?|holder|stand|pouch|skin|tempered)\b/i;
const PHONE_BRAND = /(?:^|[^a-z0-9])(samsung|galaxy|realme|vivo|oppo|oneplus|redmi|xiaomi|poco|lava|hmd|mivi|motorola|nokia|iqoo|iphone|pixel|nothing|infinix|tecno|honor|ai\+)(?:[^a-z0-9]|$)/i;

export function isPhoneAccessory(title) {
  return PHONE_ACCESSORY.test(String(title || ""));
}

export function isActualPhone(item) {
  const title = String(item?.title || "");
  if (!title || isPhoneAccessory(title)) return false;
  if (/\b(tablet|ipad|laptop|watch|stove|necklace)\b/i.test(title)) return false;
  if (classifyDealCategory({ title }) === "mobiles") return true;
  return PHONE_BRAND.test(title) && /\b\d+\s*gb\b/i.test(title);
}

export function hasPublishedDiscount(item) {
  const price = Number(item?.priceInr);
  const mrp = Number(item?.mrpInr);
  const off = Number(item?.discountPct);
  return (Number.isFinite(off) && off > 0) || (Number.isFinite(price) && Number.isFinite(mrp) && mrp > price && price > 0);
}

export function phoneDedupeKey(item) {
  return String(item?.title || "").toLowerCase().replace(/[^a-z0-9+]+/g, " ").trim();
}

export function selectDiscountedPhones(items) {
  const seen = new Set();
  const out = [];
  for (const item of items || []) {
    if (!isActualPhone(item) || !hasPublishedDiscount(item)) continue;
    const key = phoneDedupeKey(item);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({
      ...item,
      category: "mobiles",
      sourceDateLabel: item.sourceDateLabel || sourceDateLabel(item)
    });
  }
  return out;
}

async function loadDiscountedPhones() {
  const hit = cached("mobile-phones");
  if (hit) return hit;
  const queries = ["smartphone", "5G phone"];
  const settled = await Promise.allSettled(queries.map((query) => searchFlipkart(query)));
  const rows = settled.flatMap((row) => (row.status === "fulfilled" ? row.value : []));
  const phones = selectDiscountedPhones(rows);
  setCache("mobile-phones", phones);
  return phones;
}

function categoryOf(title) {
  return classifyDealCategory({ title });
}

function istStamp(date = new Date()) {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).format(date) + " IST";
}

async function fetchText(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_MS);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        "User-Agent": UA,
        Accept: "text/html,application/rss+xml,application/xml,application/json;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-IN,en;q=0.9"
      }
    });
    const text = await res.text();
    if (!res.ok) {
      const err = new Error(`HTTP ${res.status} for ${url}`);
      err.status = res.status;
      throw err;
    }
    return text;
  } finally {
    clearTimeout(timer);
  }
}

function sortByPrice(items) {
  return [...items].sort((a, b) => {
    const ap = Number.isFinite(a.priceInr) ? a.priceInr : Number.POSITIVE_INFINITY;
    const bp = Number.isFinite(b.priceInr) ? b.priceInr : Number.POSITIVE_INFINITY;
    if (ap !== bp) return ap - bp;
    return (b.discountPct || 0) - (a.discountPct || 0);
  });
}

function fallbackLinks(query) {
  return STORE_SEARCH.map((row) => ({
    store: row.store,
    url: row.url(query),
    label: `Open live ${row.store} search`,
    livePrice: false
  }));
}

async function loadDealMagnetFeed() {
  const hit = cached("dm-feed");
  if (hit) return hit;
  const xml = await fetchText("https://www.dealsmagnet.com/feed/");
  const items = parseRssItems(xml).map((item) => {
    const parsed = parseDealMagnetDescription(item.description);
    return {
      id: item.link,
      title: cleanDealTitle(item.title),
      store: storeFromText(`${item.title} ${item.description} ${item.link}`),
      priceInr: parsed.priceInr ?? parseInr(item.title),
      mrpInr: parsed.mrpInr,
      discountPct: parsed.discountPct,
      discountInr: parsed.discountInr,
      url: item.link,
      source: "dealsmagnet-rss",
      livePrice: parsed.priceInr != null,
      updatedLabel: parsed.updatedLabel,
      sourceDateLabel: sourceDateLabel({ updatedLabel: parsed.updatedLabel }),
      category: classifyDealCategory({ title: cleanDealTitle(item.title) })
    };
  });
  setCache("dm-feed", items);
  return items;
}

export async function searchFlipkart(query) {
  const html = await fetchText(`https://www.flipkart.com/search?q=${encodeURIComponent(query)}`);
  return parseFlipkartSearchHtml(html);
}

function looksLikeGroceryQuery(query) {
  return /\b(rice|atta|dal|oil|sugar|grocery|milk|bread)\b/i.test(query);
}

export async function searchDeals(rawQuery, { lat, lon } = {}) {
  const extracted = extractProductQuery(rawQuery);
  const query = sanitizeQuery(extracted);
  if (query.length < 2) {
    const err = new Error("Enter at least 2 characters to search live prices.");
    err.status = 400;
    throw err;
  }
  const cacheKey = `search:${query.toLowerCase()}:${lat || ""}:${lon || ""}`;
  const hit = cached(cacheKey);
  if (hit) return hit;

  const sources = [];
  const errors = [];
  const items = [];

  const [flipkart, deals, coupons] = await Promise.allSettled([
    searchFlipkart(query),
    loadDealMagnetFeed(),
    fetchCoupons(query, "shopping")
  ]);
  if (flipkart.status === "fulfilled") {
    sources.push("flipkart-search");
    items.push(...flipkart.value);
  } else {
    errors.push(`Flipkart: ${flipkart.reason?.message || "unavailable"}`);
  }
  if (deals.status === "fulfilled") {
    sources.push("dealsmagnet-rss");
    items.push(...deals.value.filter((item) => matchesQuery(item.title, query)));
  } else {
    errors.push(`Dealsmagnet: ${deals.reason?.message || "unavailable"}`);
  }
  let couponPayload = { items: [], otherItems: [], storeLinks: [], note: "" };
  if (coupons.status === "fulfilled") {
    sources.push("grabon-coupons");
    couponPayload = coupons.value;
  } else {
    errors.push(`Coupons: ${coupons.reason?.message || "unavailable"}`);
  }

  const unique = [];
  const seen = new Set();
  for (const item of sortByPrice(items)) {
    const key = `${item.store}|${item.title}|${item.priceInr || ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (isFoodDeal(item) && !looksLikeGroceryQuery(query)) continue;
    unique.push(item);
  }
  const ranked = rankProductResults(unique, query);
  const stores = [...new Set(ranked.items.map((item) => item.store).filter(Boolean))];

  const payload = {
    ok: ranked.items.length > 0,
    query,
    originalQuery: String(rawQuery || ""),
    fetchedAt: new Date().toISOString(),
    fetchedAtIst: istStamp(),
    sources,
    errors,
    items: ranked.items.slice(0, 40),
    exactItems: ranked.exact.slice(0, 20),
    alternatives: ranked.alternatives.slice(0, 20),
    exactFound: ranked.exactFound,
    specific: ranked.specific,
    cheapest: ranked.cheapest,
    bestDiscount: ranked.bestDiscount,
    storesWithPrices: stores,
    matched: (couponPayload.items || []).length > 0 || ranked.items.length > 0,
    couponMatched: (couponPayload.items || []).length > 0,
    coupons: (couponPayload.items || []).slice(0, 20),
    otherCoupons: (couponPayload.items || []).length ? [] : (couponPayload.otherItems || []).slice(0, 20),
    couponLinks: couponPayload.storeLinks || [],
    olderCoupons: couponPayload.olderItems || [],
    fallbacks: fallbackLinks(query),
    nearbyMapsUrl: nearbyMapsUrl(query, lat, lon),
    note: [
      ranked.note,
      ranked.items.length
        ? `Live prices parsed from public store/deal pages. SHADOW never invents a price.${stores.length === 1 ? ` Only ${stores[0]} returned live prices.` : ""}`
        : "Live price scrape was blocked or empty. Use the labeled store search links — no prices are shown unless a source returned them."
    ].filter(Boolean).join(" ")
  };
  setCache(cacheKey, payload);
  return payload;
}

const FOOD_DENY = /\b(coffee table|tea table|center table|centre table|side table|mattress|furniture|sofa|chair|cup set|mug|saucer|electronics|laptop|iphone|mobile|headphone|earbud|diya|pooja|powerbank|power bank|foundation|compact powder|skin care|skincare|cosmetic|makeup|condom|beard|moustache|lunch box|tiffin|water bottle|tobacco|cigarette|alcohol|beer|wine|fashion|apparel)\b/;
const FOOD_ALLOW = /\b(atta|grocery|biryani|pizza|burger|milk|rice|dal|paneer|chocolate|granola|bread|peanut butter|instant coffee|coffee powder|tea powder|snack|juice|protein powder|swiggy|zomato|blinkit|zepto|bigbasket|instamart|eatsure|dominos|domino'?s)\b/;

export function isFoodDeal(item) {
  const hay = `${item?.title || ""} ${item?.store || ""}`.toLowerCase();
  if (FOOD_DENY.test(hay)) return false;
  if (/\b(swiggy|zomato|blinkit|zepto|bigbasket|instamart|eatsure|dominos|domino'?s)\b/.test(hay)) return true;
  if (/\b(domino game|soap dish|exercise|gym|powerbank|maker|dispenser|organizer|dog|puppy|pet)\b/.test(hay)) return false;
  return FOOD_ALLOW.test(hay);
}

export function filterDealsForMode(items, mode = "shopping", category = "all") {
  const rows = Array.isArray(items) ? items : [];
  if (mode === "food") return rows.filter((item) => isFoodDeal(item));
  const shopping = rows.filter((item) => !isFoodDeal(item)).map((item) => ({
    ...item,
    category: classifyDealCategory(item),
    sourceDateLabel: item.sourceDateLabel || sourceDateLabel(item)
  }));
  if (!category || category === "all") return shopping;
  return shopping.filter((item) => item.category === category);
}

export async function trendingDeals(rawCategory = "all", mode = "shopping") {
  const category = String(rawCategory || "all").toLowerCase();
  const cacheKey = `trend:${mode}:${category}`;
  const hit = cached(cacheKey);
  if (hit) return hit;

  const sources = [];
  const errors = [];
  const items = [];

  const [deals, grabon] = await Promise.allSettled([
    loadDealMagnetFeed(),
    fetchText("https://www.grabon.in/deals/").then(parseGrabOnDealsHtml)
  ]);
  if (deals.status === "fulfilled") {
    sources.push("dealsmagnet-rss");
    items.push(...deals.value);
  } else {
    errors.push(`Dealsmagnet: ${deals.reason?.message || "unavailable"}`);
  }
  if (grabon.status === "fulfilled") {
    sources.push("grabon-deals");
    items.push(...grabon.value.map((item) => {
      const title = cleanDealTitle(item.title);
      return { ...item, title, category: classifyDealCategory({ title }), sourceDateLabel: sourceDateLabel(item) };
    }));
  } else {
    errors.push(`GrabOn: ${grabon.reason?.message || "unavailable"}`);
  }

  if (mode !== "food" && category === "mobiles") {
    try {
      const phones = await loadDiscountedPhones();
      if (phones.length) sources.push("flipkart-search");
      items.push(...phones);
    } catch (err) {
      errors.push(`Flipkart phones: ${err?.message || "unavailable"}`);
    }
  }

  const filtered = mode !== "food" && category === "mobiles"
    ? selectDiscountedPhones(filterDealsForMode(items, mode, "all"))
    : filterDealsForMode(items, mode, category);
  const ranked = [...filtered].sort((a, b) => (b.discountPct || 0) - (a.discountPct || 0) || ((a.priceInr || 1e12) - (b.priceInr || 1e12)));

  const payload = {
    ok: ranked.length > 0,
    category,
    fetchedAt: new Date().toISOString(),
    fetchedAtIst: istStamp(),
    sources,
    errors,
    items: ranked.slice(0, 40),
    note: ranked.length
      ? "Live Indian deal feed. Prices and discounts appear only when the source published them."
      : `No live ${category === "all" ? "" : `${category} `}deals in this category right now. No placeholder prices are shown.`
  };
  setCache(cacheKey, payload);
  return payload;
}
