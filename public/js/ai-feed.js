import { $, $$, escapeHtml, loadJson, saveJson, toast } from "./core.js";
import { sendTelegramAlert, getAlertConfig } from "./alerts.js";

const SAVED_KEY = "shadow_ai_feed_saved_v74";
const CFG_KEY = "shadow_ai_feed_cfg_v74";
const SEEN_KEY = "shadow_ai_feed_seen_v74";
const API_ORIGIN = location.hostname.endsWith("github.io")
  ? "https://shadow-v2-kohl.vercel.app"
  : "";

let category = "all";
let query = "";
let lastPayload = null;
let searchTimer = null;
let loading = false;

function feedConfig() {
  return { telegramBreaking: false, ...loadJson(CFG_KEY, {}) };
}

function saveFeedConfig(patch) {
  const next = { ...feedConfig(), ...patch };
  saveJson(CFG_KEY, next);
  return next;
}

function savedItems() {
  return loadJson(SAVED_KEY, []);
}

function saveItems(rows) {
  saveJson(SAVED_KEY, rows.slice(0, 60));
}

function isSaved(id) {
  return savedItems().some((row) => row.id === id);
}

function relativeTime(iso) {
  const ms = Date.parse(iso || "");
  if (!Number.isFinite(ms)) return "Live";
  const delta = Math.max(0, Date.now() - ms);
  const mins = Math.round(delta / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return `${days}d ago`;
}

function categoryLabel(value) {
  return {
    breaking: "Breaking",
    tips: "Tips",
    models: "Models",
    tools: "Tools"
  }[value] || "Update";
}

async function fetchFeed({ refresh = false } = {}) {
  const params = new URLSearchParams({
    category: category === "saved" ? "all" : category,
    limit: "40"
  });
  if (query) params.set("q", query);
  if (refresh) params.set("refresh", "1");
  const res = await fetch(`${API_ORIGIN}/api/ai/feed?${params}`, { headers: { Accept: "application/json" } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

function highlightCard(item) {
  return `
    <button type="button" class="ai-highlight" data-ai-open="${escapeHtml(item.url)}">
      <span class="ai-source">${escapeHtml(item.sourceIcon || "AI")} · ${escapeHtml(item.source)}</span>
      <strong>${escapeHtml(item.title)}</strong>
      <small>${escapeHtml(relativeTime(item.publishedAt))} · ${escapeHtml(categoryLabel(item.category))}</small>
    </button>
  `;
}

function feedCard(item) {
  const saved = isSaved(item.id);
  return `
    <article class="ai-card ${item.isHot ? "hot" : ""} ${item.category}" data-ai-id="${escapeHtml(item.id)}">
      <div class="ai-card-top">
        <span class="ai-badge">${escapeHtml(item.sourceIcon || "AI")}</span>
        <span class="ai-source-name">${escapeHtml(item.source)}</span>
        <span class="ai-cat ${escapeHtml(item.category)}">${escapeHtml(categoryLabel(item.category))}</span>
        ${item.isHot ? `<span class="ai-hot">Must-read</span>` : ""}
        <time>${escapeHtml(relativeTime(item.publishedAt))}</time>
      </div>
      <h3>${escapeHtml(item.title)}</h3>
      <p>${escapeHtml(item.summary || "Open the original source for the full update.")}</p>
      <div class="action-row">
        <a class="primary-btn small" href="${escapeHtml(item.url)}" target="_blank" rel="noopener">Read</a>
        <button type="button" class="ghost-btn small" data-ai-save="${escapeHtml(item.id)}">${saved ? "Saved" : "Save"}</button>
        <button type="button" class="ghost-btn small" data-ai-tg="${escapeHtml(item.id)}">Telegram</button>
      </div>
    </article>
  `;
}

function currentItems() {
  if (category === "saved") {
    const q = query.trim().toLowerCase();
    return savedItems().filter((item) => {
      if (!q) return true;
      return `${item.title} ${item.summary} ${item.source}`.toLowerCase().includes(q);
    });
  }
  return lastPayload?.items || [];
}

function renderHighlights(items) {
  const box = $("#aiHighlights");
  if (!box) return;
  const rows = (items || []).slice(0, 3);
  box.innerHTML = rows.length
    ? rows.map(highlightCard).join("")
    : `<p class="muted">Must-read highlights appear when live sources return updates.</p>`;
}

function renderList() {
  const box = $("#aiFeedList");
  if (!box) return;
  const items = currentItems();
  box.innerHTML = items.map(feedCard).join("")
    || `<p class="muted">${category === "saved" ? "No saved AI updates yet. Tap Save on a live card." : "No live AI updates matched this filter."}</p>`;
}

function renderStatus(payload, error) {
  const pill = $("#aiFeedStatus");
  if (!pill) return;
  if (error) {
    pill.textContent = "Feed unavailable";
    pill.classList.add("warn");
    return;
  }
  pill.classList.remove("warn");
  const count = payload?.items?.length || 0;
  const sources = payload?.sourcesActive || 0;
  pill.textContent = `Live · ${count} updates · ${sources} sources`;
}

function findItem(id) {
  return [...(lastPayload?.items || []), ...(lastPayload?.highlights || []), ...savedItems()]
    .find((item) => item.id === id);
}

function toggleSave(id) {
  const item = findItem(id);
  if (!item) return;
  const rows = savedItems();
  const exists = rows.some((row) => row.id === id);
  saveItems(exists ? rows.filter((row) => row.id !== id) : [{ ...item, savedAt: Date.now() }, ...rows]);
  toast(exists ? "Removed from saved AI updates." : "Saved to AI Feed.");
  renderList();
}

async function sendItemToTelegram(item) {
  const cfg = getAlertConfig();
  if (!cfg.telegramToken || !cfg.telegramChatId) {
    toast("Add Telegram in Profile to send AI updates.");
    return { ok: false, skipped: true };
  }
  const text = [
    "SHADOW AI Feed",
    `${item.source} · ${categoryLabel(item.category)}`,
    item.title,
    item.summary || "",
    item.url
  ].filter(Boolean).join("\n");
  const result = await sendTelegramAlert(text);
  toast(result.ok ? "AI update sent to Telegram." : (result.reason || "Could not send Telegram update."));
  return result;
}

async function maybeBreakingAlerts(payload) {
  if (!feedConfig().telegramBreaking) return;
  const cfg = getAlertConfig();
  if (!cfg.telegramToken || !cfg.telegramChatId) return;
  const seen = new Set(loadJson(SEEN_KEY, []));
  const fresh = (payload.items || []).filter((item) => item.isHot && item.category === "breaking" && !seen.has(item.id));
  for (const item of fresh.slice(0, 3)) {
    const result = await sendItemToTelegram(item);
    if (result.ok) seen.add(item.id);
  }
  saveJson(SEEN_KEY, [...seen].slice(-120));
}

async function loadFeed({ refresh = false } = {}) {
  if (loading) return;
  loading = true;
  const meta = $("#aiFeedMeta");
  if (meta) meta.textContent = refresh ? "Refreshing live AI sources…" : "Fetching live AI updates…";
  try {
    const payload = await fetchFeed({ refresh });
    lastPayload = payload;
    renderHighlights(payload.highlights || []);
    renderStatus(payload);
    if (meta) {
      meta.textContent = payload.cached
        ? `Cached live feed · ${payload.sourcesActive} sources · ${new Date(payload.fetchedAt).toLocaleTimeString()}`
        : `Live from ${payload.sourcesActive} sources · ${new Date(payload.fetchedAt).toLocaleTimeString()}`;
    }
    renderList();
    await maybeBreakingAlerts(payload);
  } catch (err) {
    renderStatus(null, err);
    if (meta) meta.textContent = err.message || "Live AI feed unavailable.";
    if ($("#aiFeedList")) {
      $("#aiFeedList").innerHTML = `<p class="muted">Could not load live AI updates. No placeholder stories are shown.</p>`;
    }
  } finally {
    loading = false;
  }
}

export function initAiFeed() {
  const panel = $("#tab-ai");
  if (!panel) return;

  $("#aiFeedCats")?.addEventListener("click", (event) => {
    const chip = event.target.closest("[data-ai-cat]");
    if (!chip) return;
    category = chip.dataset.aiCat;
    $$("[data-ai-cat]").forEach((btn) => btn.classList.toggle("active", btn === chip));
    if (category === "saved") renderList();
    else loadFeed();
  });

  $("#aiFeedSearch")?.addEventListener("input", (event) => {
    query = String(event.target.value || "").trim();
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      if (category === "saved") renderList();
      else loadFeed();
    }, 280);
  });

  $("#btnAiRefresh")?.addEventListener("click", () => loadFeed({ refresh: true }));

  $("#aiTelegramToggle")?.addEventListener("click", () => {
    const next = !feedConfig().telegramBreaking;
    saveFeedConfig({ telegramBreaking: next });
    $("#aiTelegramToggle").classList.toggle("on", next);
    $("#aiTelegramToggle").setAttribute("aria-pressed", String(next));
    toast(next ? "Breaking AI Telegram alerts ON." : "Breaking AI Telegram alerts OFF.");
    if (next && lastPayload) maybeBreakingAlerts(lastPayload);
  });

  panel.addEventListener("click", (event) => {
    const open = event.target.closest("[data-ai-open]");
    if (open) window.open(open.dataset.aiOpen, "_blank", "noopener");
    const save = event.target.closest("[data-ai-save]");
    if (save) toggleSave(save.dataset.aiSave);
    const tg = event.target.closest("[data-ai-tg]");
    if (tg) {
      const item = findItem(tg.dataset.aiTg);
      if (item) sendItemToTelegram(item);
    }
  });

  const toggle = $("#aiTelegramToggle");
  if (toggle) {
    toggle.classList.toggle("on", Boolean(feedConfig().telegramBreaking));
    toggle.setAttribute("aria-pressed", String(Boolean(feedConfig().telegramBreaking)));
  }

  document.querySelector('.nav-btn[data-tab="ai"]')?.addEventListener("click", () => {
    if (!lastPayload) loadFeed();
  });

  loadFeed();
}
