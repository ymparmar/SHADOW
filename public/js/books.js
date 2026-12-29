import { $, escapeHtml, loadJson, saveJson, toast } from "./core.js";
import { updatedTodayLabel } from "./freshness.js";
import { keyIdeasText, startLibriVox, startTtsListen } from "./listen.js";

const API_ORIGIN = location.hostname.endsWith("github.io") ? "https://shadow-v2-kohl.vercel.app" : "";
const STATE_KEY = "shadow_books_v79";
const TEXT_PREFIX = "shadow_book_text_v79_";

let catalog = null;
let activeBook = null;

function state() {
  return {
    currentId: "",
    progress: {},
    bookmarks: {},
    notes: {},
    highlights: {},
    streak: 0,
    lastDay: "",
    goalMinutes: 20,
    minutesToday: 0,
    reader: { size: 18, family: "Literata", theme: "dark", spacing: 1.6 },
    ...loadJson(STATE_KEY, {})
  };
}

function save(next) {
  saveJson(STATE_KEY, next);
  return next;
}

function istDay() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
}

function markReadDay() {
  const next = state();
  const day = istDay();
  if (next.lastDay !== day) {
    const yesterday = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(Date.now() - 86400000));
    next.streak = next.lastDay === yesterday ? Number(next.streak || 0) + 1 : 1;
    next.lastDay = day;
    next.minutesToday = 0;
  }
  next.minutesToday = Number(next.minutesToday || 0) + 1;
  save(next);
}

export function openBookById(id) {
  const book = catalog?.books?.find((row) => row.id === id);
  if (!book) return false;
  renderDetail(book);
  return true;
}

export function currentlyReading() {
  const id = state().currentId;
  return catalog?.books?.find((book) => book.id === id) || null;
}

function cover(book) {
  return `<img class="book-cover" src="${escapeHtml(book.coverUrl)}" alt="${escapeHtml(book.title)} cover" loading="lazy">`;
}

function bookCard(book) {
  return `
    <button type="button" class="book-card" data-book-id="${escapeHtml(book.id)}">
      ${cover(book)}
      <strong>${escapeHtml(book.title)}</strong>
      <span>${escapeHtml(book.author)}</span>
      <small>${escapeHtml(book.accessLabel)}</small>
    </button>
  `;
}

function renderShelves() {
  const box = $("#bookShelves");
  const meta = $("#booksMeta");
  if (!box || !meta) return;
  if (!catalog?.ok) {
    meta.textContent = catalog?.note || "Book catalog unavailable.";
    box.innerHTML = `<div class="empty-state"><strong>Live book records are unavailable.</strong><p>SHADOW does not show placeholder books or fake covers. Try refresh when Open Library is reachable.</p></div>`;
    return;
  }
  const q = ($("#bookSearch")?.value || "").trim().toLowerCase();
  const filter = $("#bookFilter")?.value || "all";
  const books = catalog.books.filter((book) => {
    const hay = `${book.title} ${book.author} ${book.category}`.toLowerCase();
    if (q && !hay.includes(q)) return false;
    if (filter === "free") return book.access === "free";
    if (filter !== "all" && book.category !== filter) return false;
    return true;
  });
  meta.textContent = `${updatedTodayLabel(catalog.generatedAt || catalog.fetchedAt)} · ${books.length} books · ${catalog.stats.freeResolved} free to read`;
  const cats = catalog.categories.filter((cat) => filter === "all" || filter === "free" || filter === cat.id);
  box.innerHTML = cats.map((cat) => {
    const rows = books.filter((book) => book.category === cat.id);
    if (!rows.length) return "";
    return `<section class="book-shelf"><h3>${escapeHtml(cat.label)}</h3><div class="book-row">${rows.map(bookCard).join("")}</div></section>`;
  }).join("") || `<div class="empty-state"><strong>No live books matched.</strong><p>Clear search or pick another shelf.</p></div>`;
}

