export const OWNER_KEY = "shadow_owner_name_v82";
export const DEFAULT_OWNER = "Yashrajsinh";
export const NEWS_CACHE_KEY = "shadow_news_digest_v82";
export const SOUND_KEY = "shadow_ui_sound_v82";
export const STANDBY_KEY = "shadow_standby_v82";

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

function moneyLine(pulse) {
  if (!pulse || pulse.pnl == null || pulse.pnl === "—") {
    return { text: "Trade P&L is not on this screen yet.", empty: true };
  }
  const cash = pulse.cash && pulse.cash !== "₹0" ? ` Cash today ${pulse.cash}.` : "";
  return { text: `Trade P&L ${pulse.pnl}.${cash}`, empty: false };
}

function billLine(bills) {
  if (!Array.isArray(bills) || !bills.length) {
    return { text: "No bills on the watchlist. Add one in Alerts if you want a reminder.", empty: true };
  }
  const first = bills[0];
  const due = first.dueDate || first.due || "";
  return {
    text: `${bills.length} bill${bills.length === 1 ? "" : "s"} on watch. Next: ${first.service || first.name || "unnamed"}${due ? ` · ${due}` : ""}.`,
    empty: false
  };
}

function learnLine(snapshot) {
  const book = snapshot?.books?.books?.[0];
  const article = snapshot?.articles?.curated?.[0] || snapshot?.articles?.live?.[0];
  const video = snapshot?.videos?.videos?.[0];
  if (!book && !article && !video) {
    return { text: "Learn picks are empty until the daily catalog arrives.", empty: true };
  }
  const bits = [];
  if (book?.title) bits.push(`book ${book.title}`);
  if (article?.title) bits.push(`article ${article.title}`);
  if (video?.title) bits.push(`video ${video.title}`);
  return { text: `Learn picks: ${bits.join("; ")}.`, empty: false };
}

function newsLine(news) {
  const title = news?.items?.[0]?.title;
  if (!title) return { text: "Live news has not arrived yet.", empty: true };
  return { text: `Top headline: ${title}`, empty: false };
}

function calendarLine(calendar, hasBridge) {
  if (!hasBridge) return { text: "Calendar stays on the phone. Open SHADOW on Android to read today's events.", empty: true };
  if (!calendar?.hasPermission) return { text: "Calendar permission is off, so today's events are hidden.", empty: true };
  const events = calendar.events || [];
  if (!events.length) return { text: "No calendar events in the next stretch.", empty: true };
  return { text: `Next on the calendar: ${events[0].title}.`, empty: false };
}

export function buildBriefing({ name, pulse, bills, learn, news, calendar, hasBridge, now = new Date() } = {}) {
  const lines = [
    greetingFor(name, now),
    moneyLine(pulse).text,
    billLine(bills).text,
    learnLine(learn).text,
    newsLine(news).text,
    calendarLine(calendar, hasBridge).text
  ];
  return {
    greeting: lines[0],
    lines,
    spoken: lines.join(" "),
    daypart: daypart(now)
  };
}
