import fs from "node:fs/promises";
import path from "node:path";
import { ROOT_DIR } from "../config.js";
import { BOOK_CATALOG, BOOK_CATEGORIES } from "../data/bookCatalog.js";
import { ARTICLE_CATALOG, ARTICLE_CATEGORIES } from "../data/articlesCatalog.js";
import { VIDEO_CATALOG, VIDEO_CATEGORIES } from "../data/videosCatalog.js";
import { getBookCatalog, resetBookCache } from "./books.js";
import { ARTICLE_FEEDS, parseArticleRss } from "./articles.js";
import { verifyYoutubeId } from "./videos.js";

const UA = "SHADOW-Learn/7.9 (daily catalog refresh)";
const SNAPSHOT_FILE = path.join(ROOT_DIR, "data", "learn-snapshot.json");
const TMP_SNAPSHOT = path.join("/tmp", "shadow-learn-snapshot.json");
const STALE_MS = 36 * 60 * 60 * 1000;

export const VIDEO_CHANNEL_FEEDS = [
  { source: "TED", category: "growth", channelId: "UCAuUUnT6oDeKwE6v1NGQxug" },
  { source: "3Blue1Brown", category: "ai", channelId: "UCYO_jab_esuFRV4b17AJtAw" },
  { source: "CrashCourse", category: "science", channelId: "UCX6b17PVsYBQ0ip5gyeme-Q" },
  { source: "Kurzgesagt", category: "science", channelId: "UCsXVk37bltHxD1rDPwtNM8Q" },
  { source: "Lex Fridman", category: "ai", channelId: "UCSHZKyawb77ixDdsGog4iWA" },
  { source: "Stanford", category: "business", channelId: "UC-EnprmCZ3OXyAoG7vjVNCA" }
];

export const BOOK_SUBJECTS = {
  ai: "artificial_intelligence",
  finance: "finance",
  crypto: "bitcoin",
  business: "business",
  growth: "self-help",
  psychology: "psychology",
  productivity: "time_management",
  tech: "computer_programming",
  history: "history",
  science: "science",
  philosophy: "philosophy",
  biography: "biography",
  fiction: "fiction",
  health: "health",
  india: "india"
};

let memorySnapshot = null;

async function fetchText(url) {
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "*/*" } });
  const text = await res.text();
  return { ok: res.ok, status: res.status, text };
}

async function fetchJson(url) {
  const hit = await fetchText(url);
  if (!hit.ok) throw new Error(`HTTP ${hit.status}`);
  return JSON.parse(hit.text);
}

export function isSnapshotStale(generatedAt, now = Date.now()) {
  const ms = Date.parse(generatedAt || "");
  if (!Number.isFinite(ms)) return true;
  return now - ms >= STALE_MS;
}

async function readSnapshotFile(file) {
  try {
    const raw = await fs.readFile(file, "utf8");
    const json = JSON.parse(raw);
    return json?.generatedAt ? json : null;
  } catch {
    return null;
  }
}

export async function loadLearnSnapshot() {
  if (memorySnapshot?.generatedAt) return memorySnapshot;
  const disk = (await readSnapshotFile(TMP_SNAPSHOT))
    || (await readSnapshotFile(SNAPSHOT_FILE))
    || (await readSnapshotFile(path.join(ROOT_DIR, "public", "data", "learn-snapshot.json")));
  if (disk) memorySnapshot = disk;
  return disk;
}

async function saveLearnSnapshot(snapshot) {
  memorySnapshot = snapshot;
  const body = JSON.stringify(snapshot, null, 2);
  try {
    await fs.mkdir(path.dirname(SNAPSHOT_FILE), { recursive: true });
    await fs.writeFile(SNAPSHOT_FILE, body);
    await fs.mkdir(path.join(ROOT_DIR, "public", "data"), { recursive: true });
    await fs.writeFile(path.join(ROOT_DIR, "public", "data", "learn-snapshot.json"), body);
  } catch {
    // Serverless disks are often read-only; keep the in-memory and /tmp copies.
  }
  try {
    await fs.writeFile(TMP_SNAPSHOT, body);
  } catch {
    // Ignore tmp write failures.
  }
  return snapshot;
}

async function urlAlive(url) {
  try {
    const res = await fetch(url, { method: "GET", redirect: "follow", headers: { "User-Agent": UA } });
    return res.status < 400;
  } catch {
    return false;
  }
}

