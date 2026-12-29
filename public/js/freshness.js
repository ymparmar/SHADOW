export function minutesAgo(iso, now = Date.now()) {
  const ms = Date.parse(iso || "");
  if (!Number.isFinite(ms)) return null;
  return Math.max(0, Math.round((now - ms) / 60000));
}

export function liveUpdatedLabel(iso, now = Date.now()) {
  const mins = minutesAgo(iso, now);
  if (mins == null) return "Live · Updated just now";
  if (mins < 1) return "Live · Updated just now";
  if (mins === 1) return "Live · Updated 1m ago";
  if (mins < 60) return `Live · Updated ${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours === 1) return "Live · Updated 1h ago";
  return `Live · Updated ${hours}h ago`;
}

export function isStale(iso, maxAgeMs, now = Date.now()) {
  const ms = Date.parse(iso || "");
  if (!Number.isFinite(ms)) return true;
  return now - ms >= maxAgeMs;
}

export const STALE_MS = 36 * 60 * 60 * 1000;

export function updatedTodayLabel(iso, now = Date.now()) {
  if (!iso || isStale(iso, STALE_MS, now)) {
    return "Stale · last update older than 36h";
  }
  const stamp = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    day: "2-digit",
    month: "short"
  }).format(new Date(iso));
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(now));
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(iso));
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).format(new Date(iso));
  return day === today ? `Updated today ${time}` : `Updated ${stamp}`;
}
