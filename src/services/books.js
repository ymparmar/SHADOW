import { BOOK_CATALOG, BOOK_CATEGORIES, catalogStats } from "../data/bookCatalog.js";
import { pickOpenLibraryDoc } from "./bookMatch.js";

const UA = "SHADOW-Books/7.9 (personal reading app)";
const CACHE_MS = 12 * 60 * 60_000;
let catalogCache = { at: 0, payload: null };
const textCache = new Map();

async function fetchJson(url) {
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function fetchText(url) {
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "text/plain, text/markdown, */*" } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

export function stripGutenberg(text) {
  const start = text.search(/\*\*\* START OF (THE|THIS) PROJECT GUTENBERG EBOOK[^\n]*\n/i);
  const end = text.search(/\*\*\* END OF (THE|THIS) PROJECT GUTENBERG EBOOK/i);
  if (start >= 0) {
    const match = text.match(/\*\*\* START OF (THE|THIS) PROJECT GUTENBERG EBOOK[^\n]*\n/i);
    const sliceStart = start + match[0].length;
    const sliceEnd = end > sliceStart ? end : text.length;
    return text.slice(sliceStart, sliceEnd).trim();
  }
  return text.trim();
}

export function stripMarkup(text) {
  return String(text || "")
    .replace(/:label:`[^`]+`/g, "")
    .replace(/!\[[^\]]*\]\([^)]+\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^[=#].*$/gm, (line) => line.replace(/^[=#]+\s*/, ""))
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function resolveBook(entry) {
  const url = `https://openlibrary.org/search.json?title=${encodeURIComponent(entry.title)}&author=${encodeURIComponent(entry.author)}&fields=key,title,author_name,first_publish_year,cover_i&limit=5`;
  const data = await fetchJson(url);
  const doc = pickOpenLibraryDoc(data?.docs || [], entry.title, entry.author);
  if (!doc?.title || !doc?.cover_i) return null;
  const work = String(doc.key || "").replace("/works/", "");
  return {
    id: entry.id,
    category: entry.category,
    title: entry.title,
    author: entry.author,
    openLibraryTitle: doc.title,
    year: doc.first_publish_year || null,
    coverUrl: `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg`,
    openLibraryUrl: work ? `https://openlibrary.org/works/${work}` : `https://openlibrary.org/search?q=${encodeURIComponent(entry.title)}`,
    googleBooksUrl: `https://www.google.com/search?tbm=bks&q=${encodeURIComponent(`${entry.title} ${entry.author}`)}`,
    buyUrl: `https://www.google.com/search?tbm=shop&q=${encodeURIComponent(`${entry.title} ${entry.author} book`)}`,
    why: entry.why,
    ideas: entry.ideas,
    access: entry.free ? "free" : "preview",
    accessLabel: entry.free ? "Read free in app" : "Preview / Borrow / Buy",
    license: entry.free?.license || "Copyrighted — no full text in SHADOW",
    sourceUrl: entry.free?.source || null
  };
}

async function mapPool(items, limit, worker) {
  const out = [];
  let index = 0;
  async function run() {
    while (index < items.length) {
      const current = index;
      index += 1;
      out[current] = await worker(items[current]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return out;
}

export async function getBookCatalog({ refresh = false } = {}) {
  if (!refresh && catalogCache.payload && Date.now() - catalogCache.at < CACHE_MS) {
    return { ...catalogCache.payload, cached: true };
  }
  const resolved = await mapPool(BOOK_CATALOG, 5, async (entry) => {
    try {
      return await resolveBook(entry);
    } catch {
      return null;
    }
  });
  const books = resolved.filter(Boolean);
  const payload = {
    ok: books.length > 0,
    fetchedAt: new Date().toISOString(),
    categories: BOOK_CATEGORIES,
    books,
    stats: {
      ...catalogStats(),
      resolved: books.length,
      freeResolved: books.filter((book) => book.access === "free").length
    },
    note: books.length
      ? "Titles, authors, years, and covers come from Open Library. SHADOW does not invent books or covers."
      : "Open Library did not return live book records. No placeholder books are shown."
  };
  if (books.length) catalogCache = { at: Date.now(), payload };
  return { ...payload, cached: false };
}

async function gutenbergText(id) {
  const raw = await fetchText(`https://www.gutenberg.org/cache/epub/${id}/pg${id}.txt`);
  return stripGutenberg(raw);
}

async function masteringBitcoinText() {
  const files = ["preface.adoc", "ch01_intro.adoc", "ch02_overview.adoc", "ch03_bitcoin-core.adoc", "ch04_keys.adoc", "ch05_wallets.adoc"];
  const parts = [];
  for (const file of files) {
    const raw = await fetchText(`https://raw.githubusercontent.com/bitcoinbook/bitcoinbook/develop/${file}`);
    parts.push(stripMarkup(raw));
  }
  return `Mastering Bitcoin, CC BY-SA 4.0. Source: https://github.com/bitcoinbook/bitcoinbook\n\n${parts.join("\n\n")}`;
}

async function bitcoinPaperText() {
  const raw = await fetchText("https://raw.githubusercontent.com/bitcoinbook/bitcoinbook/develop/appa_whitepaper.adoc");
  return `Bitcoin whitepaper text as published in the Mastering Bitcoin repository, CC BY-SA 4.0.\n\n${stripMarkup(raw)}`;
}

async function d2lText() {
  const chapters = ["chapter_preface", "chapter_introduction", "chapter_preliminaries", "chapter_linear-regression", "chapter_linear-classification", "chapter_multilayer-perceptrons"];
  const parts = [];
  for (const chapter of chapters) {
    const raw = await fetchText(`https://raw.githubusercontent.com/d2l-ai/d2l-en/master/${chapter}/index.md`);
    parts.push(stripMarkup(raw));
  }
  return `Dive into Deep Learning, CC BY-SA 4.0. Source: https://d2l.ai/\n\n${parts.join("\n\n")}`;
}

async function openStaxText() {
  const pages = ["1-introduction", "1-1-what-is-economics-and-why-is-it-important", "1-2-microeconomics-and-macroeconomics"];
  const parts = [];
  for (const page of pages) {
    const html = await fetchText(`https://openstax.org/books/principles-economics-2e/pages/${page}`);
    const main = html.match(/<div[^>]*data-type="page"[^>]*>([\s\S]*?)<\/div>/i)?.[1] || html;
    parts.push(stripMarkup(main).slice(0, 12000));
  }
  return `Principles of Economics 2e, OpenStax, CC BY 4.0. Download for free at https://openstax.org/details/books/principles-economics-2e\n\n${parts.join("\n\n")}`;
}

export async function getBookText(id) {
  const entry = BOOK_CATALOG.find((book) => book.id === id);
  if (!entry?.free) {
    const err = new Error("Full text is not available for this copyrighted book.");
    err.status = 404;
    throw err;
  }
  if (textCache.has(id)) return textCache.get(id);
  let text = "";
  if (entry.free.kind === "gutenberg") text = await gutenbergText(entry.free.gutenbergId);
  else if (entry.free.kind === "mastering-bitcoin") text = await masteringBitcoinText();
  else if (entry.free.kind === "bitcoin-paper") text = await bitcoinPaperText();
  else if (entry.free.kind === "d2l") text = await d2lText();
  else if (entry.free.kind === "openstax") text = await openStaxText();
  if (!text || text.length < 400) {
    const err = new Error("Licensed full text could not be loaded.");
    err.status = 502;
    throw err;
  }
  const payload = {
    ok: true,
    id,
    title: entry.title,
    license: entry.free.license,
    sourceUrl: entry.free.source,
    fetchedAt: new Date().toISOString(),
    words: text.split(/\s+/).length,
    text
  };
  textCache.set(id, payload);
  return payload;
}

export function resetBookCache() {
  catalogCache = { at: 0, payload: null };
  textCache.clear();
}
