import { $, escapeHtml, loadJson, saveJson, toast } from "./core.js";
import { sendTelegramAlert } from "./alerts.js";
import { istDateTimeLabel, istDayKey } from "./ist.js";
import { searchDealsFromInterest } from "./deals.js";

const TIMELINE_KEY = "shadow_timeline_v72";
const INTEREST_KEY = "shadow_interest_v72";
const ME_CFG_KEY = "shadow_me_cfg_v72";
const API_ORIGIN = location.hostname.endsWith("github.io")
  ? "https://shadow-v2-kohl.vercel.app"
  : "";

let watchId = null;

function meConfig() {
  return { timelineOn: false, telegramInterest: true, ...loadJson(ME_CFG_KEY, {}) };
}

function saveMeConfig(patch) {
  const next = { ...meConfig(), ...patch };
  saveJson(ME_CFG_KEY, next);
  return next;
}

function timelineRows() {
  return loadJson(TIMELINE_KEY, []);
}

function interestRows() {
  return loadJson(INTEREST_KEY, []);
}

async function fetchJson(path) {
  const res = await fetch(`${API_ORIGIN}${path}`, { headers: { Accept: "application/json" } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

async function reversePlace(lat, lon) {
  try {
    return await fetchJson(`/api/geo/reverse?lat=${lat}&lon=${lon}`);
  } catch {
    return { displayName: `${lat.toFixed(5)}, ${lon.toFixed(5)}`, city: "" };
  }
}

function renderTimeline() {
  const box = $("#meTimeline");
  if (!box) return;
  const today = istDayKey();
  const rows = timelineRows().filter((row) => row.day === today);
  box.innerHTML = rows.map((row) => `
    <article class="deal-card">
      <div class="deal-top"><span class="deal-store">${escapeHtml(row.city || "Place")}</span></div>
      <h3>${escapeHtml(row.place || "Unknown place")}</h3>
      <div class="muted">Arrived ${escapeHtml(row.arrivedIst || "")}${row.departedIst ? ` · Left ${escapeHtml(row.departedIst)}` : " · Still here"}</div>
      <div class="muted">${row.durationMin != null ? `${row.durationMin} min` : ""} · ${Number(row.lat).toFixed(5)}, ${Number(row.lon).toFixed(5)}</div>
    </article>
  `).join("") || '<p class="muted">No places logged today. Turn on the GPS timeline to record real visits.</p>';
}

function renderInterest() {
  const box = $("#meInterest");
  if (!box) return;
  box.innerHTML = interestRows().map((row) => `
    <article class="deal-card">
      <div class="deal-top"><span class="deal-store">${escapeHtml(row.source || "interest")}</span></div>
      <h3>${escapeHtml(row.query)}</h3>
      <div class="muted">${escapeHtml(row.atIst || "")}</div>
      <p class="muted">${escapeHtml(row.summary || "Live lookup pending.")}</p>
      <div class="action-row">
        <button type="button" class="ghost-btn small" data-interest-search="${escapeHtml(row.query)}">Find deals</button>
      </div>
    </article>
  `).join("") || '<p class="muted">Speak, search, or Share → SHADOW to build your interest feed.</p>';
}

async function recordVisit(lat, lon) {
  const geo = await reversePlace(lat, lon);
  const rows = timelineRows();
  const last = rows[0];
  const now = Date.now();
  const place = geo.displayName || `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
  if (last && !last.departedAt && Math.abs(last.lat - lat) < 0.0015 && Math.abs(last.lon - lon) < 0.0015) {
    last.durationMin = Math.max(1, Math.round((now - last.arrivedAt) / 60000));
    saveJson(TIMELINE_KEY, rows);
    renderTimeline();
    return;
  }
  if (last && !last.departedAt) {
    last.departedAt = now;
    last.departedIst = istDateTimeLabel(new Date(now));
    last.durationMin = Math.max(1, Math.round((now - last.arrivedAt) / 60000));
  }
  rows.unshift({
    id: `plc_${now}`,
    lat,
    lon,
    place,
    city: geo.city || "",
    day: istDayKey(),
    arrivedAt: now,
    arrivedIst: istDateTimeLabel(new Date(now)),
    departedAt: null,
    departedIst: "",
    durationMin: 1
  });
  saveJson(TIMELINE_KEY, rows.slice(0, 200));
  renderTimeline();
}

function startWebTimeline() {
  if (!navigator.geolocation) {
    toast("This browser cannot share GPS.");
    return;
  }
  if (watchId != null) return;
  watchId = navigator.geolocation.watchPosition(
    (pos) => recordVisit(pos.coords.latitude, pos.coords.longitude),
    () => toast("Location permission is needed for the timeline."),
    { enableHighAccuracy: true, maximumAge: 30_000, timeout: 15_000 }
  );
}

function stopWebTimeline() {
  if (watchId != null) navigator.geolocation.clearWatch(watchId);
  watchId = null;
}

async function captureInterest(raw, source) {
  const query = String(raw || "").trim();
  if (query.length < 2) return toast("Say or type something to track.");
  const row = {
    id: `int_${Date.now()}`,
    query,
    source,
    at: Date.now(),
    atIst: istDateTimeLabel(),
    summary: "Fetching live info…"
  };
  const rows = interestRows();
  rows.unshift(row);
  saveJson(INTEREST_KEY, rows.slice(0, 60));
  renderInterest();
  try {
    const data = await fetchJson(`/api/interest/lookup?q=${encodeURIComponent(query)}`);
    row.query = data.query || query;
    row.summary = data.summary || "Live lookup finished.";
    saveJson(INTEREST_KEY, rows.slice(0, 60));
    renderInterest();
    if (meConfig().telegramInterest) {
      const top = data.deals?.items?.[0];
      await sendTelegramAlert(`SHADOW interest\n${row.query}\n${row.summary}${top?.url ? `\n${top.url}` : ""}`);
    }
  } catch (err) {
    row.summary = err.message || "Live lookup failed.";
    saveJson(INTEREST_KEY, rows.slice(0, 60));
    renderInterest();
  }
}

function startVoice() {
  if (window.AndroidBridge?.startSpeechRecognition) {
    window.AndroidBridge.startSpeechRecognition();
    toast("Listening…");
    return;
  }
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    toast("Voice input is not available in this browser.");
    return;
  }
  const rec = new SpeechRec();
  rec.lang = navigator.language || "en-IN";
  rec.onresult = (event) => {
    const text = event.results?.[0]?.[0]?.transcript || "";
    if (text) {
      $("#meQuery").value = text;
      captureInterest(text, "voice");
    }
  };
  rec.onerror = () => toast("Voice input failed.");
  rec.start();
}

function consumeNativeShare() {
  try {
    const raw = window.AndroidBridge?.consumeSharedText?.();
    if (raw) captureInterest(raw, "share");
  } catch { /* browser preview */ }
}

function syncNativeTimeline() {
  try {
    const raw = window.AndroidBridge?.getLocationTimeline?.();
    if (!raw) return;
    const nativeRows = JSON.parse(raw);
    if (!Array.isArray(nativeRows) || !nativeRows.length) return;
    const merged = [...nativeRows, ...timelineRows()];
    const seen = new Set();
    const next = [];
    for (const row of merged) {
      const id = row.id || `${row.lat}_${row.arrivedAt}`;
      if (seen.has(id)) continue;
      seen.add(id);
      next.push(row);
    }
    saveJson(TIMELINE_KEY, next.slice(0, 200));
  } catch { /* ignore */ }
}

export function initMe() {
  if (!$("#tab-me")) return;
  const cfg = meConfig();
  $("#meTimelineToggle")?.classList.toggle("on", Boolean(cfg.timelineOn));
  $("#meTelegramToggle")?.classList.toggle("on", cfg.telegramInterest !== false);

  $("#meSearchForm")?.addEventListener("submit", (event) => {
    event.preventDefault();
    captureInterest($("#meQuery").value, "search");
  });
  $("#btnMeVoice")?.addEventListener("click", startVoice);
  $("#meTimelineToggle")?.addEventListener("click", () => {
    const next = !meConfig().timelineOn;
    saveMeConfig({ timelineOn: next });
    $("#meTimelineToggle").classList.toggle("on", next);
    if (next) {
      if (window.AndroidBridge?.startLocationTimeline) window.AndroidBridge.startLocationTimeline();
      else startWebTimeline();
      toast("GPS timeline ON.");
    } else {
      if (window.AndroidBridge?.stopLocationTimeline) window.AndroidBridge.stopLocationTimeline();
      stopWebTimeline();
      toast("GPS timeline OFF.");
    }
  });
  $("#meTelegramToggle")?.addEventListener("click", () => {
    const next = meConfig().telegramInterest === false;
    saveMeConfig({ telegramInterest: next });
    $("#meTelegramToggle").classList.toggle("on", next);
    toast(next ? "Interest Telegram alerts ON." : "Interest Telegram alerts OFF.");
  });
  $("#tab-me")?.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-interest-search]");
    if (!btn) return;
    document.querySelector('.nav-btn[data-tab="deals"]')?.click();
    searchDealsFromInterest(btn.dataset.interestSearch);
  });

  window.ShadowOnSharedText = (text) => {
    if (window.ShadowCaptureSavedLink?.(text)) return;
    captureInterest(text, "share");
  };
  window.ShadowOnSpeechResult = (text) => {
    if (typeof window.ShadowNoteSpeech === "function") {
      const save = window.ShadowNoteSpeech;
      window.ShadowNoteSpeech = null;
      save(text);
      return;
    }
    if (window.ShadowRouteSpeech?.(text)) return;
    if ($("#meQuery")) $("#meQuery").value = text;
    captureInterest(text, "voice");
  };

  if (cfg.timelineOn) {
    if (window.AndroidBridge?.startLocationTimeline) window.AndroidBridge.startLocationTimeline();
    else startWebTimeline();
  }
  syncNativeTimeline();
  consumeNativeShare();
  renderTimeline();
  renderInterest();
  setInterval(() => {
    syncNativeTimeline();
    renderTimeline();
    consumeNativeShare();
  }, 12_000);
}
