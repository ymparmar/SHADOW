import { $, escapeHtml, haptic, loadJson, playChime, saveJson, toast , apiOrigin } from "./core.js";
import { liveUpdatedLabel, updatedTodayLabel } from "./freshness.js";
import { featuredSaved } from "./saved-library.js";
import { currentlyReading } from "./books.js";
import { mountCoreOrb } from "./core-orb.js";
import {
  BOOT_KEY,
  NEWS_CACHE_KEY,
  OWNER_KEY,
  SOUND_KEY,
  STANDBY_KEY,
  buildBriefing,
  cardOrder,
  daypart,
  ownerName
} from "./presence.js";
import { fetchLivePrices } from "./market.js";
import { istDayKey } from "./ist.js";
import { parseCommand, replyFor } from "./commands.js";
import { addExpense } from "./money.js";
import { currentDigest, openDailyTab, renderRoutine, saveNote, saveReminder } from "./daily.js";
import { addApplication, jobsSummary, openJobs } from "./jobs.js";
import { applyTab, closeMoreSheet, currentTab, syncNavActive, toggleMoreSheet } from "./nav.js";

function switchTab(tab) {
  applyTab(tab);
  window.dispatchEvent(new CustomEvent("shadow:tab", { detail: tab }));
}

const TOPIC_KEY = "shadow_news_topics_v77";
const API_ORIGIN = apiOrigin();
const TOPICS = ["india", "tech", "business", "sports", "cricket", "science", "health", "entertainment"];

let newsPayload = null;
const NEWS_FRESH_MS = 48 * 60 * 60 * 1000;

function keepFreshNews(payload) {
  if (!payload) return payload;
  const items = (payload.items || [])
    .filter((item) => {
      const published = Date.parse(item?.publishedAt || "");
      return Number.isFinite(published) && Date.now() - published <= NEWS_FRESH_MS;
    })
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
  return {
    ...payload,
    items,
    ok: items.length > 0,
    note: items.length ? payload.note : "No fresh headlines right now."
  };
}
let calendarPayload = null;

function topics() {
  const saved = loadJson(TOPIC_KEY, ["india", "tech"]);
  return Array.isArray(saved) && saved.length ? saved : ["india"];
}

