import { BOOK_CATALOG } from "../data/bookCatalog.js";

const UA = "SHADOW-Learn/7.9 (personal reading app)";
const CACHE_MS = 24 * 60 * 60_000;
const cache = new Map();

export const LIBRIVOX_MATCHES = {
  pride: { title: "Pride and Prejudice", author: "Austen" },
  wealth: { title: "Wealth of Nations", author: "Smith" },
  meditations: { title: "Meditations", author: "Aurelius" },
  "sci-origin": { title: "Origin of Species", author: "Darwin" },
  prince: { title: "Prince", author: "Machiavelli" },
  "phil-beyond": { title: "Beyond Good and Evil", author: "Nietzsche" },
  franklin: { title: "Autobiography of Benjamin Franklin", author: "Franklin" },
  "fic-gatsby": { title: "Great Gatsby", author: "Fitzgerald" },
  "fic-franken": { title: "Frankenstein", author: "Shelley" },
  gitanjali: { title: "Gitanjali", author: "Tagore" }
};

async function fetchJson(url) {
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

function pickBook(books, match) {
  const rows = Array.isArray(books) ? books : [];
  return rows.find((row) => {
    const title = String(row.title || "").toLowerCase();
    const authors = JSON.stringify(row.authors || []).toLowerCase();
    return title.includes(match.title.toLowerCase().split(" ").slice(-2).join(" ")) || authors.includes(match.author.toLowerCase());
  }) || rows[0] || null;
}

export async function getLibriVoxAudio(bookId) {
  const entry = BOOK_CATALOG.find((book) => book.id === bookId);
  const match = LIBRIVOX_MATCHES[bookId];
  if (!entry?.free || !match) {
    const err = new Error("No public-domain LibriVox match is listed for this book.");
    err.status = 404;
    throw err;
  }
  if (cache.has(bookId) && Date.now() - cache.get(bookId).at < CACHE_MS) {
    return cache.get(bookId).payload;
  }
  const search = await fetchJson(`https://librivox.org/api/feed/audiobooks/?title=${encodeURIComponent(match.title)}&format=json&limit=8`);
  const found = pickBook(search.books, match);
  if (!found?.id) {
    const err = new Error("LibriVox did not return a live recording for this title.");
    err.status = 404;
    throw err;
  }
  const tracksPayload = await fetchJson(`https://librivox.org/api/feed/audiotracks/?project_id=${encodeURIComponent(found.id)}&format=json`);
  const tracks = (tracksPayload.sections || [])
    .map((section) => ({
      id: String(section.id),
      title: section.title || `Section ${section.section_number}`,
      url: section.listen_url,
      seconds: Number(section.playtime || 0)
    }))
    .filter((track) => /^https:\/\//i.test(track.url || ""));
  if (!tracks.length) {
    const err = new Error("LibriVox returned the book but no playable tracks.");
    err.status = 502;
    throw err;
  }
  const payload = {
    ok: true,
    bookId,
    librivoxId: String(found.id),
    title: found.title,
    url: found.url_librivox,
    language: found.language || "English",
    tracks,
    fetchedAt: new Date().toISOString(),
    license: "LibriVox public-domain recording"
  };
  cache.set(bookId, { at: Date.now(), payload });
  return payload;
}

export function resetLibriVoxCache() {
  cache.clear();
}
