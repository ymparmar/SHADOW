import { $, escapeHtml, loadJson, saveJson, toast, haptic } from "./core.js";
import {
  categorizeSaved,
  extractInstagramUrl,
  kindFromUrl,
  parseInstagramSavedExport
} from "./instagram-saved.js";

const KEY = "shadow_saved_library_v77";

export function savedItems() {
  return loadJson(KEY, []);
}

function persist(rows) {
  saveJson(KEY, rows.slice(0, 2000));
}

export function addSavedItem(partial) {
  const url = extractInstagramUrl(partial.url || partial.text || "") || String(partial.url || "").trim();
  if (!url) return null;
  const rows = savedItems();
  const existing = rows.find((row) => row.url === url);
  if (existing) return existing;
  const item = {
    id: `save_${Date.now().toString(36)}`,
    url,
    author: partial.author || "",
    caption: partial.caption || "",
    note: partial.note || "",
    tags: partial.tags || [],
    collection: partial.collection || "",
    kind: partial.kind || kindFromUrl(url),
    savedAt: partial.savedAt || new Date().toISOString(),
    addedAt: new Date().toISOString()
  };
  item.category = categorizeSaved(item);
  persist([item, ...rows]);
  return item;
}

export function importSavedExport(raw) {
  const parsed = parseInstagramSavedExport(raw);
  let added = 0;
  for (const row of parsed) {
    const before = savedItems().length;
    addSavedItem(row);
    if (savedItems().length > before) added += 1;
  }
  return { parsed: parsed.length, added };
}

function card(item) {
  return `
    <article class="saved-card" data-saved-id="${escapeHtml(item.id)}">
      <div class="ai-card-top">
        <span class="ai-cat">${escapeHtml(item.kind)}</span>
        <span class="ai-source-name">${escapeHtml(item.category)}</span>
      </div>
      <h3>${escapeHtml(item.author || item.caption || item.url)}</h3>
      <p class="muted">${escapeHtml(item.caption || item.note || "Caption Instagram export mein nahi aayi. Link save hai.")}</p>
      <p class="muted">${escapeHtml(item.collection || "No collection")} · ${item.savedAt ? new Date(item.savedAt).toLocaleDateString() : "Saved just now"}</p>
      <div class="row">
        <a class="primary-btn small" href="${escapeHtml(item.url)}" target="_blank" rel="noopener">Open</a>
        <button type="button" class="ghost-btn small" data-saved-note="${escapeHtml(item.id)}">Note</button>
        <button type="button" class="ghost-btn small" data-saved-del="${escapeHtml(item.id)}">Remove</button>
      </div>
    </article>
  `;
}

export function renderSavedLibrary() {
  const box = $("#savedLibraryList");
  const meta = $("#savedLibraryMeta");
  if (!box) return;
  const q = ($("#savedLibrarySearch")?.value || "").trim().toLowerCase();
  const rows = savedItems().filter((item) => {
    if (!q) return true;
    return `${item.author} ${item.caption} ${item.note} ${item.tags?.join(" ")} ${item.collection} ${item.url}`.toLowerCase().includes(q);
  });
  if (meta) meta.textContent = rows.length ? `${rows.length} saved on this phone` : "Library empty";
  box.innerHTML = rows.map(card).join("")
    || `<div class="empty-state"><strong>Abhi koi saved reel nahi hai.</strong><p>Instagram mein Share → SHADOW dabao, ya official Download your information se <code>saved_posts.json</code> import karo. SHADOW sample posts nahi dikhata.</p></div>`;
}

export function featuredSaved() {
  return savedItems()[0] || null;
}

export function initSavedLibrary() {
  $("#savedLibrarySearch")?.addEventListener("input", renderSavedLibrary);
  $("#savedImportFile")?.addEventListener("change", async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const result = importSavedExport(text);
      toast(result.added ? `${result.added} saved items import ho gaye.` : "Is file mein naye saved links nahi mile.");
      renderSavedLibrary();
    } catch {
      toast("JSON padh nahi paya. Instagram export se saved_posts.json choose karo.");
    }
    event.target.value = "";
  });
  $("#savedLibraryList")?.addEventListener("click", (event) => {
    const noteBtn = event.target.closest("[data-saved-note]");
    if (noteBtn) {
      const note = prompt("Note / tags is reel ke liye");
      if (note == null) return;
      const rows = savedItems().map((item) => item.id === noteBtn.dataset.savedNote
        ? { ...item, note, tags: note.split(/[,\s]+/).filter(Boolean), category: categorizeSaved({ ...item, note }) }
        : item);
      persist(rows);
      renderSavedLibrary();
    }
    const del = event.target.closest("[data-saved-del]");
    if (del) {
      persist(savedItems().filter((item) => item.id !== del.dataset.savedDel));
      renderSavedLibrary();
    }
  });
  renderSavedLibrary();
}

export function captureSharedLink(text) {
  const url = extractInstagramUrl(text);
  if (!url) return false;
  addSavedItem({ url, caption: String(text || "").slice(0, 180) });
  haptic(16);
  toast("Reel SHADOW library mein save ho gayi.");
  renderSavedLibrary();
  return true;
}