async function refreshBooks() {
  resetBookCache();
  const catalog = await getBookCatalog({ refresh: true });
  const known = new Set((catalog.books || []).map((book) => `${book.title}`.toLowerCase()));
  const discovered = [];
  for (const category of BOOK_CATEGORIES) {
    const subject = BOOK_SUBJECTS[category.id];
    if (!subject) continue;
    try {
      const data = await fetchJson(`https://openlibrary.org/subjects/${subject}.json?limit=6`);
      for (const work of data.works || []) {
        const title = String(work.title || "").trim();
        const author = work.authors?.[0]?.name || "";
        const coverId = work.cover_id;
        if (!title || !author || !coverId) continue;
        if (known.has(title.toLowerCase())) continue;
        known.add(title.toLowerCase());
        discovered.push({
          id: `ol-${work.key || title}`.replace(/[^a-z0-9-]+/gi, "-").slice(0, 48),
          category: category.id,
          title,
          author,
          year: work.first_publish_year || null,
          coverUrl: `https://covers.openlibrary.org/b/id/${coverId}-M.jpg`,
          openLibraryUrl: work.key ? `https://openlibrary.org${work.key}` : `https://openlibrary.org/search?q=${encodeURIComponent(title)}`,
          googleBooksUrl: `https://www.google.com/search?tbm=bks&q=${encodeURIComponent(`${title} ${author}`)}`,
          buyUrl: `https://www.google.com/search?tbm=shop&q=${encodeURIComponent(`${title} ${author} book`)}`,
          why: `Live Open Library listing in ${category.label}. SHADOW shows this as a preview title, not a free full-text book.`,
          ideas: ["Open the original catalog record before buying.", "New listings change daily, so check the live page."],
          access: "preview",
          accessLabel: "Preview / Borrow / Buy",
          license: "Copyrighted — no full text in SHADOW",
          sourceUrl: null,
          discovered: true
        });
      }
    } catch {
      // Keep the verified catalog if a subject feed is down.
    }
    try {
      const google = await fetchJson(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(`subject:${category.label}`)}&orderBy=newest&maxResults=3`);
      for (const item of google.items || []) {
        const info = item.volumeInfo || {};
        const title = String(info.title || "").trim();
        const author = (info.authors || [])[0] || "";
        const cover = info.imageLinks?.thumbnail?.replace("http://", "https://");
        if (!title || !author || !cover) continue;
        if (known.has(title.toLowerCase())) continue;
        known.add(title.toLowerCase());
        discovered.push({
          id: `gb-${item.id}`,
          category: category.id,
          title,
          author,
          year: Number(String(info.publishedDate || "").slice(0, 4)) || null,
          coverUrl: cover,
          openLibraryUrl: `https://openlibrary.org/search?q=${encodeURIComponent(`${title} ${author}`)}`,
          googleBooksUrl: info.infoLink || `https://books.google.com/books?id=${item.id}`,
          buyUrl: info.canonicalVolumeLink || info.infoLink || "",
          why: `Live Google Books new-release listing in ${category.label}.`,
          ideas: ["Confirm the edition on the publisher or store page.", "SHADOW does not paste copyrighted book text."],
          access: "preview",
          accessLabel: "Preview / Borrow / Buy",
          license: "Copyrighted — no full text in SHADOW",
          sourceUrl: info.infoLink || null,
          discovered: true
        });
      }
    } catch {
      // Google Books can rate-limit; Open Library remains the primary live source.
    }
  }
  return {
    ok: (catalog.books || []).length > 0,
    categories: BOOK_CATEGORIES,
    books: [...(catalog.books || []), ...discovered],
    stats: {
      ...(catalog.stats || {}),
      discovered: discovered.length,
      resolved: (catalog.books || []).length + discovered.length
    },
    note: catalog.note
  };
}

