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
