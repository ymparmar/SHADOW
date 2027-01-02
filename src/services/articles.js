import { decodeXml, stripHtml } from "./aiFeed.js";
import { parseNewsDate } from "./newsDigest.js";
import { ARTICLE_CATALOG, ARTICLE_CATEGORIES, articleStats } from "../data/articlesCatalog.js";

const UA = "SHADOW-Learn/7.9 (personal reading app)";
const FETCH_MS = 10_000;
const CACHE_MS = 12 * 60_000;
let liveCache = { at: 0, payload: null };

export const ARTICLE_FEEDS = [
  { source: "arXiv AI", category: "ai", url: "https://export.arxiv.org/rss/cs.AI" },
  { source: "Quanta Magazine", category: "science", url: "https://www.quantamagazine.org/feed/" },
  { source: "Aeon", category: "philosophy", url: "https://aeon.co/feed.rss" },
  { source: "NASA", category: "science", url: "https://www.nasa.gov/rss/dyn/breaking_news.rss" },
  { source: "BBC Science", category: "science", url: "https://feeds.bbci.co.uk/news/science_and_environment/rss.xml" },
  { source: "Federal Reserve", category: "finance", url: "https://www.federalreserve.gov/feeds/press_all.xml" },
  { source: "The Marginalian", category: "psychology", url: "https://www.themarginalian.org/feed/" },
  { source: "Hacker News", category: "tech", url: "https://hnrss.org/frontpage" }
];

function inner(block, tag) {
  const match = String(block || "").match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i"));
  return match ? match[1] : "";
}

export function parseArticleRss(xml, source, category) {
  const items = [];
  const blocks = String(xml || "").match(/<item[\s\S]*?<\/item>/gi) || String(xml || "").match(/<entry[\s\S]*?<\/entry>/gi) || [];
  for (const block of blocks) {
    const title = stripHtml(inner(block, "title"));
    const link = decodeXml(inner(block, "link") || inner(block, "guid") || (block.match(/<link[^>]+href="([^"]+)"/i)?.[1] || "")).trim();
    if (!title || !/^https?:\/\//i.test(link)) continue;
    const publishedAt = parseNewsDate(
      inner(block, "pubDate") || inner(block, "published") || inner(block, "updated") || inner(block, "dc:date") || ""
    );
    const image = (block.match(/<media:thumbnail[^>]+url="([^"]+)"/i) || block.match(/<media:content[^>]+url="([^"]+)"/i) || block.match(/<enclosure[^>]+url="([^"]+)"[^>]+type="image\//i) || [])[1] || "";
    items.push({
      image: /^https:\/\//i.test(image) ? image : "",
      id: `live|${link}`,
      title,
      author: source,
      source,
      url: link,
      category,
      minutes: null,
      why: `Live headline from ${source}. Open the original page to read it. SHADOW does not copy the article text.`,
      access: "link",
      live: true,
      publishedAt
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

export async function getArticles({ refresh = false } = {}) {
  if (!refresh && liveCache.payload && Date.now() - liveCache.at < CACHE_MS) {
    return { ...liveCache.payload, cached: true };
  }
  const settled = await Promise.allSettled(ARTICLE_FEEDS.map(async (feed) => {
    const xml = await fetchText(feed.url);
    return parseArticleRss(xml, feed.source, feed.category).slice(0, 6);
  }));
  const parsed = settled.flatMap((row) => (row.status === "fulfilled" ? row.value : []));
  const split = splitLiveArticles(parsed);
  const payload = {
    ok: true,
    fetchedAt: new Date().toISOString(),
    categories: ARTICLE_CATEGORIES,
    curated: ARTICLE_CATALOG,
    live: split.live,
    archive: split.archive,
    stats: { ...articleStats(), live: split.live.length, archive: split.archive.length },
    note: split.live.length
      ? "Curated essays open on the original site. Live headlines come from public RSS feeds. SHADOW does not paste copyrighted article text."
      : "No fresh live articles right now. Curated original links are still listed. No placeholder articles are shown."
  };
  liveCache = { at: Date.now(), payload };
  return { ...payload, cached: false };
}

export const ARTICLE_FRESH_MS = 30 * 24 * 60 * 60 * 1000;

export function canonicalArticleUrl(url) {
  try {
    const parsed = new URL(String(url || ""));
    parsed.hash = "";
    for (const key of [...parsed.searchParams.keys()]) {
      if (/^(utm_|at_|fbclid|gclid|mc_)/i.test(key)) parsed.searchParams.delete(key);
    }
    parsed.hostname = parsed.hostname.replace(/^www\./, "").toLowerCase();
    return parsed.toString().replace(/\/$/, "");
  } catch {
    return String(url || "").trim();
  }
}

export function normalizeArticleTitle(title) {
  return String(title || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function dedupeArticles(items) {
  const seenUrl = new Set();
  const seenTitle = new Set();
  const out = [];
  for (const item of items || []) {
    const url = canonicalArticleUrl(item?.url);
    const title = normalizeArticleTitle(item?.title);
    if ((url && seenUrl.has(url)) || (title && seenTitle.has(title))) continue;
    if (url) seenUrl.add(url);
    if (title) seenTitle.add(title);
    out.push(item);
  }
  return out;
}

export function splitLiveArticles(items, now = Date.now()) {
  const live = [];
  const archive = [];
  for (const item of dedupeArticles(items)) {
    const published = Date.parse(item?.publishedAt || "");
    if (Number.isFinite(published) && now - published <= ARTICLE_FRESH_MS && published - now < 2 * 60 * 60 * 1000) live.push(item);
    else archive.push(item);
  }
  const byDate = (a, b) => Date.parse(b.publishedAt || 0) - Date.parse(a.publishedAt || 0);
  live.sort(byDate);
  archive.sort(byDate);
  const liveTitles = new Set(live.map((item) => normalizeArticleTitle(item.title)));
  const liveUrls = new Set(live.map((item) => canonicalArticleUrl(item.url)));
  return {
    live: dedupeArticles(live),
    archive: dedupeArticles(archive).filter((item) => !liveTitles.has(normalizeArticleTitle(item.title)) && !liveUrls.has(canonicalArticleUrl(item.url)))
  };
}

export function presentArticleCatalog(articles, now = Date.now()) {
  const split = splitLiveArticles([...(articles?.live || []), ...(articles?.archive || [])], now);
  return {
    ...(articles || {}),
    live: split.live,
    archive: split.archive,
    stats: { ...(articles?.stats || {}), live: split.live.length, archive: split.archive.length }
  };
}

export function resetArticleCache() {
  liveCache = { at: 0, payload: null };
}
