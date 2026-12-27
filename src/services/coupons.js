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
    const chunk = part.slice(0, 2500);
    const merchant = decode((chunk.match(/data-merchant="([^"]+)"/) || [])[1] || fallbackStore);
    const code = decode((chunk.match(/data-code="([^"]*)"/) || [])[1] || "");
    const date = (chunk.match(/data-date="([^"]+)"/) || [])[1] || "";
    const title = decode(((chunk.match(/<p class="title"[^>]*>(.*?)<\/p>/i) || [])[1] || "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
    const cid = (chunk.match(/data-cid="([^"]+)"/) || [])[1] || title;
    if (!title || /^sort by tags$/i.test(title)) continue;
    coupons.push({
      id: `grabon-${cid}`,
      store: merchant,
      title,
      code: code && !/activated/i.test(code) ? code : "",
      codeLabel: code || "",
      updatedAt: date,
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

  const filtered = items.filter((item) => matchesQuery(`${item.title} ${item.store}`, query));
  const payload = {
    ok: filtered.length > 0,
    query,
    sources,
    errors,
    items: filtered.slice(0, 30),
    storeLinks: pagesToFetch.map((page) => ({
      store: page.store,
      url: page.url,
      label: `Open live ${page.store} coupons`
    })),
    note: filtered.length
      ? "Live coupons and bank offers parsed from public GrabOn pages. Codes appear only when the source published them."
      : "No matching live coupons came back. Use the labeled store coupon pages — SHADOW does not invent codes."
  };
  cache.set(key, { at: Date.now(), value: payload });
  return payload;
}
