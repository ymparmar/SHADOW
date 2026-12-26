import {
  $,
  cancelNative,
  ensureNotifyPermission,
  escapeHtml,
  haptic,
  loadJson,
  playChime,
  saveJson,
  scheduleNativeReminder,
  sendTestAlert,
  stickyNative,
  toast,
  uid,
  webNotify
} from "./core.js";
import { closeSheets, openSheet } from "./sheets.js";

const KEY = "shadow_freeze_v6";
const NOTES_KEY = "shadow_quick_notes_v6";

let items = loadJson(KEY, loadJson("shadow_freeze_v5", []));
let notes = loadJson(NOTES_KEY, loadJson("shadow_quick_notes_v5", []));
let loopTimer = null;

function persist() {
  saveJson(KEY, items);
  saveJson(NOTES_KEY, notes);
  window.dispatchEvent(new CustomEvent("shadow:badges"));
  window.dispatchEvent(new CustomEvent("shadow:pulse"));
}

export function frozenCount() {
  return items.filter((i) => i.frozen && !i.done).length;
}

function armNative(item) {
  scheduleNativeReminder(item.id, item.title, item.note || "Reminder from SHADOW", item.interval, item.frozen);
  if (item.frozen) stickyNative(item.id, item.title, item.note || "Frozen reminder");
}

function fire(item, test = false) {
  const title = test ? "SHADOW Freeze Test" : item.title;
  const body = item.note || "Sticky reminder is locked until you mark it done.";
  playChime();
  haptic(50);
  webNotify(title, body, item.id);
  if (item.frozen) stickyNative(item.id, title, body);
  toast(`${title}: ${body}`);
}

function renderBanner() {
  const banner = $("#freezeBanner");
  const frozen = items.filter((i) => i.frozen && !i.done);
  banner.classList.toggle("show", frozen.length > 0);
  banner.innerHTML = frozen.map((item) => `
    <div class="freeze-banner-item">
      <div style="flex:1">
        <strong>${escapeHtml(item.title)}</strong>
        <small>${escapeHtml(item.note || "Frozen until done")}</small>
      </div>
      <button class="ghost-btn small" data-snooze="${item.id}">Snooze</button>
      <button class="primary-btn small" data-done="${item.id}">Done</button>
    </div>
  `).join("");
}

function renderLists() {
  $("#freezeList").innerHTML = items.filter((i) => !i.done).map((item) => `
    <div class="list-item">
      <div style="flex:1">
        <strong>${escapeHtml(item.title)}</strong>
        <div class="muted">${escapeHtml(item.note || "")} · every ${item.interval}m ${item.frozen ? "· FROZEN" : ""}</div>
      </div>
      <button class="ghost-btn small" data-done="${item.id}">Done</button>
    </div>
  `).join("") || '<p class="muted">No active reminders.</p>';

  $("#quickNotes").innerHTML = notes.map((n) => `
    <div class="list-item"><div>${escapeHtml(n.text)}</div></div>
  `).join("") || '<p class="muted">No quick notes yet.</p>';
  renderBanner();
}

function markDone(id) {
  const item = items.find((i) => i.id === id);
  if (!item) return;
  item.done = true;
  cancelNative(id);
  persist();
  renderLists();
}

function snooze(id) {
  const item = items.find((i) => i.id === id);
  if (!item) return;
  item.nextAt = Date.now() + item.interval * 60_000;
  persist();
  toast("Snoozed.");
}

function tick() {
  const now = Date.now();
  for (const item of items) {
    if (item.done) continue;
    if (!item.nextAt) item.nextAt = now + item.interval * 60_000;
    if (now >= item.nextAt) {
      fire(item);
      item.nextAt = now + item.interval * 60_000;
    } else if (item.frozen) {
      stickyNative(item.id, item.title, item.note || "Frozen reminder");
    }
  }
  persist();
}

function addReminder({ title, note, interval, frozen }) {
  const item = {
    id: uid("frz"),
    title,
    note,
    interval,
    frozen,
    done: false,
    nextAt: Date.now() + 4000
  };
  items.unshift(item);
  persist();
  renderLists();
  armNative(item);
  toast("Reminder saved. Android will keep alerting even in the background.");
}

export function initFreeze() {
  renderLists();
  $("#btnOpenFreezeSheet").addEventListener("click", () => openSheet("#freezeSheet"));
  $("#btnAddFreeze").addEventListener("click", () => {
    const title = $("#freezeTitle").value.trim();
    if (!title) return toast("Add a reminder title.");
    addReminder({
      title,
      note: $("#freezeNote").value.trim(),
      interval: Number($("#freezeInterval").value) || 15,
      frozen: $("#freezeLock").checked
    });
    $("#freezeTitle").value = "";
    $("#freezeNote").value = "";
    closeSheets();
  });

  $("#btnTestFreeze").addEventListener("click", async () => {
    const title = "SHADOW Test Alert";
    const body = "This is how a frozen reminder feels.";
    playChime();
    haptic(50);
    if (window.AndroidBridge?.sendTestNotification) {
      await ensureNotifyPermission();
      window.AndroidBridge.sendTestNotification(title, body);
      toast("Test alert sent to the Android notification shade.");
      return;
    }
    await ensureNotifyPermission();
    sendTestAlert(title, body);
    fire({ id: "test", title, note: body, frozen: true }, true);
  });
  $("#btnNotifyPerm").addEventListener("click", async () => {
    const ok = await ensureNotifyPermission();
    toast(ok ? "Notifications enabled." : "Allow notifications in Android settings, then try again.");
  });

  $("#btnSaveCapture").addEventListener("click", () => {
    const text = $("#quickCapture").value.trim();
    if (!text) return;
    notes.unshift({ id: uid("note"), text, at: Date.now() });
    addReminder({ title: text.slice(0, 42), note: text, interval: 30, frozen: false });
    $("#quickCapture").value = "";
  });

  $("#btnCaptureMic").addEventListener("click", () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return toast("Voice capture is not supported here.");
    const rec = new SR();
    rec.lang = "en-IN";
    rec.onresult = (e) => {
      $("#quickCapture").value = e.results[0][0].transcript;
    };
    rec.start();
    toast("Listening…");
  });

  document.body.addEventListener("click", (e) => {
    const done = e.target.closest("[data-done]");
    const snoozeBtn = e.target.closest("[data-snooze]");
    if (done) markDone(done.dataset.done);
    if (snoozeBtn) snooze(snoozeBtn.dataset.snooze);
  });

  items.filter((i) => !i.done).forEach(armNative);
  loopTimer = setInterval(tick, 15000);
  tick();
}
