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

export function isAndroidApp() {
  return Boolean(window.AndroidBridge);
}

function androidNotificationsGranted() {
  try {
    return window.AndroidBridge?.hasNotificationPermission?.() === "true";
  } catch {
    return false;
  }
}

function waitForAndroidNotificationPermission(timeoutMs = 10000) {
  return new Promise((resolve) => {
    if (androidNotificationsGranted()) {
      resolve(true);
      return;
    }
    const started = Date.now();
    const finish = (ok) => {
      clearInterval(timer);
      window.removeEventListener("shadow:notif-perm", onEvent);
      resolve(ok);
    };
    const onEvent = (event) => {
      finish(event?.detail === "granted" || androidNotificationsGranted());
    };
    const timer = setInterval(() => {
      if (androidNotificationsGranted()) finish(true);
      else if (Date.now() - started >= timeoutMs) finish(false);
    }, 250);
    window.addEventListener("shadow:notif-perm", onEvent);
  });
}

export async function ensureNotifyPermission() {
  try {
    if (window.AndroidBridge?.requestNotificationPermission) {
      const status = String(window.AndroidBridge.requestNotificationPermission() || "");
      if (status === "granted" || androidNotificationsGranted()) return true;
      return waitForAndroidNotificationPermission(status === "settings" ? 12000 : 10000);
    }
  } catch { /* ignore */ }
  if (!("Notification" in window)) return false;
  if (Notification.permission === "granted") return true;
  if (Notification.permission === "denied") return false;
  const result = await Notification.requestPermission();
  return result === "granted";
}

export function sendTestAlert(title, body) {
  const safeTitle = String(title || "SHADOW Test Alert");
  const safeBody = String(body || "SHADOW notification test");
  if (window.AndroidBridge?.sendTestNotification) {
    window.AndroidBridge.sendTestNotification(safeTitle, safeBody);
    return "android";
  }
  try {
    if ("Notification" in window && Notification.permission === "granted") {
      new Notification(safeTitle, { body: safeBody, tag: "shadow-test", silent: false });
      return "web";
    }
  } catch { /* ignore */ }
  return "none";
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

export const BACKEND_ORIGIN = "https://shadow-v2-kohl.vercel.app";

export function isStaticHost() {
  const path = location.pathname || "/";
  return /github\.io$/i.test(location.hostname)
    || location.protocol === "file:"
    || path === "/SHADOW"
    || path.startsWith("/SHADOW/");
}

export function apiOrigin() {
  return isStaticHost() ? BACKEND_ORIGIN : "";
}

export function apiUrl(path) {
  if (!path || /^https?:\/\//i.test(path)) return path;
  if (path.startsWith("/api/") || path === "/api") return `${apiOrigin()}${path}`;
  return path;
}

export function assetUrl(file) {
  return new URL(file, location.href).href;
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

export function decodeEntities(str) {
  return String(str ?? "")
    .replace(/&nbsp;|&#160;|&#x0*a0;/gi, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&amp;/gi, "&");
}

export function escapeHtml(str) {
  return decodeEntities(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export const COINS = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT", "DOGEUSDT"];