function calendarSnapshot() {
  try {
    const raw = window.AndroidBridge?.getCalendarEvents?.();
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function moneyToday() {
  const cashText = $("#pulseCash")?.textContent || "₹0";
  const pnlText = $("#pulsePnl")?.textContent || "—";
  return {
    cash: cashText === "No spend" ? "₹0" : cashText,
    pnl: pnlText === "Flat" ? "+0.00" : pnlText
  };
}

function learnSnapshot() {
  const native = (() => {
    try {
      const raw = window.AndroidBridge?.getLearnSnapshot?.();
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  })();
  return native?.generatedAt ? native : loadJson("shadow_learn_snapshot_v79", null);
}

function currentBriefing() {
  return buildBriefing({
    name: ownerName(localStorage.getItem(OWNER_KEY)),
    pulse: moneyToday(),
    bills: loadJson("shadow_smart_bills_v75", []).filter((bill) => !bill.handled),
    learn: learnSnapshot(),
    news: keepFreshNews(newsPayload || loadJson(NEWS_CACHE_KEY, null)),
    calendar: calendarPayload || calendarSnapshot(),
    hasBridge: Boolean(window.AndroidBridge),
    digest: currentDigest()
  });
}

let todayReplyTimer = 0;

function ttsEnabled() {
  return document.querySelector("#btnTts")?.getAttribute("aria-pressed") === "true";
}

function showTodayReply(text) {
  const card = $("#todayReply");
  const body = $("#todayReplyText");
  if (!card || !body || !text) return;
  body.textContent = text;
  card.hidden = false;
  const panel = $("#tab-today");
  if (panel) panel.scrollTop = card.offsetTop - 12;
  clearTimeout(todayReplyTimer);
  todayReplyTimer = setTimeout(() => { card.hidden = true; }, 12000);
  if (ttsEnabled()) speakBriefing(text);
}

function speakBriefing(text) {
  if (window.AndroidBridge?.listenSpeak) {
    window.AndroidBridge.listenSpeak(text, "1", "");
    return;
  }
  if (!window.speechSynthesis) {
    toast("Speech is not available here.");
    return;
  }
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.rate = 1;
  utter.onstart = () => orb?.setState("speaking");
  utter.onend = () => orb?.setState("idle");
  utter.onerror = () => orb?.setState("idle");
  window.speechSynthesis.speak(utter);
}

function uiSound() {
  if (localStorage.getItem(SOUND_KEY) !== "on") return;
  playChime("success");
}

let orb = null;
let coreListening = false;

function billsDue() {
  const rows = loadJson("shadow_smart_bills_v75", []).filter((bill) => !bill.handled);
  return rows.slice(0, 3);
}

function cardHtml(id, data) {
  return `
    <button type="button" class="bento-card ${id === "money" || id === "news" ? "wide" : ""}" data-jump-tab="${id === "bills" ? "alerts" : id}">
      <small>${escapeHtml(data.kicker)}</small>
      <strong>${escapeHtml(data.title)}</strong>
      <span>${escapeHtml(data.detail)}</span>
    </button>
  `;
}

export function renderToday() {
  const grid = $("#todayBento");
  if (!grid) return;
  document.documentElement.setAttribute("data-daypart", daypart());
  const briefing = currentBriefing();
  const greet = $("#coreGreeting");
  const line = $("#coreBriefing");
  if (greet) greet.textContent = briefing.greeting;
  if (line) line.textContent = briefing.lines.slice(1, 4).join(" ");
  const hud = $("#hudLine");
  if (hud && !hud.dataset.locked) hud.textContent = briefing.lines[1];
  try {
    window.AndroidBridge?.syncPresence?.(JSON.stringify({
      line: briefing.lines[1] || briefing.greeting,
      greeting: briefing.greeting
    }));
  } catch { /* browser preview */ }

  const { cash, pnl } = moneyToday();
  const bills = billsDue();
  const events = (calendarPayload?.events || []).filter((event) => {
    const begin = Number(event.begin);
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    return begin >= start.getTime() && begin < start.getTime() + 86400000;
  });
  const saved = featuredSaved();
  const reading = currentlyReading();
  const headline = keepFreshNews(newsPayload || loadJson(NEWS_CACHE_KEY, null))?.items?.[0];
  const cards = {
    money: {
      kicker: "AAJ KA PAISA",
      title: cash === "₹0" ? "No spend" : cash,
      detail: pnl === "+0.00" || pnl === "0.00" || pnl === "Flat" ? "No trade result today" : `Trade P&L ${pnl}`
    },
    bills: {
      kicker: "BILLS",
      title: bills.length ? bills[0].service : "None due",
      detail: bills.length ? `${bills.length} on watchlist` : "Watchlist empty"
    },
    calendar: {
      kicker: "CALENDAR",
      title: !window.AndroidBridge ? "Needs Android" : events.length ? events[0].title : "No events today",
      detail: !window.AndroidBridge ? "Calendar stays on the phone" : calendarPayload?.hasPermission ? `${events.length} today` : "Phone calendar permission"
    },
    news: {
      kicker: "TOP NEWS",
      title: headline ? headline.title : "No fresh headlines right now",
      detail: newsPayload?.fetchedAt ? liveUpdatedLabel(newsPayload.fetchedAt) : "Waiting for the live digest"
    },
    learn: {
      kicker: "CURRENTLY READING",
      title: reading ? reading.title : "No book open",
      detail: reading ? reading.author : "Open Books"
    },
    saved: {
      kicker: "SAVED REEL",
      title: saved ? (saved.author || saved.kind) : "Library empty",
      detail: saved ? "Open library" : "Share from Instagram"
    }
  };
  grid.innerHTML = cardOrder().map((id) => cardHtml(id, cards[id])).join("");
  renderRoutine();
}

function renderNews() {
  const box = $("#newsDigestList");
  const meta = $("#newsDigestMeta");
  if (!box || !meta) return;
  if (!newsPayload) {
    meta.textContent = "Fetching live news…";
    return;
  }
  const freshNews = keepFreshNews(newsPayload);
  meta.textContent = freshNews.ok
    ? `${updatedTodayLabel(freshNews.fetchedAt)} · ${freshNews.items.length} headlines`
    : (freshNews.note || "No fresh headlines right now.");
  box.innerHTML = (freshNews.items || []).map((item) => `
    <a class="news-card" href="${escapeHtml(item.url)}" target="_blank" rel="noopener">
      <small>${escapeHtml(item.source)} · ${escapeHtml(item.topic)}${item.publishedAt ? ` · ${escapeHtml(new Date(item.publishedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }))}` : ""}</small>
      <strong>${escapeHtml(item.title)}</strong>
    </a>
  `).join("") || `<div class="empty-state"><strong>No fresh headlines right now.</strong><p>SHADOW does not show old or placeholder headlines. Refresh to check the live feeds again.</p></div>`;
}

function renderCalendar() {
  const box = $("#calendarList");
  const meta = $("#calendarMeta");
  if (!box || !meta) return;
  calendarPayload = calendarSnapshot();
  if (!window.AndroidBridge) {
    meta.textContent = "Calendar phone ke Android APK se aata hai.";
    box.innerHTML = `<div class="empty-state"><strong>Browser calendar nahi padh sakta.</strong><p>SHADOW Android app mein Calendar permission do, phir aaj aur agle 7 din ke real events yahan dikhenge.</p></div>`;
    return;
  }
  if (!calendarPayload?.hasPermission) {
    meta.textContent = "Calendar permission off";
    box.innerHTML = `<div class="empty-state"><strong>Calendar permission chahiye.</strong><p>Events phone par rehte hain. SHADOW unhe server par nahi bhejta.</p><button type="button" class="primary-btn" id="btnGrantCalendar">Allow calendar</button></div>`;
    $("#btnGrantCalendar")?.addEventListener("click", () => {
      window.AndroidBridge?.requestCalendarPermission?.();
      toast("Calendar permission allow karo.");
    });
    return;
  }
  const events = calendarPayload.events || [];
  meta.textContent = `${liveUpdatedLabel(new Date(calendarPayload.fetchedAt || Date.now()).toISOString())} · ${events.length} events`;
  box.innerHTML = events.map((event) => `
    <article class="news-card">
      <small>${event.allDay ? "All day" : new Date(event.begin).toLocaleString()}</small>
      <strong>${escapeHtml(event.title)}</strong>
      <span class="muted">${escapeHtml(event.location || "")}</span>
    </article>
  `).join("") || `<div class="empty-state"><strong>Agle 7 din mein koi event nahi.</strong><p>Phone calendar se live padha gaya. Sample meetings nahi dikhayi gayi.</p></div>`;
}

async function loadNews({ refresh = false } = {}) {
  const params = new URLSearchParams({ topics: topics().join(","), limit: "24" });
  if (refresh) params.set("refresh", "1");
  const meta = $("#newsDigestMeta");
  if (meta) meta.textContent = refresh ? "Refreshing live news…" : "Fetching live news…";
  try {
    const res = await fetch(`${API_ORIGIN}/api/news/digest?${params}`, { headers: { Accept: "application/json" } });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    newsPayload = keepFreshNews(data);
    if (newsPayload?.items) saveJson(NEWS_CACHE_KEY, newsPayload);
  } catch (err) {
    newsPayload = keepFreshNews(loadJson(NEWS_CACHE_KEY, null)) || { ok: false, items: [], note: err.message || "No fresh headlines right now.", fetchedAt: new Date().toISOString() };
  }
  renderNews();
  renderToday();
}

function renderTopicChips() {
  const box = $("#newsTopicChips");
  if (!box) return;
  const selected = new Set(topics());
  box.innerHTML = TOPICS.map((topic) => `<button type="button" class="chip ${selected.has(topic) ? "active" : ""}" data-news-topic="${topic}">${topic}</button>`).join("");
}

export async function runTodayCommand(raw) {
  const result = await runCommand(raw);
  const reply = result?.reply || (result?.handled ? "" : "SHADOW could not answer that yet.");
  if (reply) showTodayReply(reply);
  return result;
}

export async function runCommand(raw, { fromChat = false } = {}) {
  const q = String(raw || "").trim();
  if (!q) return { handled: false, reply: "" };
  const input = $("#commandInput");
  if (input) input.value = "";
  let parsed = parseCommand(q);
  if (parsed.intent === "unknown") {
    parsed = await fallbackIntent(q) || parsed;
  }
  const reply = replyFor(parsed);
  if (parsed.intent === "reminder") {
    if (!parsed.at) {
      toast(reply);
      return { handled: true, reply };
    }
    saveReminder({ title: parsed.title, at: parsed.at, repeat: parsed.repeat });
    if (!fromChat) openDailyTab("reminders");
    toast(reply);
    speakBriefing(reply);
    return { handled: true, reply };
  }
  if (parsed.intent === "expense") {
    addExpense(parsed.amount, parsed.category);
    if (!fromChat) switchTab("money");
    toast(reply);
    speakBriefing(reply);
    return { handled: true, reply };
  }
  if (parsed.intent === "note") {
    saveNote(parsed.body);
    if (!fromChat) openDailyTab("notes");
    toast(reply);
    speakBriefing(reply);
    return { handled: true, reply };
  }
  if (parsed.intent === "jobs" || parsed.intent === "jobs-list" || parsed.intent === "jobs-add") {
    if (parsed.intent === "jobs-add") addApplication({ company: parsed.company, role: parsed.role });
    if (!fromChat) openJobs();
    const replyText = parsed.intent === "jobs-list" ? jobsSummary() : (replyFor(parsed) || jobsSummary());
    toast(replyText);
    return { handled: true, reply: replyText };
  }
  if (parsed.intent === "digest") {
    if (!fromChat) openDailyTab("important");
    const summary = currentDigest().summary;
    toast(summary);
    return { handled: true, reply: summary };
  }
  if (parsed.intent === "btc") {
    let text = "BTC price is unavailable right now.";
    try {
      const prices = await fetchLivePrices();
      const btc = prices?.coins?.find((coin) => coin.symbol === "BTCUSDT" || coin.id === "BTCUSDT");
      const price = Number(btc?.priceUsd || btc?.usd || 0);
      if (price > 0) text = `BTC is $${Math.round(price).toLocaleString("en-US")}.`;
    } catch { /* live price unavailable */ }
    toast(text);
    speakBriefing(text);
    if (!fromChat) switchTab("trade");
    return { handled: true, reply: text };
  }
  if (parsed.intent === "news") {
    switchTab("news");
    return { handled: true, reply: reply || "Opening today's news." };
  }
  if (parsed.intent === "bills" || parsed.intent === "recharge") {
    $("#btnSmartAlerts")?.click();
    if (parsed.intent === "recharge") document.querySelector('[data-alert-tab="recharge"]')?.click();
    return { handled: true, reply: reply || "Opening that screen." };
  }
  if (parsed.intent === "games") {
    switchTab("games");
    return { handled: true, reply: reply || "Opening games." };
  }
  if (parsed.intent === "books") {
    switchTab("books");
    return { handled: true, reply: reply || "Opening books." };
  }
  if (parsed.intent === "weather") {
    renderRoutine();
    const { loadWeather } = await import("./daily.js");
    await loadWeather();
    const weather = $("#weatherLine")?.textContent || "Weather needs location permission.";
    toast(weather);
    return { handled: true, reply: weather };
  }
  if (parsed.intent === "notes") {
    openDailyTab("notes");
    return { handled: true, reply: "Opening notes." };
  }
  if (parsed.intent === "reminders") {
    openDailyTab("reminders");
    return { handled: true, reply: "Opening reminders." };
  }
  if (parsed.intent === "saved") {
    switchTab("saved");
    return { handled: true, reply: "Opening saved." };
  }
  if (parsed.intent === "calendar") {
    switchTab("calendar");
    return { handled: true, reply: "Opening calendar." };
  }
  if (parsed.intent === "trade") {
    switchTab("trade");
    return { handled: true, reply: "Opening trade." };
  }
  if (parsed.intent === "pi-life") {
    const { lifeReply } = await import("./pi-lifeos.js");
    return { handled: true, reply: lifeReply(q) || "Is sawal ke liye recorded P.I. data abhi nahi hai." };
  }
  if (parsed.intent === "pi-analysis") {
    const { openPiSegment, analysisReply } = await import("./pi.js");
    openPiSegment("analysis");
    return { handled: true, reply: analysisReply(q) };
  }
  if (parsed.intent === "jobs" || parsed.intent === "jobs-list" || parsed.intent === "jobs-add") {
    if (parsed.intent === "jobs-add") addApplication({ company: parsed.company, role: parsed.role });
    return { handled: true, reply: parsed.intent === "jobs-list" ? jobsSummary() : (replyFor(parsed) || jobsSummary()) };
  }
  if (parsed.intent === "digest") {
    return { handled: true, reply: currentDigest().summary };
  }
  if (fromChat) return { handled: false, reply: "" };
  switchTab("chat");
  const chat = $("#chatInput");
  if (chat) {
    chat.value = q;
    chat.dispatchEvent(new Event("input"));
  }
  return { handled: false, reply: "" };
}

async function fallbackIntent(text) {
  try {
    const origin = apiOrigin();
    const res = await fetch(`${origin}/api/command/intent`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text })
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data?.intent && data.intent !== "unknown" ? data : null;
  } catch {
    return null;
  }
}

let micStream = null;
let micRaf = 0;

async function watchMic() {
  if (!navigator.mediaDevices?.getUserMedia) return;
  try {
    micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const source = ctx.createMediaStreamSource(micStream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    source.connect(analyser);
    const data = new Uint8Array(analyser.frequencyBinCount);
    const tick = () => {
      if (!coreListening) return;
      analyser.getByteTimeDomainData(data);
      let sum = 0;
      for (const sample of data) sum += Math.abs(sample - 128);
      orb?.setAmplitude(Math.min(1, sum / data.length / 28));
      micRaf = requestAnimationFrame(tick);
    };
    tick();
  } catch {
    orb?.setAmplitude(0.25);
  }
}

function stopMic() {
  cancelAnimationFrame(micRaf);
  micStream?.getTracks?.().forEach((track) => track.stop());
  micStream = null;
  orb?.setAmplitude(0);
}

function startCoreListen() {
  coreListening = true;
  orb?.setState("listening");
  haptic(24);
  uiSound();
  $("#shadowCore")?.classList.add("listening");
  watchMic();
  if (window.AndroidBridge?.startSpeechRecognition) {
    window.AndroidBridge.startSpeechRecognition();
    return;
  }
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    coreListening = false;
    orb?.setState("idle");
    stopMic();
    toast("Voice input is not available in this browser.");
    return;
  }
  const rec = new SpeechRec();
  rec.lang = navigator.language || "en-IN";
  rec.onresult = (event) => {
    const text = event.results?.[0]?.[0]?.transcript || "";
    if (text) runTodayCommand(text);
  };
  rec.onend = () => {
    coreListening = false;
    orb?.setState("idle");
    stopMic();
    $("#shadowCore")?.classList.remove("listening");
  };
  rec.start();
}

function stopCoreListen() {
  coreListening = false;
  orb?.setState("thinking");
  stopMic();
  $("#shadowCore")?.classList.remove("listening");
  window.setTimeout(() => orb?.setState("idle"), 700);
}

function hideBootWake() {
  const wake = $("#bootWake");
  if (!wake) return;
  wake.setAttribute("hidden", "");
  wake.style.pointerEvents = "none";
  document.documentElement.classList.remove("boot-pending");
}

function runBootWake() {
  const wake = $("#bootWake");
  if (!wake) return;
  const today = istDayKey();
  hideBootWake();
  if (localStorage.getItem(BOOT_KEY) === today) return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) {
    localStorage.setItem(BOOT_KEY, today);
    return;
  }
  wake.style.pointerEvents = "auto";
  wake.removeAttribute("hidden");
  const finish = () => {
    hideBootWake();
    localStorage.setItem(BOOT_KEY, today);
  };
  wake.addEventListener("click", finish, { once: true });
  window.setTimeout(finish, 1500);
  window.setTimeout(finish, 2200);
}

