const UA =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const FETCH_MS = 12_000;
const CACHE_MS = 120_000;
const cache = new Map();

const STORE_COUPON_PAGES = [
  { store: "Amazon.in", url: "https://www.grabon.in/amazon-coupons/" },
  { store: "Flipkart", url: "https://www.grabon.in/flipkart-coupons/" },
  { store: "Myntra", url: "https://www.grabon.in/myntra-coupons/" },
  { store: "Croma", url: "https://www.grabon.in/croma-coupons/" }
];

export const FOOD_COUPON_PAGES = [
  { store: "Swiggy", url: "https://www.grabon.in/swiggy-coupons/" },
  { store: "Zomato", url: "https://www.grabon.in/zomato-coupons/" },
  { store: "Blinkit", url: "https://www.grabon.in/blinkit-coupons/" },
  { store: "Zepto", url: "https://www.grabon.in/zepto-coupons/" },
  { store: "Swiggy Instamart", url: "https://www.grabon.in/swiggy-instamart-coupons/" },
  { store: "BigBasket", url: "https://www.grabon.in/bigbasket-coupons/" },
  { store: "EatSure", url: "https://www.grabon.in/eatsure-coupons/" },
  { store: "Domino's", url: "https://www.grabon.in/dominos-coupons/" }
];

function cached(key) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  return null;
}

