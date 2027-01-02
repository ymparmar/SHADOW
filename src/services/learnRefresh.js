import fs from "node:fs/promises";
import path from "node:path";
import { ROOT_DIR } from "../config.js";
import { BOOK_CATALOG, BOOK_CATEGORIES } from "../data/bookCatalog.js";
import { ARTICLE_CATALOG, ARTICLE_CATEGORIES } from "../data/articlesCatalog.js";
import { VIDEO_CATALOG, VIDEO_CATEGORIES } from "../data/videosCatalog.js";
import { getBookCatalog, resetBookCache } from "./books.js";
import { ARTICLE_FEEDS, parseArticleRss, presentArticleCatalog } from "./articles.js";

const UA = "SHADOW-Learn/8.1 (daily catalog refresh)";
const SNAPSHOT_FILE = path.join(ROOT_DIR, "data", "learn-snapshot.json");
const PUBLIC_SNAPSHOT = path.join(ROOT_DIR, "public", "data", "learn-snapshot.json");
const TMP_SNAPSHOT = path.join("/tmp", "shadow-learn-snapshot.json");
const STALE_MS = 36 * 60 * 60 * 1000;
const REMOTE_SNAPSHOTS = [
  "https://ymparmar.github.io/SHADOW/data/learn-snapshot.json",
  "https://raw.githubusercontent.com/ymparmar/SHADOW/main/data/learn-snapshot.json"
];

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
let remoteCache = { at: 0, snapshot: null };
let refreshInFlight = null;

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

export function lastDailyRefreshUtc(now = Date.now()) {
  const date = new Date(now);
  const today = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 2, 0, 0);
  return now >= today ? today : today - 24 * 60 * 60 * 1000;
}

export function dailyRefreshDue(generatedAt, now = Date.now()) {
  const generated = Date.parse(generatedAt || "");
  if (!Number.isFinite(generated)) return true;
  const boundary = lastDailyRefreshUtc(now);
  const catchUpAt = boundary + 75 * 60 * 1000;
  if (now < catchUpAt) return generated < boundary - 24 * 60 * 60 * 1000;
  return generated < boundary;
}

export function classifySourceStatus(status) {
  if (status >= 200 && status < 400) return "live";
  if (status === 404 || status === 410) return "gone";
  return "unknown";
}

export function pickNewestSnapshot(candidates) {
  let best = null;
  for (const candidate of candidates) {
    if (!candidate?.generatedAt) continue;
    if (!best || Date.parse(candidate.generatedAt) > Date.parse(best.generatedAt)) best = candidate;
  }
  return best;
}

export function snapshotCounts(snapshot) {
  return {
    books: snapshot?.books?.books?.length || 0,
    articles: (snapshot?.articles?.curated?.length || 0) + (snapshot?.articles?.live?.length || 0),
    videos: snapshot?.videos?.videos?.length || 0
  };
}

export function retainPreviousCatalog(fresh, previous) {
  if (!previous) return fresh;
  const books = mergePreviousBooks(fresh?.books?.books || [], previous?.books?.books || []);
  const dropped = new Set(fresh?.articles?.dropped || []);
  const curated = [...(fresh?.articles?.curated || [])];
  const live = [...(fresh?.articles?.live || [])];
  const curatedIds = new Set(curated.map((item) => item.id));
  const liveUrls = new Set(live.map((item) => item.url));
  for (const item of previous?.articles?.curated || []) {
    if (!item?.id || curatedIds.has(item.id) || dropped.has(item.id)) continue;
    curated.push(item);
    curatedIds.add(item.id);
  }
  for (const item of [...(previous?.articles?.live || []), ...(previous?.articles?.archive || [])]) {
    if (!item?.url || liveUrls.has(item.url)) continue;
    live.push(item);
    liveUrls.add(item.url);
  }
  const skipped = new Set(fresh?.videos?.skipped || []);
  const videos = [...(fresh?.videos?.videos || [])];
  const videoIds = new Set(videos.map((video) => video.youtubeId));
  for (const video of previous?.videos?.videos || []) {
    if (!video?.youtubeId || videoIds.has(video.youtubeId) || skipped.has(video.youtubeId)) continue;
    videoIds.add(video.youtubeId);
    videos.push(video);
  }
  return {
    ...fresh,
    books: { ...(fresh?.books || {}), books, stats: { ...(fresh?.books?.stats || {}), resolved: books.length } },
    articles: (() => {
      const presented = presentArticleCatalog({
        ...(fresh?.articles || {}),
        curated,
        live: [...live, ...(fresh?.articles?.archive || [])]
      });
      return {
        ...presented,
        curated,
        stats: {
          ...(fresh?.articles?.stats || {}),
          curated: curated.length,
          live: presented.live.length,
          archive: presented.archive.length
        }
      };
    })(),
    videos: { ...(fresh?.videos || {}), videos, stats: { ...(fresh?.videos?.stats || {}), live: videos.length } }
  };
}