function renderDetail(book) {
  const panel = $("#bookDetail");
  if (!panel) return;
  activeBook = book;
  panel.hidden = false;
  const free = book.access === "free";
  panel.innerHTML = `
    <button type="button" class="ghost-btn small" id="btnBookBack">Back to shelves</button>
    <div class="book-detail-head">
      ${cover(book)}
      <div>
        <div class="kicker">${escapeHtml(book.accessLabel)}</div>
        <h2>${escapeHtml(book.title)}</h2>
        <p>${escapeHtml(book.author)}${book.year ? ` · ${book.year}` : ""}</p>
        <p class="muted">${escapeHtml(book.license)}</p>
      </div>
    </div>
    <p>${escapeHtml(book.why)}</p>
    <ul>${book.ideas.map((idea) => `<li>${escapeHtml(idea)}</li>`).join("")}</ul>
    <div class="row">
      ${free ? `<button type="button" class="primary-btn" id="btnReadBook">Read free in app</button>` : ""}
      <button type="button" class="ghost-btn" id="btnListenBook">${free ? "Listen" : "Listen to key ideas"}</button>
      ${free ? `<button type="button" class="ghost-btn" id="btnLibriVox">LibriVox audio</button>` : ""}
      <a class="ghost-btn" href="${escapeHtml(book.openLibraryUrl)}" target="_blank" rel="noopener">Borrow / Open Library</a>
      <a class="ghost-btn" href="${escapeHtml(book.googleBooksUrl)}" target="_blank" rel="noopener">Google Books preview</a>
      <a class="ghost-btn" href="${escapeHtml(book.buyUrl)}" target="_blank" rel="noopener">Buy</a>
    </div>
  `;
  $("#btnBookBack")?.addEventListener("click", () => { panel.hidden = true; });
  $("#btnReadBook")?.addEventListener("click", () => openReader(book));
  $("#btnListenBook")?.addEventListener("click", () => listenBook(book));
  $("#btnLibriVox")?.addEventListener("click", async () => {
    try { await startLibriVox(book); }
    catch (err) { toast(err.message || "No live LibriVox recording for this title."); }
  });
}

async function listenBook(book) {
  if (book.access === "free") {
    try {
      if ($("#bookReader")?.hidden) await openReader(book);
      const data = await loadText(book);
      startTtsListen({ title: book.title, subtitle: data.license, text: data.text });
      return;
    } catch (err) {
      toast(err.message || "Licensed text unavailable");
      return;
    }
  }
  startTtsListen({
    title: book.title,
    subtitle: "SHADOW original key ideas. Copyrighted book text is not read aloud.",
    text: keyIdeasText(book)
  });
}