async function refreshArticles() {
  const curated = [];
  const dropped = [];
  for (const item of ARTICLE_CATALOG) {
    if (await urlAlive(item.url)) curated.push(item);
    else dropped.push(item.id);
  }
  const live = [];
  for (const feed of ARTICLE_FEEDS) {
    try {
      const hit = await fetchText(feed.url);
      if (!hit.ok) continue;
      live.push(...parseArticleRss(hit.text, feed.source, feed.category).slice(0, 8));
    } catch {
      // Skip a dead feed; do not invent headlines.
    }
  }
  return {
    ok: curated.length > 0 || live.length > 0,
    categories: ARTICLE_CATEGORIES,
    curated,
    live,
    dropped,
    stats: { curated: curated.length, live: live.length, dropped: dropped.length },
    note: "Daily refresh drops dead article URLs and pulls new live RSS headlines. SHADOW does not paste copyrighted article text."
  };
}

function parseYoutubeFeed(xml, source, category) {
  const items = [];
  const blocks = String(xml || "").match(/<entry[\s\S]*?<\/entry>/gi) || [];
  for (const block of blocks) {
    const id = block.match(/<yt:videoId>([^<]+)<\/yt:videoId>/i)?.[1];
    const title = block.match(/<title>([^<]+)<\/title>/i)?.[1];
    if (!id || !title) continue;
    items.push({
      id: `yt-${id}`,
      category,
      youtubeId: id,
      title,
      speaker: source,
      why: `New upload from the official ${source} channel. SHADOW verified the video with YouTube oEmbed.`,
      watchUrl: `https://www.youtube.com/watch?v=${id}`,
      embedUrl: `https://www.youtube-nocookie.com/embed/${id}`,
      thumbUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      discovered: true
    });
  }
  return items;
}

async function refreshVideos() {
  const videos = [];
  const skipped = [];
  for (const row of VIDEO_CATALOG) {
    const live = await verifyYoutubeId(row.youtubeId);
    if (!live) skipped.push(row.youtubeId);
    else videos.push({ ...row, liveTitle: live.title, liveAuthor: live.author });
  }
  const known = new Set(videos.map((row) => row.youtubeId));
  for (const feed of VIDEO_CHANNEL_FEEDS) {
    try {
      const hit = await fetchText(`https://www.youtube.com/feeds/videos.xml?channel_id=${feed.channelId}`);
      if (!hit.ok) continue;
      for (const item of parseYoutubeFeed(hit.text, feed.source, feed.category).slice(0, 3)) {
        if (known.has(item.youtubeId)) continue;
        const live = await verifyYoutubeId(item.youtubeId);
        if (!live) {
          skipped.push(item.youtubeId);
          continue;
        }
        known.add(item.youtubeId);
        videos.push({ ...item, liveTitle: live.title, liveAuthor: live.author });
      }
    } catch {
      // Skip a dead channel feed.
    }
  }
  return {
    ok: videos.length > 0,
    categories: VIDEO_CATEGORIES,
    videos,
    skipped,
    stats: { live: videos.length, skipped: skipped.length },
    note: "Daily refresh re-checks every video with YouTube oEmbed and adds new official-channel uploads that are still public."
  };
}

export async function refreshLearnSnapshot() {
  const generatedAt = new Date().toISOString();
  const [books, articles, videos] = await Promise.all([
    refreshBooks(),
    refreshArticles(),
    refreshVideos()
  ]);
  const snapshot = {
    ok: Boolean(books.ok || articles.ok || videos.ok),
    generatedAt,
    fetchedAt: generatedAt,
    books: { ...books, generatedAt, fetchedAt: generatedAt },
    articles: { ...articles, generatedAt, fetchedAt: generatedAt },
    videos: { ...videos, generatedAt, fetchedAt: generatedAt },
    staleAfterHours: 36
  };
  return saveLearnSnapshot(snapshot);
}

export async function getLearnSnapshot({ refresh = false } = {}) {
  const current = await loadLearnSnapshot();
  if (!refresh && current && !isSnapshotStale(current.generatedAt)) {
    return { ...current, cached: true, stale: false };
  }
  if (!refresh && current) {
    return { ...current, cached: true, stale: isSnapshotStale(current.generatedAt) };
  }
  if (!refresh) return null;
  const fresh = await refreshLearnSnapshot();
  return { ...fresh, cached: false, stale: false };
}

export function snapshotAgeHours(generatedAt, now = Date.now()) {
  const ms = Date.parse(generatedAt || "");
  if (!Number.isFinite(ms)) return null;
  return (now - ms) / 36e5;
}

export { SNAPSHOT_FILE, STALE_MS, BOOK_CATALOG };
