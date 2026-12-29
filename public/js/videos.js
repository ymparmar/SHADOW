import { $, escapeHtml, loadJson, saveJson, toast } from "./core.js";
import { updatedTodayLabel } from "./freshness.js";

const API_ORIGIN = location.hostname.endsWith("github.io") ? "https://shadow-v2-kohl.vercel.app" : "";
const STATE_KEY = "shadow_videos_v79";
let payload = null;

function state() {
  return { later: [], progress: {}, ...loadJson(STATE_KEY, {}) };
}

function save(next) {
  saveJson(STATE_KEY, next);
}

function render() {
  const box = $("#videoList");
  const meta = $("#videosMeta");
  if (!box || !meta) return;
  if (!payload?.ok) {
    meta.textContent = payload?.note || "Verified videos unavailable.";
    box.innerHTML = `<div class="empty-state"><strong>No live videos to show.</strong><p>SHADOW skips dead YouTube IDs and does not invent talks.</p></div>`;
    return;
  }
  const q = ($("#videoSearch")?.value || "").trim().toLowerCase();
  const filter = $("#videoFilter")?.value || "all";
  const laterOnly = filter === "later";
  const saved = state();
  const rows = payload.videos.filter((video) => {
    const hay = `${video.title} ${video.speaker} ${video.category}`.toLowerCase();
    if (q && !hay.includes(q)) return false;
    if (laterOnly) return saved.later.includes(video.id);
    return filter === "all" || video.category === filter;
  });
  meta.textContent = `${updatedTodayLabel(payload.generatedAt || payload.fetchedAt)} · ${rows.length} live videos · ${saved.later.length} watch later`;
  box.innerHTML = rows.map((video) => {
    const watched = saved.progress[video.id] ? "Watched" : "Not started";
    return `
      <article class="learn-card video-card">
        <img src="${escapeHtml(video.thumbUrl)}" alt="" loading="lazy">
        <small>${escapeHtml(video.speaker)} · ${escapeHtml(watched)}</small>
        <strong>${escapeHtml(video.liveTitle || video.title)}</strong>
        <p>${escapeHtml(video.why)}</p>
        <div class="row">
          <button type="button" class="primary-btn small" data-video-play="${escapeHtml(video.id)}" data-youtube-id="${escapeHtml(video.youtubeId || "")}">Play</button>
          <button type="button" class="ghost-btn small" data-video-later="${escapeHtml(video.id)}">${saved.later.includes(video.id) ? "Saved" : "Watch later"}</button>
          <a class="ghost-btn small" href="${escapeHtml(video.watchUrl)}" target="_blank" rel="noopener">YouTube</a>
        </div>
      </article>
    `;
  }).join("") || `<div class="empty-state"><strong>No videos matched.</strong></div>`;
}

async function load({ refresh = false } = {}) {
  const meta = $("#videosMeta");
  if (meta) meta.textContent = "Checking YouTube oEmbed…";
  try {
    const cached = JSON.parse(localStorage.getItem("shadow_videos_catalog_v79") || "null");
    if (!refresh && cached) payload = cached;
    const res = await fetch(`${API_ORIGIN}/api/videos${refresh ? "?refresh=1" : ""}`);
    payload = await res.json();
    localStorage.setItem("shadow_videos_catalog_v79", JSON.stringify(payload));
    if (!res.ok) throw new Error(payload.error || "Videos unavailable");
  } catch (err) {
    payload = { ok: false, videos: [], note: err.message };
    toast(err.message || "Videos unavailable");
  }
  const filter = $("#videoFilter");
  if (filter && payload.categories) {
    filter.innerHTML = `<option value="all">All categories</option><option value="later">Watch later</option>` +
      payload.categories.map((cat) => `<option value="${cat.id}">${escapeHtml(cat.label)}</option>`).join("");
  }
  render();
}

function play(video) {
  const stage = $("#videoStage");
  if (!stage) return;
  stage.hidden = false;
  stage.innerHTML = `
    <button type="button" class="ghost-btn small" id="btnVideoClose">Close player</button>
    <iframe title="${escapeHtml(video.liveTitle || video.title)}" src="${escapeHtml(video.embedUrl)}" referrerpolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>
  `;
  const next = state();
  next.progress[video.id] = { at: new Date().toISOString() };
  save(next);
  $("#btnVideoClose")?.addEventListener("click", () => { stage.hidden = true; stage.innerHTML = ""; });
  render();
}

export function videoIndex() {
  return payload?.videos || [];
}

export function playVideoById(id) {
  const video = payload?.videos?.find((row) => row.id === id);
  if (!video) return false;
  play(video);
  return true;
}

export function initVideos() {
  $("#videoSearch")?.addEventListener("input", render);
  $("#videoFilter")?.addEventListener("change", render);
  $("#btnVideosRefresh")?.addEventListener("click", () => load({ refresh: true }));
  let pressedVideoId = "";
  $("#videoList")?.addEventListener("pointerdown", (event) => {
    pressedVideoId = event.target.closest("[data-video-play]")?.getAttribute("data-video-play") || "";
  });
  $("#videoList")?.addEventListener("click", (event) => {
    const playBtn = event.target.closest("[data-video-play]");
    if (playBtn) {
      const id = pressedVideoId || playBtn.getAttribute("data-video-play");
      pressedVideoId = "";
      const video = payload?.videos?.find((row) => row.id === id);
      if (video) play(video);
      return;
    }
    const laterBtn = event.target.closest("[data-video-later]");
    if (!laterBtn) return;
    const next = state();
    const id = laterBtn.dataset.videoLater;
    next.later = next.later.includes(id) ? next.later.filter((row) => row !== id) : [...next.later, id];
    save(next);
    render();
  });
  window.addEventListener("shadow:tab", (event) => {
    if (event.detail === "videos" && !payload) load();
  });
}
