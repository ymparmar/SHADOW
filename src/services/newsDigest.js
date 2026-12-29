import { decodeXml, stripHtml } from "./aiFeed.js";

const UA =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 SHADOW-News/7.7";
const FETCH_MS = 10_000;
const CACHE_MS = 10 * 60_000;

export const NEWS_TOPICS = {
  india: [
    { source: "Google News India", url: "https://news.google.com/rss?hl=en-IN&gl=IN&ceid=IN:en" },
    { source: "The Hindu", url: "https://www.thehindu.com/news/national/feeder/default.rss" },
    { source: "BBC India", url: "https://feeds.bbci.co.uk/news/world/asia/india/rss.xml" }
  ],
  tech: [
    { source: "Google News Tech", url: "https://news.google.com/rss/headlines/section/topic/TECHNOLOGY?hl=en-IN&gl=IN&ceid=IN:en" }
  ],
  business: [
    { source: "Google News Business", url: "https://news.google.com/rss/headlines/section/topic/BUSINESS?hl=en-IN&gl=IN&ceid=IN:en" },
    { source: "Livemint", url: "https://www.livemint.com/rss/news" }
  ],
  sports: [
    { source: "Google News Sports", url: "https://news.google.com/rss/headlines/section/topic/SPORTS?hl=en-IN&gl=IN&ceid=IN:en" }
  ],
  cricket: [
    { source: "ESPNcricinfo", url: "https://www.espncricinfo.com/rss/content/story/feeds/0.xml" }
  ],
  science: [
    { source: "Google News Science", url: "https://news.google.com/rss/headlines/section/topic/SCIENCE?hl=en-IN&gl=IN&ceid=IN:en" }
  ],
  health: [
    { source: "Google News Health", url: "https://news.google.com/rss/headlines/section/topic/HEALTH?hl=en-IN&gl=IN&ceid=IN:en" }
  ],
  entertainment: [
    { source: "Google News Entertainment", url: "https://news.google.com/rss/headlines/section/topic/ENTERTAINMENT?hl=en-IN&gl=IN&ceid=IN:en" }
  ]
};

const cache = new Map();

function inner(block, tag) {
  const match = String(block || "").match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i"));
  return match ? match[1] : "";
}

export function parseNewsRss(xml, source, topic) {
  const items = [];
  const blocks = String(xml || "").match(/<item[\s\S]*?<\/item>/gi) || [];
  for (const block of blocks) {
    const title = stripHtml(inner(block, "title"));
    const link = decodeXml(inner(block, "link") || inner(block, "guid")).trim();
    if (!title || !/^https?:\/\//i.test(link)) continue;
    const published = Date.parse(inner(block, "pubDate") || inner(block, "published") || "");
    items.push({
      id: `${topic}|${link}`,
      title,
      url: link,
      source,
      topic,
      summary: stripHtml(inner(block, "description")).slice(0, 220),
      publishedAt: Number.isFinite(published) ? new Date(published).toISOString() : null
    });
  }
  return items;
}

async function fetchText(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_MS);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "application/rss+xml, application/xml, text/xml, */*" },
      signal: controller.signal
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return text;
  } finally {
    clearTimeout(timer);
  }
}

export function normalizeTopics(raw) {
  const wanted = String(raw || "india")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter((item) => NEWS_TOPICS[item]);
  return wanted.length ? [...new Set(wanted)] : ["india"];
}

export async function getNewsDigest({ topics = "india", limit = 24, refresh = false } = {}) {
  const selected = normalizeTopics(topics);
  const cacheKey = selected.join(",");
  const hit = cache.get(cacheKey);
  if (!refresh && hit && Date.now() - hit.at < CACHE_MS) {
    return { ...hit.payload, cached: true, items: hit.payload.items.slice(0, limit) };
  }

  const items = [];
  const sources = [];
  const errors = [];
  for (const topic of selected) {
    for (const feed of NEWS_TOPICS[topic]) {
      try {
        const xml = await fetchText(feed.url);
        const parsed = parseNewsRss(xml, feed.source, topic);
        if (!parsed.length) throw new Error("empty feed");
        items.push(...parsed.slice(0, 12));
        sources.push({ topic, source: feed.source, url: feed.url, count: parsed.length, liveStatus: "live" });
      } catch (err) {
        errors.push(`${feed.source}: ${err.message}`);
        sources.push({ topic, source: feed.source, url: feed.url, count: 0, liveStatus: "unavailable" });
      }
    }
  }

  const seen = new Set();
  const unique = [];
  for (const item of items) {
    const key = item.url.replace(/\/$/, "").toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
  }
  unique.sort((a, b) => Date.parse(b.publishedAt || 0) - Date.parse(a.publishedAt || 0));

  const payload = {
    ok: unique.length > 0,
    topics: selected,
    fetchedAt: new Date().toISOString(),
    sources,
    errors,
    items: unique,
    note: unique.length
      ? "Live headlines from public RSS feeds. SHADOW never invents news items."
      : "Live news feeds were unavailable. No placeholder headlines are shown."
  };
  cache.set(cacheKey, { at: Date.now(), payload });
  return { ...payload, cached: false, items: unique.slice(0, Math.min(60, Math.max(1, Number(limit) || 24))) };
}

export function resetNewsCache() {
  cache.clear();
}