export function pickFullerSnapshot(candidates) {
  const newest = pickNewestSnapshot(candidates);
  if (!newest) return null;
  let merged = newest;
  for (const candidate of candidates) {
    if (!candidate || candidate === newest) continue;
    const current = snapshotCounts(merged);
    const other = snapshotCounts(candidate);
    if (other.books > current.books || other.articles > current.articles || other.videos > current.videos) {
      merged = retainPreviousCatalog(merged, candidate);
    }
  }
  return merged;
}

export function mergePreviousBooks(freshBooks, previousBooks) {
  const books = [...(freshBooks || [])];
  const known = new Set(books.map((book) => `${book.title || ""}`.toLowerCase()).filter(Boolean));
  for (const book of previousBooks || []) {
    const title = `${book?.title || ""}`.toLowerCase();
    if (!title || !book.author || !book.coverUrl || known.has(title)) continue;
    known.add(title);
    books.push(book);
  }
  return books;
}

export function mergePreviousArticles(fresh, previous) {
  const curated = [...(fresh?.curated || [])];
  const live = [...(fresh?.live || [])];
  const curatedIds = new Set(curated.map((item) => item.id));
  const liveUrls = new Set(live.map((item) => item.url));
  const unknown = new Set(fresh?.unknownIds || []);
  for (const item of previous?.curated || []) {
    if (!item?.id || curatedIds.has(item.id) || !unknown.has(item.id)) continue;
    curated.push(item);
    curatedIds.add(item.id);
  }
  const failedSources = new Set(fresh?.failedSources || []);
  for (const item of previous?.live || []) {
    if (!item?.url || liveUrls.has(item.url) || !failedSources.has(item.source)) continue;
    live.push(item);
    liveUrls.add(item.url);
  }
  const presented = presentArticleCatalog({ live });
  return { curated, live: presented.live, archive: presented.archive };
}

export function mergePreviousVideos(freshVideos, previousVideos, keptIds) {
  const videos = [...(freshVideos || [])];
  const known = new Set(videos.map((video) => video.youtubeId));
  const keep = new Set(keptIds || []);
  for (const video of previousVideos || []) {
    if (!video?.youtubeId || known.has(video.youtubeId) || !keep.has(video.youtubeId)) continue;
    known.add(video.youtubeId);
    videos.push(video);
  }
  return videos;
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

async function readRemoteSnapshot() {
  if (process.env.NODE_TEST_CONTEXT || process.env.SHADOW_SKIP_REMOTE_SNAPSHOT === "1") return null;
  if (remoteCache.snapshot && Date.now() - remoteCache.at < 10 * 60 * 1000) return remoteCache.snapshot;
  const hits = [];
  for (const url of REMOTE_SNAPSHOTS) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" } });
      if (!res.ok) continue;
      const json = await res.json();
      if (json?.generatedAt) hits.push(json);
    } catch {
      // A published snapshot is optional; the bundled file remains the fallback.
    }
  }
  const newest = pickNewestSnapshot(hits);
  if (newest) remoteCache = { at: Date.now(), snapshot: newest };
  return newest;
}

export async function loadLearnSnapshot() {
  const local = pickFullerSnapshot([
    memorySnapshot,
    await readSnapshotFile(TMP_SNAPSHOT),
    await readSnapshotFile(SNAPSHOT_FILE),
    await readSnapshotFile(PUBLIC_SNAPSHOT)
  ]);
  const remote = await readRemoteSnapshot();
  const newest = pickFullerSnapshot([local, remote]);
  if (newest) memorySnapshot = cleanLearnSnapshot(newest);
  return memorySnapshot;
}

