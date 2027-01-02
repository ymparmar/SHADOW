import { decodeXml, stripHtml } from "./aiFeed.js";

const UA =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 SHADOW-News/8.6";
const FETCH_MS = 10_000;
const CACHE_MS = 10 * 60_000;
const DEFAULT_FRESH_HOURS = 48;

export const NEWS_FRESHNESS_HOURS = {
  india: 48,
  tech: 48,
  business: 48,
  sports: 48,
  cricket: 48,
  science: 48,
  health: 48,
  entertainment: 48
};

export const NEWS_TOPICS = {
  india: [
    { source: "Google News India", url: "https://news.google.com/rss?hl=en-IN&gl=IN&ceid=IN:en" },
    { source: "The Hindu", url: "https://www.thehindu.com/news/national/feeder/default.rss" },
    { source: "BBC India", url: "https://feeds.bbci.co.uk/news/world/asia/india/rss.xml" },
    { source: "Indian Express", url: "https://indianexpress.com/section/india/feed/" },
    { source: "NDTV India", url: "https://feeds.feedburner.com/ndtvnews-india-news" }
  ],
  tech: [
    { source: "Google News Tech", url: "https://news.google.com/rss/headlines/section/topic/TECHNOLOGY?hl=en-IN&gl=IN&ceid=IN:en" },
    { source: "The Hindu Sci-Tech", url: "https://www.thehindu.com/sci-tech/feeder/default.rss" }
  ],
  business: [
    { source: "Google News Business", url: "https://news.google.com/rss/headlines/section/topic/BUSINESS?hl=en-IN&gl=IN&ceid=IN:en" },
    { source: "Livemint", url: "https://www.livemint.com/rss/news" },
    { source: "The Hindu Business", url: "https://www.thehindu.com/business/feeder/default.rss" }
  ],
  sports: [
    { source: "Google News Sports", url: "https://news.google.com/rss/headlines/section/topic/SPORTS?hl=en-IN&gl=IN&ceid=IN:en" },
    { source: "BBC Sport", url: "https://feeds.bbci.co.uk/sport/rss.xml" },
    { source: "The Hindu Sport", url: "https://www.thehindu.com/sport/feeder/default.rss" }
  ],
  cricket: [
    { source: "ESPNcricinfo", url: "https://www.espncricinfo.com/rss/content/story/feeds/0.xml" },
    { source: "The Hindu Cricket", url: "https://www.thehindu.com/sport/cricket/feeder/default.rss" }
  ],
  science: [
    { source: "Google News Science", url: "https://news.google.com/rss/headlines/section/topic/SCIENCE?hl=en-IN&gl=IN&ceid=IN:en" },
    { source: "BBC Science", url: "https://feeds.bbci.co.uk/news/science_and_environment/rss.xml" },
    { source: "The Hindu Sci-Tech", url: "https://www.thehindu.com/sci-tech/feeder/default.rss" }
  ],
  health: [
    { source: "Google News Health", url: "https://news.google.com/rss/headlines/section/topic/HEALTH?hl=en-IN&gl=IN&ceid=IN:en" },
    { source: "BBC Health", url: "https://feeds.bbci.co.uk/news/health/rss.xml" }
  ],
  entertainment: [
    { source: "Google News Entertainment", url: "https://news.google.com/rss/headlines/section/topic/ENTERTAINMENT?hl=en-IN&gl=IN&ceid=IN:en" },
    { source: "BBC Entertainment", url: "https://feeds.bbci.co.uk/news/entertainment_and_arts/rss.xml" },
    { source: "The Hindu Entertainment", url: "https://www.thehindu.com/entertainment/feeder/default.rss" }
  ]
};

const cache = new Map();

