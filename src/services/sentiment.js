import { getCryptoPrices } from "./crypto.js";

const UA = "SHADOW-v7.2/1.0 (https://github.com/ymparmar/SHADOW; market-regime)";
const CACHE_MS = 60_000;
let cache = { at: 0, payload: null };

const RSS_FEEDS = [
  { source: "CoinTelegraph", url: "https://cointelegraph.com/rss" },
  { source: "Decrypt", url: "https://decrypt.co/feed" }
];

const CRASH_WORDS = ["crash", "plunge", "selloff", "sell-off", "liquidat", "collapse", "hack", "exploit", "ban", "bankrupt", "capitulat"];
const BULL_WORDS = ["rally", "surge", "soar", "record high", "ath", "inflow", "approval", "adoption", "breakout"];

function decode(value) {
  return String(value || "")
    .replace(/<!\[CDATA\[|\]\]>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .trim();
}

export function parseRssHeadlines(xml, source) {
  const items = [];
  const blocks = String(xml || "").match(/<item>([\s\S]*?)<\/item>/gi) || [];
  for (const block of blocks) {
    const title = decode((block.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || "");
    const link = decode((block.match(/<link>([\s\S]*?)<\/link>/i) || [])[1] || "").split("?")[0];
    const published = decode((block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i) || [])[1] || "");
    if (!title || !link) continue;
    items.push({ title, url: link, source, published });
  }
  return items;
}

export function scoreHeadlines(headlines) {
  let crash = 0;
  let bull = 0;
  for (const item of headlines) {
    const hay = item.title.toLowerCase();
    if (CRASH_WORDS.some((word) => hay.includes(word))) crash += 1;
    if (BULL_WORDS.some((word) => hay.includes(word))) bull += 1;
  }
  return { crash, bull, net: bull - crash };
}

export function recommendRegime({ fearGreed, btcChangePct, headlineScore }) {
  const fng = Number(fearGreed);
  const change = Number(btcChangePct);
  const crashNews = Number(headlineScore?.crash || 0);
  const bullNews = Number(headlineScore?.bull || 0);
  const extremeMove = Number.isFinite(change) && Math.abs(change) >= 8;
  const crashTape = Number.isFinite(change) && change <= -3.5 && fng <= 25;
  const crashHeadlines = crashNews >= 3 && crashNews > bullNews && fng <= 30;

  if (extremeMove || crashTape || crashHeadlines) {
    return {
      regime: "Safe Pause",
      strategy: null,
      pauseEntries: true,
      reason: extremeMove
        ? `BTC 24h move ${change.toFixed(2)}% is extreme.`
        : crashTape
          ? `Extreme fear (${fng}) with BTC down ${change.toFixed(2)}%.`
          : `Crash-style headlines (${crashNews}) during fear ${fng}.`
    };
  }

  if (Number.isFinite(fng) && fng >= 55 && Number.isFinite(change) && change >= 1.5) {
    return {
      regime: "Momentum",
      strategy: "momentum",
      pauseEntries: false,
      reason: `Fear & Greed ${fng} with BTC 24h ${change.toFixed(2)}% supports momentum.`
    };
  }

  return {
    regime: "Dip Buyer",
    strategy: "dip",
    pauseEntries: false,
    reason: `Fear & Greed ${Number.isFinite(fng) ? fng : "n/a"} and BTC 24h ${Number.isFinite(change) ? change.toFixed(2) : "n/a"}% fit a dip-buy regime.`
  };
}

async function fetchText(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10_000);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { "User-Agent": UA, Accept: "application/json, application/rss+xml, application/xml, text/xml, */*" }
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return text;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchFearGreed() {
  const raw = await fetchText("https://api.alternative.me/fng/?limit=1");
  const data = JSON.parse(raw);
  const row = data?.data?.[0];
  const value = Number(row?.value);
  if (!Number.isFinite(value)) throw new Error("Fear & Greed feed missing value");
  return {
    value,
    classification: row.value_classification || "",
    timestamp: Number(row.timestamp) * 1000 || Date.now(),
    source: "alternative.me"
  };
}

async function fetchHeadlines() {
  const headlines = [];
  const errors = [];
  for (const feed of RSS_FEEDS) {
    try {
      const xml = await fetchText(feed.url);
      headlines.push(...parseRssHeadlines(xml, feed.source).slice(0, 8));
      if (headlines.length >= 8) break;
    } catch (err) {
      errors.push(`${feed.source}: ${err.message}`);
    }
  }
  return { headlines: headlines.slice(0, 8), errors };
}

export async function getMarketSentiment() {
  if (cache.payload && Date.now() - cache.at < CACHE_MS) return cache.payload;

  const errors = [];
  let fearGreed = null;
  let headlines = [];
  let btcChangePct = null;
  let btcPrice = null;

  try {
    fearGreed = await fetchFearGreed();
  } catch (err) {
    errors.push(`Fear & Greed: ${err.message}`);
  }

  const news = await fetchHeadlines();
  headlines = news.headlines;
  errors.push(...news.errors);

  try {
    const prices = await getCryptoPrices();
    const btc = prices.coins?.find((coin) => coin.symbol === "BTCUSDT");
    btcChangePct = Number(btc?.changePct);
    btcPrice = Number(btc?.priceUsd);
  } catch (err) {
    errors.push(`Prices: ${err.message}`);
  }

  if (!fearGreed && !headlines.length) {
    const err = new Error("Live sentiment sources are unavailable.");
    err.status = 502;
    throw err;
  }

  const headlineScore = scoreHeadlines(headlines);
  const recommendation = recommendRegime({
    fearGreed: fearGreed?.value,
    btcChangePct,
    headlineScore
  });

  const payload = {
    ok: true,
    fetchedAt: new Date().toISOString(),
    fearGreed,
    btcPriceUsd: Number.isFinite(btcPrice) ? btcPrice : null,
    btcChangePct: Number.isFinite(btcChangePct) ? btcChangePct : null,
    headlines,
    headlineScore,
    recommendation,
    errors,
    note: "Live Fear & Greed, public crypto RSS headlines, and BTC 24h change. This is a regime hint, not a profit guarantee."
  };
  cache = { at: Date.now(), payload };
  return payload;
}
