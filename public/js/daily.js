import { $, escapeHtml, loadJson, saveJson, toast } from "./core.js";
import { buildDigest, classifyNotice } from "./notice-intel.js";

const REMINDER_KEY = "shadow_timed_reminders_v83";
const NOTE_KEY = "shadow_notes_v83";
const INBOX_KEY = "shadow_important_local_v83";
const DIGEST_KEY = "shadow_digest_cfg_v83";

function switchTab(tab) {
  document.querySelector(`.nav-btn[data-tab="${tab}"]`)?.click();
  if (!document.querySelector(`.nav-btn[data-tab="${tab}"]`)) {
    document.querySelectorAll(".tab-panel").forEach((panel) => panel.classList.toggle("active", panel.dataset.tab === tab));
    document.querySelector("#btnMoreNav")?.classList.add("active");
    window.dispatchEvent(new CustomEvent("shadow:tab", { detail: tab }));
  }
}

export function listReminders() {
  const local = loadJson(REMINDER_KEY, []);
  try {
    const native = window.AndroidBridge?.getTimedReminders?.();
    const rows = native ? JSON.parse(native) : [];
    if (Array.isArray(rows) && rows.length) return rows;
  } catch { /* browser preview */ }
  return Array.isArray(local) ? local : [];
}

export function saveReminder({ title, at }) {
  const row = { id: `r_${Date.now()}`, title, body: title, at };
  const rows = loadJson(REMINDER_KEY, []);
  rows.unshift(row);
  saveJson(REMINDER_KEY, rows.slice(0, 40));
  try {
    window.AndroidBridge?.scheduleTimedReminder?.(row.id, title, title, String(at));
  } catch { /* browser preview */ }
  renderReminders();
  return row;
}

export function listNotes() {
  const rows = loadJson(NOTE_KEY, []);
  return Array.isArray(rows) ? rows : [];
}

export function saveNote(text) {
  const body = String(text || "").trim();
  if (!body) return null;
  const rows = listNotes();
  const row = { id: `n_${Date.now()}`, body, at: Date.now() };
  rows.unshift(row);
  saveJson(NOTE_KEY, rows.slice(0, 60));
  renderNotes();
  return row;
}

export function inboxItems() {
  try {
    const native = window.AndroidBridge?.getImportantInbox?.();
    const rows = native ? JSON.parse(native) : null;
    if (Array.isArray(rows)) return rows;
  } catch { /* browser preview */ }
  const local = loadJson(INBOX_KEY, []);
  return Array.isArray(local) ? local : [];
}

export function rememberNotice(notice) {
  const classified = classifyNotice(notice);
  if (!classified.keep) return null;
  const rows = inboxItems();
  const row = { ...classified, id: `i_${Date.now()}`, at: Date.now() };
  rows.unshift(row);
  saveJson(INBOX_KEY, rows.slice(0, 80));
  return row;
}

export function currentDigest() {
  try {
    const native = window.AndroidBridge?.getImportantDigest?.();
    if (native) return JSON.parse(native);
  } catch { /* browser preview */ }
  return buildDigest(inboxItems());
}

export function renderImportant() {
  const box = $("#importantList");
  const meta = $("#importantMeta");
  if (!box || !meta) return;
  const listener = window.AndroidBridge?.hasNotificationListener?.() === "true";
  const digest = currentDigest();
  if (!window.AndroidBridge) {
    meta.textContent = "Notification access lives in the Android app. This browser preview cannot read phone notifications.";
  } else if (!listener) {
    meta.textContent = "Turn on notification access so SHADOW can keep important alerts on this phone.";
  } else {
    meta.textContent = digest.summary;
  }
  const items = digest.items || [];
  box.innerHTML = items.map((item) => `
    <article class="news-card">
      <small>${escapeHtml(item.kind || "important")} · ${escapeHtml(item.reason || "")}</small>
      <strong>${escapeHtml(item.title || "Important alert")}</strong>
      <span class="muted">${escapeHtml(item.body || "")}</span>
    </article>
  `).join("") || `<div class="empty-state"><strong>Important inbox is empty.</strong><p>Bank, bill, delivery, calendar, and frequent-contact alerts appear here. OTP codes are never stored. Promos are ignored.</p></div>`;
}

export function renderReminders() {
  const box = $("#reminderList");
  if (!box) return;
  const rows = listReminders();
  box.innerHTML = rows.map((row) => `
    <article class="news-card">
      <small>${row.at ? new Date(row.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) : "Saved"}</small>
      <strong>${escapeHtml(row.title || "Reminder")}</strong>
    </article>
  `).join("") || `<div class="empty-state"><strong>No reminders yet.</strong><p>Ask SHADOW, for example “call Rahul at 6 pm”.</p></div>`;
}

export function renderNotes() {
  const box = $("#noteList");
  if (!box) return;
  const rows = listNotes();
  box.innerHTML = rows.map((row) => `
    <article class="news-card">
      <small>${new Date(row.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</small>
      <strong>${escapeHtml(row.body)}</strong>
    </article>
  `).join("") || `<div class="empty-state"><strong>Notes inbox is empty.</strong><p>Save a typed note or a spoken note. Nothing is invented.</p></div>`;
}

let weatherCache = null;