function inner(block, tag) {
  const match = String(block || "").match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i"));
  return match ? match[1] : "";
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function parseNewsDate(value) {
  let raw = decodeXml(String(value || "")).trim();
  if (!raw) return null;
  raw = raw.replace(/^<!\[CDATA\[/i, "").replace(/\]\]>$/i, "").trim();
  if (!raw) return null;
  let ms = Date.parse(raw);
  if (!Number.isFinite(ms)) {
    const rfc = raw.match(
      /^(?:[A-Za-z]{3},\s*)?(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(GMT|UT|UTC|[+-]\d{2}:?\d{2}|[A-Z]{2,4})?$/i
    );
    if (rfc) {
      const zone = rfc[7] || "GMT";
      const normalizedZone = /^[+-]\d{4}$/.test(zone) ? `${zone.slice(0, 3)}:${zone.slice(3)}` : zone;
      ms = Date.parse(`${rfc[2]} ${rfc[1]}, ${rfc[3]} ${rfc[4]}:${rfc[5]}:${rfc[6] || "00"} ${normalizedZone}`);
    }
  }
  if (!Number.isFinite(ms) && /^\d{10,13}$/.test(raw)) {
    const numeric = Number(raw);
    ms = raw.length === 13 ? numeric : numeric * 1000;
  }
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

export function freshnessHoursFor(topic, overrideHours) {
  const custom = Number(overrideHours);
  if (Number.isFinite(custom) && custom > 0) return custom;
  return NEWS_FRESHNESS_HOURS[topic] || DEFAULT_FRESH_HOURS;
}

export function isFreshNewsItem(item, { now = Date.now(), maxAgeHours } = {}) {
  const published = Date.parse(item?.publishedAt || "");
  if (!Number.isFinite(published)) return false;
  if (published - now > 2 * 60 * 60_000) return false;
  const hours = freshnessHoursFor(item?.topic, maxAgeHours);
  return now - published <= hours * 60 * 60_000;
}

export function dedupeNewsItems(items) {
  const seenUrl = new Set();
  const seenTitle = new Set();
  const unique = [];
  for (const item of items) {
    const urlKey = String(item.url || "")
      .replace(/[?#].*$/, "")
      .replace(/\/$/, "")
      .toLowerCase();
    const titleKey = String(item.title || "")
      .toLowerCase()
      .replace(/\s+[-|]\s+[^-|]{2,40}$/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
    if (!urlKey || seenUrl.has(urlKey)) continue;
    if (titleKey && seenTitle.has(titleKey)) continue;
    seenUrl.add(urlKey);
    if (titleKey) seenTitle.add(titleKey);
    unique.push(item);
  }
  return unique;
}

export function sortNewsNewestFirst(items) {
  return [...items].sort((a, b) => Date.parse(b.publishedAt || 0) - Date.parse(a.publishedAt || 0));
}

export function parseNewsRss(xml, source, topic) {
  const items = [];
  const blocks = String(xml || "").match(/<item[\s\S]*?<\/item>/gi) || [];
  for (const block of blocks) {
    const title = stripHtml(inner(block, "title"));
    const link = decodeXml(inner(block, "link") || inner(block, "guid")).trim();
    if (!title || !/^https?:\/\//i.test(link)) continue;
    const publishedAt = parseNewsDate(
      inner(block, "pubDate") ||
        inner(block, "published") ||
        inner(block, "updated") ||
        inner(block, "dc:date") ||
        inner(block, "date")
    );
    items.push({
      id: `${topic}|${link}`,
      title,
      url: link,
      source,
      topic,
      summary: stripHtml(inner(block, "description")).slice(0, 220),
      publishedAt
    });
  }
  return items;
}

export async function fetchNewsText(url, { fetchImpl = fetch, retries = 2, wait = sleep } = {}) {
  let lastError = null;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_MS);
    try {
      const res = await fetchImpl(url, {
        headers: { "User-Agent": UA, Accept: "application/rss+xml, application/xml, text/xml, */*" },
        signal: controller.signal
      });
      const text = await res.text();
      if (res.status === 429) {
        const retryAfter = Number(res.headers?.get?.("retry-after"));
        const delay = Number.isFinite(retryAfter) && retryAfter > 0
          ? Math.min(4000, retryAfter * 1000)
          : Math.min(4000, 350 * 2 ** attempt);
        lastError = new Error("HTTP 429");
        if (attempt < retries) {
          await wait(delay);
          continue;
        }
        throw lastError;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return text;
    } catch (err) {
      lastError = err;
      if (attempt < retries && /429/.test(String(err?.message || err))) {
        await wait(Math.min(4000, 350 * 2 ** attempt));
        continue;
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError || new Error("news fetch failed");
}

export function normalizeTopics(raw) {
  const wanted = String(raw || "india")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter((item) => NEWS_TOPICS[item]);
  return wanted.length ? [...new Set(wanted)] : ["india"];
}

export async function getNewsDigest({
  topics = "india",
  limit = 24,
  refresh = false,
  maxAgeHours,
  fetchImpl = fetch,
  now = Date.now(),
  wait
} = {}) {
  const selected = normalizeTopics(topics);
  const cacheKey = `${selected.join(",")}|${maxAgeHours || ""}`;
  const hit = cache.get(cacheKey);
  if (!refresh && hit && Date.now() - hit.at < CACHE_MS) {
    const freshCached = hit.payload.items.filter((item) => isFreshNewsItem(item, { now, maxAgeHours }));
    return {
      ...hit.payload,
      cached: true,
      items: freshCached.slice(0, limit),
      ok: freshCached.length > 0,
      note: freshCached.length
        ? hit.payload.note
        : "No fresh headlines right now."
    };
  }

  const items = [];
  const sources = [];
  const errors = [];
  const jobs = [];
  for (const topic of selected) {
    for (const feed of NEWS_TOPICS[topic]) {
      jobs.push(
        (async () => {
          try {
            const xml = await fetchNewsText(feed.url, { fetchImpl, wait });
            const parsed = parseNewsRss(xml, feed.source, topic);
            if (!parsed.length) throw new Error("empty feed");
            return { topic, feed, parsed, error: null };
          } catch (err) {
            return { topic, feed, parsed: [], error: err };
          }
        })()
      );
    }
  }

  const results = await Promise.all(jobs);
  for (const row of results) {
    if (row.error) {
      errors.push(`${row.feed.source}: ${row.error.message}`);
      sources.push({ topic: row.topic, source: row.feed.source, url: row.feed.url, count: 0, liveStatus: "unavailable" });
      continue;
    }
    items.push(...row.parsed);
    sources.push({
      topic: row.topic,
      source: row.feed.source,
      url: row.feed.url,
      count: row.parsed.length,
      liveStatus: "live"
    });
  }

  const fresh = sortNewsNewestFirst(
    dedupeNewsItems(items.filter((item) => isFreshNewsItem(item, { now, maxAgeHours })))
  );

  const payload = {
    ok: fresh.length > 0,
    topics: selected,
    fetchedAt: new Date(now).toISOString(),
    freshnessHours: Object.fromEntries(selected.map((topic) => [topic, freshnessHoursFor(topic, maxAgeHours)])),
    sources,
    errors,
    items: fresh,
    note: fresh.length
      ? "Live headlines from public RSS feeds. SHADOW never invents news items."
      : "No fresh headlines right now."
  };
  cache.set(cacheKey, { at: Date.now(), payload });
  return { ...payload, cached: false, items: fresh.slice(0, Math.min(60, Math.max(1, Number(limit) || 24))) };
}

export function resetNewsCache() {
  cache.clear();
}
