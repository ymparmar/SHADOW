import { VIDEO_CATALOG, VIDEO_CATEGORIES, videoStats } from "../data/videosCatalog.js";
import { decodeXml } from "./aiFeed.js";

function decodeEntities(value) {
  return decodeXml(String(value || "")).replace(/&nbsp;/gi, " ");
}

const UA = "SHADOW-Learn/7.9 (personal reading app)";
const CACHE_MS = 6 * 60 * 60_000;
let cache = { at: 0, payload: null };

export async function verifyYoutubeId(youtubeId) {
  const url = `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${youtubeId}`)}&format=json`;
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" } });
  if (!res.ok) return null;
  const data = await res.json();
  if (!data?.title) return null;
  return { title: data.title, author: data.author_name || "" };
}

export async function getVideos({ refresh = false, verify = true } = {}) {
  if (!refresh && cache.payload && Date.now() - cache.at < CACHE_MS) {
    return { ...cache.payload, cached: true };
  }
  const checked = [];
  const skipped = [];
  if (!verify) {
    checked.push(...VIDEO_CATALOG.map((row) => ({ ...row, title: decodeEntities(row.title) })));
  } else {
    const results = await Promise.all(VIDEO_CATALOG.map(async (row) => {
      try {
        const live = await verifyYoutubeId(row.youtubeId);
        return live ? { row, live } : { row, live: null };
      } catch {
        return { row, live: null };
      }
    }));
    for (const item of results) {
      if (!item.live) skipped.push(item.row.youtubeId);
      else checked.push({
        ...item.row,
        title: decodeEntities(item.row.title),
        liveTitle: decodeEntities(item.live.title),
        liveAuthor: decodeEntities(item.live.author)
      });
    }
  }
  const payload = {
    ok: checked.length > 0,
    fetchedAt: new Date().toISOString(),
    categories: VIDEO_CATEGORIES,
    videos: checked,
    skipped,
    stats: { ...videoStats(), live: checked.length, skipped: skipped.length },
    note: checked.length
      ? "Every listed video was checked with YouTube oEmbed. Dead IDs are skipped. Playback uses the official YouTube embed."
      : "YouTube oEmbed did not confirm any catalog videos. No placeholder videos are shown."
  };
  if (checked.length) cache = { at: Date.now(), payload };
  return { ...payload, cached: false };
}

export function resetVideoCache() {
  cache = { at: 0, payload: null };
}