function decodeSnapshotText(value) {
  return String(value || "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ");
}

export function cleanLearnSnapshot(snapshot) {
  if (!snapshot?.articles && !snapshot?.videos) return snapshot;
  if (snapshot?.videos?.videos) {
    snapshot = {
      ...snapshot,
      videos: {
        ...snapshot.videos,
        videos: snapshot.videos.videos.map((video) => ({
          ...video,
          title: decodeSnapshotText(video.title),
          liveTitle: video.liveTitle ? decodeSnapshotText(video.liveTitle) : video.liveTitle
        }))
      }
    };
  }
  if (!snapshot?.articles) return snapshot;
  const articles = presentArticleCatalog(snapshot.articles);
  return {
    ...snapshot,
    articles: {
      ...articles,
      stats: {
        ...(articles.stats || {}),
        curated: (articles.curated || []).length,
        live: (articles.live || []).length,
        archive: (articles.archive || []).length
      }
    }
  };
}

async function saveLearnSnapshot(snapshot) {
  snapshot = cleanLearnSnapshot(snapshot);
  memorySnapshot = snapshot;
  const body = JSON.stringify(snapshot, null, 2);
  try {
    await fs.mkdir(path.dirname(SNAPSHOT_FILE), { recursive: true });
    await fs.writeFile(SNAPSHOT_FILE, body);
    await fs.mkdir(path.dirname(PUBLIC_SNAPSHOT), { recursive: true });
    await fs.writeFile(PUBLIC_SNAPSHOT, body);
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

async function probeUrl(url) {
  try {
    const res = await fetch(url, { method: "GET", redirect: "follow", headers: { "User-Agent": UA } });
    return classifySourceStatus(res.status);
  } catch {
    return "unknown";
  }
}

async function probeYoutube(youtubeId) {
  const url = `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${youtubeId}`)}&format=json`;
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" } });
    if (res.ok) {
      const data = await res.json();
      if (data?.title) return { state: "live", title: data.title, author: data.author_name || "" };
      return { state: "unknown" };
    }
    if (res.status === 404 || res.status === 410 || res.status === 401) return { state: "gone" };
    return { state: "unknown" };
  } catch {
    return { state: "unknown" };
  }
}

async function refreshBooks(previous) {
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
  const books = mergePreviousBooks([...(catalog.books || []), ...discovered], previous?.books);
  return {
    ok: books.length > 0,
    categories: BOOK_CATEGORIES,
    books,
    stats: {
      ...(catalog.stats || {}),
      discovered: books.filter((book) => book.discovered).length,
      resolved: books.length
    },
    note: catalog.note
  };
}

async function refreshArticles(previous) {
  const curated = [];
  const dropped = [];
  const unknownIds = [];
  for (const item of ARTICLE_CATALOG) {
    const state = await probeUrl(item.url);
    if (state === "live") curated.push(item);
    else if (state === "gone") dropped.push(item.id);
    else unknownIds.push(item.id);
  }
  const live = [];
  const failedSources = [];
  for (const feed of ARTICLE_FEEDS) {
    try {
      const hit = await fetchText(feed.url);
      if (!hit.ok) {
        failedSources.push(feed.source);
        continue;
      }
      live.push(...parseArticleRss(hit.text, feed.source, feed.category));
    } catch {
      failedSources.push(feed.source);
    }
  }
  const merged = mergePreviousArticles(
    { curated, live, unknownIds, failedSources },
    previous
  );
  return {
    ok: merged.curated.length > 0 || merged.live.length > 0,
    categories: ARTICLE_CATEGORIES,
    curated: merged.curated,
    live: merged.live,
    archive: merged.archive || [],
    dropped,
    stats: { curated: merged.curated.length, live: merged.live.length, dropped: dropped.length },
    note: "Daily refresh drops confirmed-dead article URLs and pulls new live RSS headlines. A temporary source failure keeps the previous still-valid items."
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

async function refreshVideos(previous) {
  const videos = [];
  const skipped = [];
  const keptIds = [];
  for (const row of VIDEO_CATALOG) {
    const live = await probeYoutube(row.youtubeId);
    if (live.state === "live") videos.push({ ...row, title: decodeSnapshotText(row.title), liveTitle: decodeSnapshotText(live.title), liveAuthor: decodeSnapshotText(live.author) });
    else if (live.state === "gone") skipped.push(row.youtubeId);
    else {
      keptIds.push(row.youtubeId);
      const prior = (previous?.videos || []).find((video) => video.youtubeId === row.youtubeId);
      videos.push(prior || row);
    }
  }
  const known = new Set(videos.map((row) => row.youtubeId));
  for (const feed of VIDEO_CHANNEL_FEEDS) {
    try {
      const hit = await fetchText(`https://www.youtube.com/feeds/videos.xml?channel_id=${feed.channelId}`);
      if (!hit.ok) continue;
      for (const item of parseYoutubeFeed(hit.text, feed.source, feed.category).slice(0, 3)) {
        if (known.has(item.youtubeId)) continue;
        const live = await probeYoutube(item.youtubeId);
        if (live.state === "gone") {
          skipped.push(item.youtubeId);
          continue;
        }
        if (live.state !== "live") continue;
        known.add(item.youtubeId);
        videos.push({ ...item, liveTitle: live.title, liveAuthor: live.author });
      }
    } catch {
      // A 503 on one channel must not drop videos discovered on earlier days.
    }
  }
  for (const prior of previous?.videos || []) {
    if (!prior?.youtubeId || known.has(prior.youtubeId)) continue;
    const live = await probeYoutube(prior.youtubeId);
    if (live.state === "gone") {
      skipped.push(prior.youtubeId);
      continue;
    }
    keptIds.push(prior.youtubeId);
    known.add(prior.youtubeId);
    videos.push(live.state === "live" ? { ...prior, liveTitle: live.title, liveAuthor: live.author } : prior);
  }
  return {
    ok: videos.length > 0,
    categories: VIDEO_CATEGORIES,
    videos,
    skipped,
    stats: { live: videos.length, skipped: skipped.length },
    note: "Daily refresh re-checks videos with YouTube oEmbed. A temporary 503 keeps previously verified videos that are not confirmed gone."
  };
}

