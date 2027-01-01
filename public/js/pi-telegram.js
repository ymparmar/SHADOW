const TOKEN_RE = /^\d{6,12}:[A-Za-z0-9_-]{20,80}$/;

export const TELEGRAM_TOGGLES = [
  "morning",
  "live",
  "nudge",
  "evening",
  "weekly",
  "wrapped",
  "inbox",
  "actions"
];

export function sanitizeBotToken(raw) {
  const token = String(raw || "").trim();
  return TOKEN_RE.test(token) ? token : "";
}

export function escapeTelegramHtml(text) {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function scoreBar(score) {
  if (score == null || !Number.isFinite(Number(score))) return "collecting";
  const filled = Math.max(0, Math.min(10, Math.round(Number(score) / 10)));
  return `${"▰".repeat(filled)}${"▱".repeat(10 - filled)} ${Math.round(Number(score))}`;
}

export function formatPiTelegram(message = {}) {
  const title = escapeTelegramHtml(message.title || "SHADOW P.I.");
  const lines = (message.lines || []).map((line) => escapeTelegramHtml(line)).filter(Boolean);
  const scores = message.scores || {};
  const parts = [`<b>${title}</b>`];
  if (message.doing) parts.push(`📍 <b>Now</b>\n${escapeTelegramHtml(message.doing)}`);
  if (message.should) parts.push(`➡️ <b>Next</b>\n${escapeTelegramHtml(message.should)}`);
  if (scores.sleep != null || scores.focus != null || scores.movement != null || scores.balance != null) {
    parts.push([
      `😴 Sleep ${scoreBar(scores.sleep)}`,
      `🎯 Focus ${scoreBar(scores.focus)}`,
      `🚶 Move ${scoreBar(scores.movement)}`,
      `⚖️ Balance ${scoreBar(scores.balance)}`
    ].join("\n"));
  }
  if (lines.length) parts.push(lines.join("\n"));
  if (message.collecting) parts.push(`<i>${escapeTelegramHtml(message.collecting)}</i>`);
  return parts.join("\n\n").slice(0, 3500);
}

export function allowLiveUpdate({ now = Date.now(), lastAt = 0, quiet = false, important = false, gapMs = 30 * 60 * 1000 } = {}) {
  if (quiet && !important) return { ok: false, reason: "quiet" };
  if (!important && lastAt > 0 && now - lastAt < gapMs) return { ok: false, reason: "rate" };
  return { ok: true, reason: "send" };
}

export function retryDelayMs(attempt = 0, retryAfterSec = null) {
  if (Number.isFinite(retryAfterSec) && retryAfterSec > 0) return Math.min(15 * 60 * 1000, retryAfterSec * 1000);
  const step = Math.max(0, Math.min(8, Number(attempt) || 0));
  return Math.min(15 * 60 * 1000, 2000 * (2 ** step));
}

export function telegramCommand(text) {
  const raw = String(text || "").trim();
  const lower = raw.toLowerCase();
  if (lower === "/now" || lower === "/start") return "now";
  if (lower === "/today") return "today";
  if (lower === "/next") return "next";
  if (lower === "/week") return "week";
  if (/neend|sleep/.test(lower)) return "sleep";
  if (/aaj|today|abhi kya/.test(lower)) return "today";
  if (/next|agla|kya karun/.test(lower)) return "next";
  if (/hafta|week/.test(lower)) return "week";
  return "";
}