export async function loadWeather() {
  const line = $("#weatherLine");
  if (!line) return null;
  if (weatherCache) {
    line.textContent = weatherCache;
    return weatherCache;
  }
  const position = await new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(resolve, () => resolve(null), { timeout: 8000, maximumAge: 30 * 60 * 1000 });
  });
  if (!position) {
    weatherCache = "Weather needs location permission.";
    line.textContent = weatherCache;
    return null;
  }
  try {
    const { latitude, longitude } = position.coords;
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,weather_code&timezone=Asia%2FKolkata`;
    const data = await fetch(url).then((res) => res.json());
    const temp = data?.current?.temperature_2m;
    if (!Number.isFinite(temp)) throw new Error("no weather");
    weatherCache = `Now ${Math.round(temp)}°C`;
    line.textContent = weatherCache;
    return data.current;
  } catch {
    weatherCache = "Live weather is unavailable right now.";
    line.textContent = weatherCache;
    return null;
  }
}

export function renderRoutine() {
  const box = $("#routineCard");
  if (!box) return;
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hour12: false }).format(new Date()));
  const night = hour >= 21 || hour < 5;
  const digest = currentDigest();
  const reminders = listReminders().filter((row) => !row.at || row.at >= Date.now()).slice(0, 2);
  const bits = [];
  if (digest.count) bits.push(digest.summary);
  for (const reminder of reminders) bits.push(reminder.title);
  if (!bits.length) bits.push(night ? "Nothing important is waiting. Add a reminder if tomorrow needs one." : "No saved reminder or important alert is waiting.");
  box.innerHTML = `<div class="kicker">${night ? "TONIGHT" : "TODAY"}</div><strong>${night ? "Night check" : "Morning check"}</strong><p class="muted">${escapeHtml(bits.join(" · "))}</p><p class="muted" id="weatherLine">${weatherCache || "Weather stays off until you ask."} <button type="button" class="ghost-btn small" id="btnWeather">Check weather</button></p><p class="muted" id="birthdayLine"></p>`;
  $("#btnWeather")?.addEventListener("click", () => loadWeather());
  renderBirthdays();
}

function renderBirthdays() {
  const line = $("#birthdayLine");
  if (!line) return;
  try {
    const raw = window.AndroidBridge?.getContactBirthdays?.();
    const data = raw ? JSON.parse(raw) : null;
    if (!window.AndroidBridge) {
      line.textContent = "Birthday nudges need the Android app and contacts permission.";
      return;
    }
    if (!data?.hasPermission) {
      line.innerHTML = `Contacts permission is off. <button type="button" class="ghost-btn small" id="btnContactsPerm">Allow contacts</button>`;
      $("#btnContactsPerm")?.addEventListener("click", () => window.AndroidBridge?.requestContactsPermission?.());
      return;
    }
    const items = data.items || [];
    line.textContent = items.length ? `Coming up: ${items.map((item) => item.name).join(", ")}` : "No contact birthdays in the next 7 days.";
  } catch {
    line.textContent = "";
  }
}

export function initDaily() {
  renderImportant();
  renderReminders();
  renderNotes();
  $("#btnImportantAccess")?.addEventListener("click", () => {
    if (window.AndroidBridge?.openNotificationListenerSettings) window.AndroidBridge.openNotificationListenerSettings();
    else toast("Open SHADOW on Android and allow notification access.");
  });
  $("#noteForm")?.addEventListener("submit", (event) => {
    event.preventDefault();
    const input = $("#noteInput");
    if (saveNote(input?.value)) input.value = "";
  });
  $("#btnVoiceNote")?.addEventListener("click", () => {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (window.AndroidBridge?.startSpeechRecognition) {
      window.ShadowNoteSpeech = (text) => saveNote(text);
      window.AndroidBridge.startSpeechRecognition();
      return;
    }
    if (!SpeechRec) return toast("Voice notes need speech recognition.");
    const rec = new SpeechRec();
    rec.lang = "en-IN";
    rec.onresult = (event) => saveNote(event.results?.[0]?.[0]?.transcript || "");
    rec.start();
  });
  const digestHour = $("#digestHour");
  const digestToggle = $("#digestToggle");
  const cfg = loadJson(DIGEST_KEY, { enabled: false, hour: 21 });
  if (digestHour) digestHour.value = String(cfg.hour ?? 21);
  if (digestToggle) digestToggle.checked = Boolean(cfg.enabled);
  const saveDigest = () => {
    const next = { enabled: Boolean(digestToggle?.checked), hour: Number(digestHour?.value || 21) };
    saveJson(DIGEST_KEY, next);
    window.AndroidBridge?.setDigestSchedule?.(next.enabled ? "true" : "false", String(next.hour));
    toast(next.enabled ? `Daily digest set for ${next.hour}:00 IST.` : "Daily digest notification is off.");
  };
  digestToggle?.addEventListener("change", saveDigest);
  digestHour?.addEventListener("change", saveDigest);
  window.addEventListener("shadow:tab", (event) => {
    if (event.detail === "important") renderImportant();
    if (event.detail === "reminders") renderReminders();
    if (event.detail === "notes") renderNotes();
    if (event.detail === "today") renderRoutine();
  });
}

export function openDailyTab(tab) {
  switchTab(tab);
}
