import { $, escapeHtml, toast , apiOrigin } from "./core.js";
import { updatedTodayLabel } from "./freshness.js";
import { keyIdeasText, startTtsListen } from "./listen.js";
import { hydrateMedia, mediaImg } from "./media.js";

const API_ORIGIN = apiOrigin();
let payload = null;

function articleDateLabel(iso) {
  const ms = Date.parse(iso || "");
  if (!Number.isFinite(ms)) return "";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true
  }).format(new Date(ms)).replace(/\b(am|pm)\b/i, (part) => part.toUpperCase()) + " IST";
}

function cards(rows) {
  return rows.map((item) => `
    <article class="learn-card">
      ${item.image ? mediaImg(item.image, "") : ""}
      <small>${escapeHtml(item.source)} · ${escapeHtml(item.author || item.source)}${item.minutes ? ` · ${item.minutes} min` : ""}${item.publishedAt ? ` · ${escapeHtml(articleDateLabel(item.publishedAt))}` : ""}</small>
      <strong>${escapeHtml(item.title)}</strong>
      <p>${escapeHtml(item.why)}</p>
      <div class="row">
        <a class="ghost-btn small" href="${escapeHtml(item.url)}" target="_blank" rel="noopener">Open original</a>
        <button type="button" class="ghost-btn small" data-article-listen="${escapeHtml(item.id)}">Listen to SHADOW note</button>
      </div>
    </article>
  `).join("");
}

function render() {
  const box = $("#articleList");
  const meta = $("#articlesMeta");
  if (!box || !meta) return;
  if (!payload) {
    meta.textContent = "Fetching live article feeds…";
    return;
  }
  const q = ($("#articleSearch")?.value || "").trim().toLowerCase();
  const filter = $("#articleFilter")?.value || "all";
  const curated = (payload.curated || []).filter((item) => {
    const hay = `${item.title} ${item.author} ${item.source} ${item.category}`.toLowerCase();
    if (q && !hay.includes(q)) return false;
    return filter === "all" || item.category === filter;
  });
  const live = (payload.live || []).filter((item) => {
    const hay = `${item.title} ${item.source} ${item.category}`.toLowerCase();
    if (q && !hay.includes(q)) return false;
    return filter === "all" || item.category === filter;
  }).sort((a, b) => Date.parse(b.publishedAt || 0) - Date.parse(a.publishedAt || 0));
  const archive = (payload.archive || []).filter((item) => {
    const hay = `${item.title} ${item.source} ${item.category}`.toLowerCase();
    if (q && !hay.includes(q)) return false;
    return filter === "all" || item.category === filter;
  }).sort((a, b) => Date.parse(b.publishedAt || 0) - Date.parse(a.publishedAt || 0));
  meta.textContent = `${updatedTodayLabel(payload.generatedAt || payload.fetchedAt)} · ${curated.length} curated · ${live.length} live`;
  box.innerHTML = `
    <h3>Must-read essays</h3>
    ${cards(curated) || `<div class="empty-state"><strong>No curated essays matched.</strong></div>`}
    <h3>Live feeds</h3>
    ${cards(live) || `<div class="empty-state"><strong>No fresh live articles right now.</strong><p>SHADOW does not invent headlines.</p></div>`}
    ${archive.length ? `<h3>Archive</h3>${cards(archive)}` : ""}
  `;
  hydrateMedia(box);
}

async function load({ refresh = false } = {}) {
  const meta = $("#articlesMeta");
  if (meta) meta.textContent = refresh ? "Refreshing live feeds…" : "Fetching live article feeds…";
  try {
    const cached = JSON.parse(localStorage.getItem("shadow_articles_v866") || "null");
    if (!refresh && cached) payload = cached;
    const res = await fetch(`${API_ORIGIN}/api/articles${refresh ? "?refresh=1" : ""}`);
    payload = await res.json();
    localStorage.setItem("shadow_articles_v866", JSON.stringify(payload));
    if (!res.ok) throw new Error(payload.error || "Articles unavailable");
  } catch (err) {
    payload = { curated: [], live: [], fetchedAt: new Date().toISOString(), note: err.message };
    toast(err.message || "Articles unavailable");
  }
  const filter = $("#articleFilter");
  if (filter && payload.categories) {
    filter.innerHTML = `<option value="all">All categories</option>` + payload.categories.map((cat) => `<option value="${cat.id}">${escapeHtml(cat.label)}</option>`).join("");
  }
  render();
}

export function articleIndex() {
  return [...(payload?.curated || []), ...(payload?.live || [])];
}

export function initArticles() {
  $("#articleSearch")?.addEventListener("input", render);
  $("#articleFilter")?.addEventListener("change", render);
  $("#btnArticlesRefresh")?.addEventListener("click", () => load({ refresh: true }));
  $("#articleList")?.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-article-listen]");
    if (!btn) return;
    const item = articleIndex().find((row) => row.id === btn.dataset.articleListen);
    if (!item) return;
    startTtsListen({
      title: item.title,
      subtitle: "SHADOW original note. Copyrighted article text is not read aloud.",
      text: keyIdeasText({ title: item.title, why: item.why, ideas: [] })
    });
  });
  window.addEventListener("shadow:tab", (event) => {
    if (event.detail === "articles" && !payload) load();
  });
}