async function refreshHud() {
  const hud = $("#hudLine");
  if (!hud) return;
  orb?.setState("thinking");
  const bits = [];
  try {
    const prices = await fetchLivePrices();
    const btc = prices?.coins?.find((coin) => coin.symbol === "BTCUSDT" || coin.id === "BTCUSDT");
    const price = Number(btc?.priceUsd || btc?.usd || 0);
    if (price > 0) bits.push(`BTC $${Math.round(price).toLocaleString("en-US")}`);
  } catch {
    bits.push("BTC price unavailable");
  }
  const now = Date.now();
  const event = (calendarPayload?.events || [])
    .filter((row) => row?.title && Number(row.begin) >= now - 60_000)
    .sort((a, b) => Number(a.begin) - Number(b.begin))[0];
  if (event?.title) bits.push(event.title);
  let battery = "";
  try {
    const native = window.AndroidBridge?.getDeviceSignals?.();
    if (native) {
      const parsed = JSON.parse(native);
      if (Number.isFinite(parsed.battery)) battery = `${parsed.battery}%`;
      bits.push(parsed.online === false ? "Offline" : "Online");
    }
  } catch { /* browser */ }
  if (!battery && navigator.getBattery) {
    try {
      const info = await navigator.getBattery();
      battery = `${Math.round(info.level * 100)}%`;
    } catch { /* unsupported */ }
  }
  if (battery) bits.push(`Battery ${battery}`);
  if (!window.AndroidBridge?.getDeviceSignals) bits.push(navigator.onLine ? "Online" : "Offline");
  hud.textContent = bits.join("  ·  ");
  hud.dataset.locked = "1";
  orb?.setState("idle");
}

