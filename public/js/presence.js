export const OWNER_KEY = "shadow_owner_name_v82";
export const DEFAULT_OWNER = "Yashrajsinh";
export const NEWS_CACHE_KEY = "shadow_news_digest_v864";
export const SOUND_KEY = "shadow_ui_sound_v82";
export const STANDBY_KEY = "shadow_standby_v82";
export const BOOT_KEY = "shadow_boot_day_v82";

export function ownerName(stored) {
  const name = String(stored || "").trim();
  return name || DEFAULT_OWNER;
}

export function istHour(now = new Date()) {
  const hour = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    hour12: false
  }).format(now);
  return Number(hour);
}

export function daypart(now = new Date()) {
  const hour = istHour(now);
  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 17) return "afternoon";
  if (hour >= 17 && hour < 21) return "evening";
  return "night";
}

export function greetingFor(name, now = new Date()) {
  const part = daypart(now);
  const hello = part === "morning" ? "Good morning" : part === "afternoon" ? "Good afternoon" : part === "evening" ? "Good evening" : "Still up";
  return `${hello}, ${ownerName(name)}.`;
}

export function cardOrder(now = new Date()) {
  const part = daypart(now);
  if (part === "morning") return ["calendar", "bills", "news", "money", "learn", "saved"];
  if (part === "afternoon") return ["money", "news", "learn", "bills", "calendar", "saved"];
  if (part === "evening") return ["bills", "money", "learn", "news", "calendar", "saved"];
  return ["learn", "saved", "bills", "calendar", "money", "news"];
}

function quoteTitle(title) {
  return `"${String(title || "").replace(/[.?!]+$/g, "").trim()}"`;
}

function pnlNumber(pulse) {
  const raw = String(pulse?.pnl ?? "").replace(/[^0-9.+-]/g, "");
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

function moneyLine(pulse) {
  const pnl = pnlNumber(pulse);
  if (pnl == null) return "Trade P&L is not on this screen yet.";
  if (pnl === 0) return "No trade result is recorded for today.";
  const direction = pnl > 0 ? "up" : "down";
  const cash = pulse?.cash && pulse.cash !== "₹0" ? ` Cash today is ${pulse.cash}.` : "";
  return `Trade P&L is ${direction} ${Math.abs(pnl).toFixed(2)}.${cash}`;
}

function billLine(bills) {
  if (!Array.isArray(bills) || !bills.length) {
    return "The bill watchlist is empty. Add one in Alerts if you want a reminder.";
  }
  const first = bills[0];
  const due = first.dueDate || first.due || "";
  const name = first.service || first.name || "a bill";
  return `${bills.length} bill${bills.length === 1 ? "" : "s"} ${bills.length === 1 ? "is" : "are"} on watch. Next is ${name}${due ? `, due ${due}` : ""}.`;
}

function learnLine(snapshot) {
  const book = snapshot?.books?.books?.[0]?.title;
  const article = snapshot?.articles?.curated?.[0]?.title || snapshot?.articles?.live?.[0]?.title;
  const video = snapshot?.videos?.videos?.[0]?.title;
  const titles = [book, article, video].filter(Boolean).map(quoteTitle);
  if (!titles.length) return "Learn picks will appear after the daily catalog arrives.";
  if (titles.length === 1) return `For Learn, start with ${titles[0]}.`;
  return `For Learn, start with ${titles.slice(0, -1).join(", ")}, and ${titles.at(-1)}.`;
}

function newsLine(news) {
  const title = news?.items?.[0]?.title;
  if (!title) return "No fresh headlines right now.";
  return `The top headline is ${quoteTitle(title)}.`;
}

function calendarLine(calendar, hasBridge) {
  if (!hasBridge) return "Calendar stays on the phone. Open SHADOW on Android to read today's events.";
  if (!calendar?.hasPermission) return "Calendar permission is off, so today's events are hidden.";
  const events = calendar.events || [];
  if (!events.length) return "There are no calendar events coming up.";
  return `Next on the calendar is ${quoteTitle(events[0].title)}.`;
}

function digestLine(digest) {
  if (!digest || !digest.count) return "No important notifications are waiting.";
  return digest.summary;
}

export function buildBriefing({ name, pulse, bills, learn, news, calendar, hasBridge, digest, now = new Date() } = {}) {
  const lines = [
    greetingFor(name, now),
    moneyLine(pulse),
    billLine(bills),
    learnLine(learn),
    newsLine(news),
    calendarLine(calendar, hasBridge),
    digestLine(digest)
  ];
  return {
    greeting: lines[0],
    lines,
    spoken: lines.join(" "),
    daypart: daypart(now)
  };
}

export function pulseLabel(kind, value) {
  if (kind === "pnl") {
    const n = Number(value);
    if (!Number.isFinite(n) || n === 0) return "Flat";
    return `${n > 0 ? "+" : ""}${n.toFixed(2)}`;
  }
  if (kind === "cash") {
    const n = Number(String(value).replace(/[^\d.-]/g, ""));
    if (!n) return "No spend";
    return `₹${n.toFixed(0)}`;
  }
  if (kind === "freeze") return Number(value) ? String(value) : "Clear";
  if (kind === "streak") return Number(String(value).replace(/\D/g, "")) ? String(value) : "Start";
  return String(value ?? "");
}