function decode(value) {
  return String(value || "")
    .replace(/&amp;/g, "&")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

export function parseGrabOnCouponsHtml(html, fallbackStore = "Store") {
  const text = String(html || "");
  const parts = text.split('<div class="gc-box');
  const coupons = [];
  for (const part of parts.slice(1)) {
    const chunk = part.slice(0, 6000);
    const merchant = decode((chunk.match(/data-merchant="([^"]+)"/) || [])[1] || fallbackStore);
    const code = decode((chunk.match(/data-code="([^"]*)"/) || [])[1] || "");
    const date = (chunk.match(/data-date="([^"]+)"/) || [])[1] || "";
    const title = decode(((chunk.match(/<p class="title"[^>]*>(.*?)<\/p>/i) || [])[1] || "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
    const cid = (chunk.match(/data-cid="([^"]+)"/) || [])[1] || title;
    const expiryLabel = decode(((chunk.match(/Valid Till:\s*([^<]+)/i) || [])[1] || "")).replace(/\s+/g, " ").trim();
    if (!isUsableCouponTitle(title)) continue;
    const updatedAt = parseCouponStamp(date);
    const expiresAt = parseCouponExpiry(expiryLabel);
    coupons.push({
      id: `grabon-${cid}`,
      store: merchant,
      title,
      code: code && !/activated/i.test(code) ? code : "",
      codeLabel: code || "",
      updatedAt,
      expiresAt,
      expiryLabel: expiryLabel || "",
      dateLabel: couponDateLabel({ updatedAt, expiresAt, expiryLabel }),
      url: STORE_COUPON_PAGES.find((row) => row.store.toLowerCase().includes(merchant.toLowerCase().split(".")[0]))?.url
        || `https://www.grabon.in/${merchant.toLowerCase().replace(/[^a-z0-9]+/g, "")}-coupons/`,
      source: "grabon-coupons",
      kind: /bank/i.test(chunk) ? "bank" : "coupon"
    });
  }
  return coupons;
}

export function parseGrabOnBankOffersHtml(html, store = "Amazon.in") {
  const text = String(html || "");
  const idx = text.search(/Live Bank Offers/i);
  if (idx < 0) return [];
  const table = text.slice(idx, idx + 12_000);
  const rows = table.match(/<tr[\s\S]*?<\/tr>/gi) || [];
  const offers = [];
  for (const row of rows) {
    const cells = [...row.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((match) =>
      decode(match[1].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim()
    );
    if (cells.length < 3) continue;
    if (/bank\/card/i.test(cells[0]) || /offer type/i.test(cells.join(" "))) continue;
    offers.push({
      id: `bank-${store}-${cells.join("|").slice(0, 80)}`,
      store,
      title: cells.filter(Boolean).join(" · "),
      code: "",
      codeLabel: "Bank offer",
      url: store === "Flipkart" ? "https://www.grabon.in/flipkart-coupons/" : "https://www.grabon.in/amazon-coupons/",
      source: "grabon-bank-offers",
      kind: "bank"
    });
  }
  return offers;
}

async function fetchText(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_MS);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { "User-Agent": UA, Accept: "text/html", "Accept-Language": "en-IN,en;q=0.9" }
    });
    const body = await res.text();
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return body;
  } finally {
    clearTimeout(timer);
  }
}

export const COUPON_FRESH_MS = 45 * 24 * 60 * 60 * 1000;

export function isUsableCouponTitle(title) {
  const text = String(title || "").trim();
  if (!text || /^sort by tags$/i.test(text)) return false;
  if (/cpn\.CouponName|'\s*\+\s*cpn\.|CouponName\s*\+/i.test(text)) return false;
  if (/^['"`]\s*\+/.test(text)) return false;
  return true;
}

export function parseCouponStamp(value) {
  const raw = String(value || "").trim();
  if (!raw) return null;
  const local = raw.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)$/);
  const ms = Date.parse(local ? `${local[1]}T${local[2].length === 5 ? `${local[2]}:00` : local[2]}+05:30` : raw);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

export function parseCouponExpiry(value) {
  const raw = String(value || "").replace(/\([^)]*\)/g, "").trim();
  if (!raw) return null;
  const ms = Date.parse(`${raw} 23:59:59 +0530`);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

function istDayLabel(iso) {
  const ms = Date.parse(iso || "");
  if (!Number.isFinite(ms)) return "";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric"
  }).format(new Date(ms));
}

export function couponDateLabel(item) {
  const updated = item?.updatedAt ? `Updated ${istDayLabel(item.updatedAt)} IST` : "";
  const expiry = item?.expiresAt ? `source expiry ${istDayLabel(item.expiresAt)} IST` : "";
  return [updated, expiry].filter(Boolean).join(" · ");
}

export function couponAgeMs(item, now = Date.now()) {
  const updated = Date.parse(item?.updatedAt || "");
  if (!Number.isFinite(updated)) return Number.POSITIVE_INFINITY;
  return now - updated;
}

export function isExpiredCoupon(item, now = Date.now()) {
  const expiry = Date.parse(item?.expiresAt || "");
  return Number.isFinite(expiry) && expiry < now;
}

export function isCurrentCoupon(item, now = Date.now()) {
  if (!isUsableCouponTitle(item?.title) || isExpiredCoupon(item, now)) return false;
  return couponAgeMs(item, now) <= COUPON_FRESH_MS;
}

export function isOlderCoupon(item, now = Date.now()) {
  if (!isUsableCouponTitle(item?.title) || isExpiredCoupon(item, now)) return false;
  const age = couponAgeMs(item, now);
  return Number.isFinite(age) && age > COUPON_FRESH_MS;
}

const FOOD_COUPON_DENY = /\b(tobacco|cigarette|cigar|rolling paper|alcohol|beer|wine|whisky|whiskey|vodka|electronics|mobile|laptop|smartphone|fashion|apparel|clothing|footwear|shoes)\b/i;
const AMAZON_GROCERY = /\b(amazon fresh|fresh|grocery|pantry|everyday needs|atta|rice|dal|milk|snack)\b/i;

export function isFoodCoupon(item) {
  const store = String(item?.store || "");
  const title = String(item?.title || "");
  const hay = `${title} ${store}`;
  if (FOOD_COUPON_DENY.test(hay)) return false;
  if (/amazon/i.test(store) || /amazon/i.test(title)) return AMAZON_GROCERY.test(title) && !FOOD_COUPON_DENY.test(title);
  return true;
}

export function couponDedupeKey(item) {
  const title = String(item?.title || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const store = String(item?.store || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
  const code = String(item?.code || "").toLowerCase().trim();
  return `${store}|${title}|${code}`;
}

export function dedupeCoupons(items) {
  const seen = new Set();
  const out = [];
  for (const item of items || []) {
    const key = couponDedupeKey(item);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

export const COUPON_STORE_CAP = 4;

export function mixCouponsByStore(items, limit = 30, perStore = COUPON_STORE_CAP) {
  const groups = new Map();
  for (const item of items) {
    const key = item.store || "Store";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  for (const rows of groups.values()) {
    rows.sort((a, b) => Date.parse(b.updatedAt || 0) - Date.parse(a.updatedAt || 0));
    rows.splice(perStore);
  }
  const mixed = [];
  let added = true;
  while (mixed.length < limit && added) {
    added = false;
    for (const rows of groups.values()) {
      if (!rows.length) continue;
      mixed.push(rows.shift());
      added = true;
      if (mixed.length >= limit) break;
    }
  }
  return mixed.sort((a, b) => Date.parse(b.updatedAt || 0) - Date.parse(a.updatedAt || 0));
}

function matchesQuery(title, query) {
  const tokens = String(query || "").toLowerCase().split(/\s+/).filter((token) => token.length > 2);
  if (!tokens.length) return true;
  const hay = title.toLowerCase();
  return tokens.some((token) => hay.includes(token));
}

export async function fetchCoupons(query = "", mode = "shopping") {
  const pagesToFetch = mode === "food" ? FOOD_COUPON_PAGES : STORE_COUPON_PAGES;
  const key = `coupons:${mode}:${String(query || "").toLowerCase()}`;
  const hit = cached(key);
  if (hit) return hit;

  const sources = [];
  const errors = [];
  const items = [];
  const pages = await Promise.allSettled(
    pagesToFetch.map(async (page) => ({ page, html: await fetchText(page.url) }))
  );
  for (const result of pages) {
    if (result.status !== "fulfilled") {
      errors.push(result.reason?.message || "Coupon feed unavailable");
      continue;
    }
    const { page, html } = result.value;
    sources.push(page.url);
    items.push(...parseGrabOnCouponsHtml(html, page.store));
    if (page.store === "Amazon.in" || page.store === "Flipkart") {
      items.push(...parseGrabOnBankOffersHtml(html, page.store));
    }
  }

  const scoped = dedupeCoupons(items).filter((item) => matchesQuery(`${item.title} ${item.store}`, query) && (mode !== "food" || isFoodCoupon(item)));
  const current = scoped.filter((item) => isCurrentCoupon(item));
  const older = scoped.filter((item) => isOlderCoupon(item)).sort((a, b) => Date.parse(b.updatedAt || 0) - Date.parse(a.updatedAt || 0));
  const mixed = query ? current.sort((a, b) => Date.parse(b.updatedAt || 0) - Date.parse(a.updatedAt || 0)).slice(0, 30) : mixCouponsByStore(current, 30);
  let otherItems = [];
  if (query && !mixed.length) {
    const fallback = await fetchCoupons("", mode);
    otherItems = fallback.items || [];
  }
  const payload = {
    ok: mixed.length > 0,
    matched: !query || mixed.length > 0,
    query,
    sources,
    errors,
    items: mixed,
    otherItems,
    olderItems: older.slice(0, 20),
    storeLinks: pagesToFetch.map((page) => ({
      store: page.store,
      url: page.url,
      label: `Open live ${page.store} coupons`
    })),
    note: query && !mixed.length
      ? `No current offers matching "${query}".`
      : mixed.length
        ? "Recently updated coupons from public GrabOn pages. A generic month-end expiry is not treated as proof the offer is still current."
        : "No recently updated coupons right now. Use the labeled store coupon pages — SHADOW does not invent codes."
  };
  cache.set(key, { at: Date.now(), value: payload });
  return payload;
}