function bindParallax() {
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return;
  const stage = $("#coreStage");
  if (!stage) return;
  window.addEventListener("deviceorientation", (event) => {
    const x = Math.max(-12, Math.min(12, Number(event.gamma) || 0));
    const y = Math.max(-12, Math.min(12, Number(event.beta) || 0));
    stage.style.setProperty("--tilt-x", `${x * 0.4}px`);
    stage.style.setProperty("--tilt-y", `${y * 0.25}px`);
  });
}

export function initToday() {
  newsPayload = keepFreshNews(loadJson(NEWS_CACHE_KEY, null));
  renderTopicChips();
  renderCalendar();
  renderToday();
  loadNews();
  fetch(`${API_ORIGIN}/api/learn/snapshot`).then((res) => res.json()).then((data) => {
    if (!data?.generatedAt) return;
    saveJson("shadow_learn_snapshot_v79", data);
    renderToday();
  }).catch(() => {});
  orb = mountCoreOrb($("#coreCanvas"));
  const core = $("#shadowCore");
  let holdTimer = 0;
  let holdStarted = false;
  core?.addEventListener("pointerdown", () => {
    holdStarted = false;
    holdTimer = window.setTimeout(() => {
      holdStarted = true;
      startCoreListen();
    }, 280);
  });
  const endHold = () => window.clearTimeout(holdTimer);
  core?.addEventListener("pointerup", () => {
    endHold();
    if (!holdStarted && !coreListening) import("./pi.js").then((mod) => mod.openPi());
    holdStarted = false;
  });
  core?.addEventListener("pointerleave", endHold);
  core?.addEventListener("pointercancel", endHold);
  $("#btnHearBriefing")?.addEventListener("click", () => {
    haptic(18);
    uiSound();
    orb?.setState("speaking");
    speakBriefing(currentBriefing().spoken);
    if (window.AndroidBridge?.listenSpeak) {
      window.setTimeout(() => orb?.setState("idle"), Math.min(12000, currentBriefing().spoken.length * 55));
    }
  });
  runBootWake();
  refreshHud();
  bindParallax();
  document.body.classList.add("today-open");
  window.addEventListener("shadow:tab", (event) => {
    document.body.classList.toggle("today-open", event.detail === "today");
    hideBootWake();
  });
  window.ShadowRouteSpeech = (text) => {
    if (!coreListening) return false;
    stopCoreListen();
    runTodayCommand(text);
    return true;
  };
  const ownerInput = $("#ownerNameInput");
  if (ownerInput) {
    ownerInput.value = ownerName(localStorage.getItem(OWNER_KEY));
    ownerInput.addEventListener("change", () => {
      localStorage.setItem(OWNER_KEY, ownerName(ownerInput.value));
      renderToday();
    });
  }
  const soundToggle = $("#btnUiSound");
  if (soundToggle) {
    const syncSound = () => soundToggle.setAttribute("aria-pressed", localStorage.getItem(SOUND_KEY) === "on" ? "true" : "false");
    syncSound();
    soundToggle.addEventListener("click", () => {
      localStorage.setItem(SOUND_KEY, localStorage.getItem(SOUND_KEY) === "on" ? "off" : "on");
      syncSound();
    });
  }
  const standbyToggle = $("#btnStandby");
  if (standbyToggle) {
    const syncStandby = () => standbyToggle.setAttribute("aria-pressed", localStorage.getItem(STANDBY_KEY) === "on" ? "true" : "false");
    syncStandby();
    standbyToggle.addEventListener("click", () => {
      localStorage.setItem(STANDBY_KEY, localStorage.getItem(STANDBY_KEY) === "on" ? "off" : "on");
      syncStandby();
    });
  }
  let idleTimer = 0;
  const armStandby = () => {
    window.clearTimeout(idleTimer);
    $("#standbyScreen")?.setAttribute("hidden", "");
    if (localStorage.getItem(STANDBY_KEY) !== "on") return;
    idleTimer = window.setTimeout(() => {
      const screen = $("#standbyScreen");
      if (!screen) return;
      $("#standbyLine").textContent = currentBriefing().lines[1] || currentBriefing().greeting;
      screen.removeAttribute("hidden");
    }, 90000);
  };
  ["pointerdown", "keydown"].forEach((name) => window.addEventListener(name, armStandby));
  $("#standbyScreen")?.addEventListener("click", armStandby);
  armStandby();
  window.ShadowStandby = { arm: armStandby };
  $("#btnNewsRefresh")?.addEventListener("click", () => loadNews({ refresh: true }));
  $("#btnCalendarRefresh")?.addEventListener("click", () => {
    renderCalendar();
    renderToday();
  });
  $("#newsTopicChips")?.addEventListener("click", (event) => {
    const chip = event.target.closest("[data-news-topic]");
    if (!chip) return;
    const next = new Set(topics());
    if (next.has(chip.dataset.newsTopic)) next.delete(chip.dataset.newsTopic);
    else next.add(chip.dataset.newsTopic);
    saveJson(TOPIC_KEY, [...next]);
    renderTopicChips();
    loadNews({ refresh: true });
  });
  $("#todayBento")?.addEventListener("click", (event) => {
    const card = event.target.closest("[data-jump-tab]");
    if (!card) return;
    haptic(16);
    card.classList.add("card-open");
    window.setTimeout(() => {
      card.classList.remove("card-open");
      if (card.dataset.jumpTab === "alerts") $("#btnSmartAlerts")?.click();
      else switchTab(card.dataset.jumpTab);
    }, window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ? 0 : 180);
  });
  $("#commandForm")?.addEventListener("submit", (event) => {
    event.preventDefault();
    runTodayCommand($("#commandInput")?.value);
  });
  $("#btnTodayReplyClose")?.addEventListener("click", () => {
    const card = $("#todayReply");
    if (card) card.hidden = true;
    clearTimeout(todayReplyTimer);
  });
  $("#btnMoreNav")?.addEventListener("click", () => {
    toggleMoreSheet();
  });
  $("#btnMoreClose")?.addEventListener("click", () => {
    closeMoreSheet();
    syncNavActive(currentTab());
  });
  $("#moreSheet")?.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-more-tab]");
    if (!btn) return;
    closeMoreSheet();
    switchTab(btn.dataset.moreTab);
  });
  window.addEventListener("shadow:tab", (event) => {
    if (event.detail === "today") {
      renderCalendar();
      renderToday();
      if (!newsPayload) loadNews();
    }
    if (event.detail === "news") loadNews();
    if (event.detail === "calendar") renderCalendar();
  });
}