export async function refreshLearnSnapshot() {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    const previous = await loadLearnSnapshot();
    const generatedAt = new Date().toISOString();
    const [books, articles, videos] = await Promise.all([
      refreshBooks(previous?.books),
      refreshArticles(previous?.articles),
      refreshVideos(previous?.videos)
    ]);
    const snapshot = retainPreviousCatalog({
      ok: Boolean(books.ok || articles.ok || videos.ok),
      generatedAt,
      fetchedAt: generatedAt,
      books: { ...books, generatedAt, fetchedAt: generatedAt },
      articles: { ...articles, generatedAt, fetchedAt: generatedAt },
      videos: { ...videos, generatedAt, fetchedAt: generatedAt },
      staleAfterHours: 36
    }, previous);
    return saveLearnSnapshot(snapshot);
  })();
  try {
    return await refreshInFlight;
  } finally {
    refreshInFlight = null;
  }
}

function shouldCatchUpRefresh() {
  return Boolean(process.env.VERCEL) && !process.env.NODE_TEST_CONTEXT;
}

export async function getLearnSnapshot({ refresh = false } = {}) {
  const current = await loadLearnSnapshot();
  const due = dailyRefreshDue(current?.generatedAt);
  if (!refresh && current && !due && !isSnapshotStale(current.generatedAt)) {
    return { ...current, cached: true, stale: false };
  }
  if (!refresh && current && !due) {
    return { ...current, cached: true, stale: isSnapshotStale(current.generatedAt) };
  }
  if (!refresh && current && due && !shouldCatchUpRefresh()) {
    return { ...current, cached: true, stale: isSnapshotStale(current.generatedAt), refreshDue: true };
  }
  if (!refresh && !current) return null;
  const fresh = await refreshLearnSnapshot();
  return { ...fresh, cached: false, stale: false, refreshDue: false };
}

export function snapshotAgeHours(generatedAt, now = Date.now()) {
  const ms = Date.parse(generatedAt || "");
  if (!Number.isFinite(ms)) return null;
  return (now - ms) / 36e5;
}

export { SNAPSHOT_FILE, STALE_MS, BOOK_CATALOG };
