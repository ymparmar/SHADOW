import { $, escapeHtml, loadJson, saveJson } from "./core.js";
import { articleIndex } from "./articles.js";
import { videoIndex } from "./videos.js";
import { updatedTodayLabel } from "./freshness.js";

const API_ORIGIN = location.hostname.endsWith("github.io") ? "https://shadow-v2-kohl.vercel.app" : "";

function openTab(tab) {
  document.querySelectorAll(".tab-panel").forEach((panel) => panel.classList.toggle("active", panel.dataset.tab === tab));
  document.querySelectorAll(".nav-btn").forEach((btn) => btn.classList.toggle("active", btn.dataset.tab === "learn" || btn.dataset.tab === tab));
  document.querySelector("#btnMoreNav")?.classList.toggle("active", false);
  window.dispatchEvent(new CustomEvent("shadow:tab", { detail: tab }));
}

async function searchAll(query) {
  const q = query.trim().toLowerCase();
  const box = $("#learnSearchResults");
  if (!box) return;
  if (!q) {
    box.innerHTML = "";
    return;
  }
  box.innerHTML = `<p class="muted">Searching live catalogs…</p>`;
  const [books, articles, videos, ai] = await Promise.allSettled([
    fetch(`${API_ORIGIN}/api/books/catalog`).then((res) => res.json()),
    fetch(`${API_ORIGIN}/api/articles`).then((res) => res.json()),
    fetch(`${API_ORIGIN}/api/videos`).then((res) => res.json()),
    fetch(`${API_ORIGIN}/api/ai/feed?q=${encodeURIComponent(query)}&limit=8`).then((res) => res.json())
  ]);
  const bookRows = (books.value?.books || []).filter((row) => `${row.title} ${row.author}`.toLowerCase().includes(q)).slice(0, 6);
  const articleRows = [...(articles.value?.curated || []), ...(articles.value?.live || []), ...articleIndex()]
    .filter((row, index, all) => all.findIndex((item) => item.id === row.id) === index)
    .filter((row) => `${row.title} ${row.author} ${row.source}`.toLowerCase().includes(q))
    .slice(0, 6);
  const videoRows = (videos.value?.videos || videoIndex()).filter((row) => `${row.title} ${row.speaker}`.toLowerCase().includes(q)).slice(0, 6);
  const aiRows = (ai.value?.items || []).slice(0, 6);
  const section = (label, rows, render) => rows.length ? `<h3>${label}</h3>${rows.map(render).join("")}` : "";
  box.innerHTML = [
    section("Books", bookRows, (row) => `<button type="button" class="learn-card" data-learn-open="books"><strong>${escapeHtml(row.title)}</strong><small>${escapeHtml(row.author)}</small></button>`),
    section("Articles", articleRows, (row) => `<a class="learn-card" href="${escapeHtml(row.url)}" target="_blank" rel="noopener"><strong>${escapeHtml(row.title)}</strong><small>${escapeHtml(row.source)}</small></a>`),
    section("Videos", videoRows, (row) => `<button type="button" class="learn-card" data-learn-open="videos"><strong>${escapeHtml(row.title)}</strong><small>${escapeHtml(row.speaker)}</small></button>`),
    section("AI Feed", aiRows, (row) => `<a class="learn-card" href="${escapeHtml(row.url)}" target="_blank" rel="noopener"><strong>${escapeHtml(row.title)}</strong><small>${escapeHtml(row.source || "AI Feed")}</small></a>`)
  ].join("") || `<div class="empty-state"><strong>No live matches.</strong><p>SHADOW does not invent search results.</p></div>`;
}

async function loadLearnSnapshot({ refresh = false } = {}) {
  const meta = $("#learnMeta");
  const cached = loadJson("shadow_learn_snapshot_v79", null);
  if (cached?.generatedAt && meta) meta.textContent = updatedTodayLabel(cached.generatedAt);
  try {
    const native = window.AndroidBridge?.getLearnSnapshot?.();
    if (native) {
      const parsed = JSON.parse(native);
      if (parsed?.generatedAt) saveJson("shadow_learn_snapshot_v79", parsed);
    }
  } catch { /* browser preview */ }
  try {
    const res = await fetch(`${API_ORIGIN}/api/learn/snapshot${refresh ? "?refresh=1" : ""}`);
    const data = await res.json();
    if (data?.generatedAt) {
      saveJson("shadow_learn_snapshot_v79", data);
      if (meta) meta.textContent = updatedTodayLabel(data.generatedAt);
    } else if (meta) {
      meta.textContent = data.error || "Learn snapshot unavailable.";
    }
  } catch (err) {
    if (meta && !cached?.generatedAt) meta.textContent = err.message || "Learn snapshot unavailable.";
  }
}

export function initLearn() {
  loadLearnSnapshot();
  window.addEventListener("shadow:tab", (event) => {
    if (event.detail === "learn") loadLearnSnapshot();
  });
  $("#learnHubGrid")?.addEventListener("click", (event) => {
    const card = event.target.closest("[data-learn-open]");
    if (card) openTab(card.dataset.learnOpen);
  });
  $("#learnSearchResults")?.addEventListener("click", (event) => {
    const card = event.target.closest("[data-learn-open]");
    if (card) openTab(card.dataset.learnOpen);
  });
  document.querySelectorAll("[data-learn-back]").forEach((btn) => {
    btn.addEventListener("click", () => openTab("learn"));
  });
  $("#learnSearchForm")?.addEventListener("submit", (event) => {
    event.preventDefault();
    searchAll($("#learnSearch")?.value || "");
  });
}