async function loadText(book) {
  const cached = loadJson(TEXT_PREFIX + book.id, null);
  if (cached?.text) return cached;
  const res = await fetch(`${API_ORIGIN}/api/books/text?id=${encodeURIComponent(book.id)}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.text) throw new Error(data.error || "Licensed text unavailable");
  saveJson(TEXT_PREFIX + book.id, data);
  return data;
}

function applyReaderChrome() {
  const reader = $("#bookReader");
  const prefs = state().reader;
  if (!reader) return;
  reader.dataset.theme = prefs.theme;
  reader.style.setProperty("--reader-size", `${prefs.size}px`);
  reader.style.setProperty("--reader-family", prefs.family);
  reader.style.setProperty("--reader-spacing", String(prefs.spacing));
}

async function openReader(book) {
  const reader = $("#bookReader");
  const body = $("#bookReaderBody");
  if (!reader || !body) return;
  reader.hidden = false;
  body.textContent = "Opening licensed text…";
  applyReaderChrome();
  try {
    const data = await loadText(book);
    const next = state();
    next.currentId = book.id;
    save(next);
    const minutes = Math.max(1, Math.round(data.words / 220));
    $("#bookReaderMeta").textContent = `${data.license} · about ${minutes} min · ${liveUpdatedLabel(data.fetchedAt)}`;
    body.dataset.listenReady = "0";
    body.textContent = data.text;
    const progress = Number(next.progress[book.id] || 0);
    body.scrollTop = progress;
    markReadDay();
  } catch (err) {
    body.textContent = err.message || "Could not open this book.";
  }
}

async function loadCatalog({ refresh = false } = {}) {
  const meta = $("#booksMeta");
  if (meta) meta.textContent = refresh ? "Refreshing live Open Library records…" : "Fetching live book records…";
  try {
    const cached = loadJson("shadow_books_catalog_v79", null);
    if (!refresh && cached?.books?.length) catalog = cached;
    const res = await fetch(`${API_ORIGIN}/api/books/catalog${refresh ? "?refresh=1" : ""}`);
    catalog = await res.json();
    if (!res.ok) throw new Error(catalog.error || "Catalog unavailable");
    saveJson("shadow_books_catalog_v79", catalog);
  } catch (err) {
    catalog = catalog?.books?.length ? catalog : { ok: false, books: [], note: err.message || "Open Library unavailable" };
  }
  const filter = $("#bookFilter");
  if (filter && catalog.categories) {
    filter.innerHTML = `<option value="all">All shelves</option><option value="free">Read free</option>` +
      catalog.categories.map((cat) => `<option value="${cat.id}">${escapeHtml(cat.label)}</option>`).join("");
  }
  renderShelves();
}

export function initBooks() {
  $("#bookSearch")?.addEventListener("input", renderShelves);
  $("#bookFilter")?.addEventListener("change", renderShelves);
  $("#btnBooksRefresh")?.addEventListener("click", () => loadCatalog({ refresh: true }));
  let pressedBookId = "";
  $("#bookShelves")?.addEventListener("pointerdown", (event) => {
    pressedBookId = event.target.closest("[data-book-id]")?.dataset.bookId || "";
  });
  $("#bookShelves")?.addEventListener("click", (event) => {
    const card = event.target.closest("[data-book-id]");
    const id = pressedBookId || card?.dataset.bookId || "";
    pressedBookId = "";
    if (!id) return;
    const book = catalog?.books?.find((row) => row.id === id);
    if (book) renderDetail(book);
  });
  $("#btnReaderClose")?.addEventListener("click", () => {
    const body = $("#bookReaderBody");
    const next = state();
    if (activeBook && body) next.progress[activeBook.id] = body.scrollTop;
    save(next);
    $("#bookReader").hidden = true;
  });
  $("#bookReaderBody")?.addEventListener("scroll", () => {
    if (!activeBook) return;
    const next = state();
    next.progress[activeBook.id] = $("#bookReaderBody").scrollTop;
    save(next);
  });
  $("#btnReaderBookmark")?.addEventListener("click", () => {
    if (!activeBook) return;
    const next = state();
    const marks = next.bookmarks[activeBook.id] || [];
    marks.push({ at: $("#bookReaderBody").scrollTop, savedAt: new Date().toISOString() });
    next.bookmarks[activeBook.id] = marks.slice(-20);
    save(next);
    toast("Bookmark saved on this phone.");
  });
  $("#btnReaderListen")?.addEventListener("click", () => {
    if (!activeBook) return;
    listenBook(activeBook);
  });
  $("#btnReaderNote")?.addEventListener("click", () => {
    if (!activeBook) return;
    const note = prompt("Note for this book");
    if (!note) return;
    const next = state();
    next.notes[activeBook.id] = [...(next.notes[activeBook.id] || []), note].slice(-30);
    save(next);
    toast("Note saved.");
  });
  $("#readerSize")?.addEventListener("input", (event) => {
    const next = state();
    next.reader.size = Number(event.target.value);
    save(next);
    applyReaderChrome();
  });
  $("#readerSpacing")?.addEventListener("input", (event) => {
    const next = state();
    next.reader.spacing = Number(event.target.value);
    save(next);
    applyReaderChrome();
  });
  $("#readerTheme")?.addEventListener("change", (event) => {
    const next = state();
    next.reader.theme = event.target.value;
    save(next);
    applyReaderChrome();
  });
  $("#readerFamily")?.addEventListener("change", (event) => {
    const next = state();
    next.reader.family = event.target.value;
    save(next);
    applyReaderChrome();
  });
  window.addEventListener("shadow:tab", (event) => {
    if (event.detail === "books" && !catalog) loadCatalog();
  });
}
