export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function saveJson(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

export function uid(prefix = "id") {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function haptic(ms = 18) {
  try { navigator.vibrate?.(ms); } catch { /* ignore */ }
  try { window.AndroidBridge?.vibrate?.(String(ms)); } catch { /* ignore */ }
}

export function playChime(kind = "alert") {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const notes = kind === "success" ? [523, 659, 784] : [740, 880, 988];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      osc.type = "sine";
      gain.gain.value = 0.0001;
      osc.connect(gain);
      gain.connect(ctx.destination);
      const t = ctx.currentTime + idx * 0.12;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.12, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      osc.start(t);
      osc.stop(t + 0.2);
    });
  } catch { /* ignore */ }
}

export async function ensureNotifyPermission() {
  try {
    if (window.AndroidBridge?.requestNotificationPermission) {
      window.AndroidBridge.requestNotificationPermission();
      if (window.AndroidBridge.hasNotificationPermission?.() === "true") return true;
    }
  } catch { /* ignore */ }
  if (!("Notification" in window)) return Boolean(window.AndroidBridge);
  if (Notification.permission === "granted") return true;
  if (Notification.permission === "denied") return Boolean(window.AndroidBridge?.hasNotificationPermission?.() === "true");
  const result = await Notification.requestPermission();
  return result === "granted";
}

export function webNotify(title, body, tag) {
  try {
    window.AndroidBridge?.showAlertNotification?.(String(tag || "shadow"), String(title), String(body));
  } catch { /* ignore */ }
  try {
    if ("Notification" in window && Notification.permission === "granted") {
      new Notification(title, { body, tag, silent: false });
    }
  } catch { /* ignore */ }
}

export function stickyNative(id, title, body) {
  try { window.AndroidBridge?.showStickyNotification?.(String(id), String(title), String(body)); } catch { /* ignore */ }
}

export function cancelNative(id) {
  try { window.AndroidBridge?.cancelStickyNotification?.(String(id)); } catch { /* ignore */ }
  try { window.AndroidBridge?.cancelReminder?.(String(id)); } catch { /* ignore */ }
}

export function scheduleNativeReminder(id, title, body, intervalMinutes, frozen = false) {
  try {
    if (frozen && window.AndroidBridge?.scheduleFrozenReminder) {
      window.AndroidBridge.scheduleFrozenReminder(String(id), String(title), String(body), String(intervalMinutes));
      return;
    }
    window.AndroidBridge?.scheduleReminder?.(String(id), String(title), String(body), String(intervalMinutes));
  } catch { /* ignore */ }
}

export function isStaticHost() {
  return /github\.io$/i.test(location.hostname) || location.protocol === "file:";
}

export function apiUrl(path) {
  if (path.startsWith("http")) return path;
  return path;
}

let toastTimer = null;
export function toast(msg) {
  const el = $("#toast");
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 3200);
}

export function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export const COINS = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT", "DOGEUSDT"];
