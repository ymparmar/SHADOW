const WEEKDAY = { sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6 };

export function parseWhen(text, now = new Date()) {
  const raw = String(text || "").toLowerCase();
  const clock = raw.match(/\b(?:at\s*)?(\d{1,2})(?::(\d{2}))?\s*(am|pm|baje)?\b/) || raw.match(/\b(\d{1,2})\s*baje\b/);
  if (!clock) return null;
  let hour = Number(clock[1]);
  const minute = Number(clock[2] || 0);
  const meridiem = clock[3];
  if (meridiem === "pm" && hour < 12) hour += 12;
  if (meridiem === "am" && hour === 12) hour = 0;
  if (!meridiem && hour <= 7 && /shaam|evening|raat|night|pm/.test(raw)) hour += 12;
  if (hour > 23 || minute > 59) return null;
  const parts = istParts(now);
  let stamp = istStamp(parts, hour, minute);
  if (/\b(kal|tomorrow)\b/.test(raw) || stamp <= now.getTime()) {
    stamp = istStamp(addIstDays(parts, 1), hour, minute);
  }
  const day = Object.keys(WEEKDAY).find((name) => raw.includes(name));
  if (day) {
    const weekday = istWeekday(now);
    const delta = (WEEKDAY[day] - weekday + 7) % 7 || 7;
    stamp = istStamp(addIstDays(parts, delta), hour, minute);
  }
  return stamp;
}

function istParts(date) {
  const bits = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(date);
  const [year, month, day] = bits.split("-").map(Number);
  return { year, month, day };
}

function addIstDays(parts, days) {
  const stamp = Date.UTC(parts.year, parts.month - 1, parts.day + days);
  const next = new Date(stamp);
  return { year: next.getUTCFullYear(), month: next.getUTCMonth() + 1, day: next.getUTCDate() };
}

function istStamp(parts, hour, minute) {
  const month = String(parts.month).padStart(2, "0");
  const day = String(parts.day).padStart(2, "0");
  const hh = String(hour).padStart(2, "0");
  const mm = String(minute).padStart(2, "0");
  return new Date(`${parts.year}-${month}-${day}T${hh}:${mm}:00+05:30`).getTime();
}

function istWeekday(date) {
  const label = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Kolkata", weekday: "short" }).format(date);
  return { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[label];
}

export function parseCommand(raw, now = new Date()) {
  const text = String(raw || "").trim();
  const lower = text.toLowerCase();
  if (!text) return { intent: "empty" };

  const expense = lower.match(/(?:add\s+)?(?:expense|kharcha|spent)\s*(?:of\s*)?(?:rs\.?|inr|₹)?\s*(\d+(?:\.\d+)?)\s*(.*)$/i)
    || lower.match(/(?:rs\.?|inr|₹)\s*(\d+(?:\.\d+)?)\s+(?:ka\s+)?(?:expense|kharcha)\s*(.*)$/i);
  if (expense) {
    return { intent: "expense", amount: Number(expense[1]), category: (expense[2] || "expense").trim() || "expense" };
  }

  if (/\b(remind|reminder|yaad|alarm)\b/.test(lower) || /\b(call|phone)\b.+\b(at|baje)\b/.test(lower)) {
    const at = parseWhen(lower, now);
    const title = text
      .replace(/^(please\s+)?(add\s+)?(a\s+)?(reminder|remind me|yaad dila)\s*(to|for)?\s*/i, "")
      .replace(/\b(at\s*)?\d{1,2}(:\d{2})?\s*(am|pm|baje)?\b/ig, "")
      .replace(/\b(kal|tomorrow|today|aaj)\b/ig, "")
      .trim() || text;
    return { intent: "reminder", title, at };
  }

  if (/\b(what did i miss|kya miss|digest|important inbox|missed)\b/.test(lower)) return { intent: "digest" };
  if (/\b(btc|bitcoin)\b/.test(lower) && /\b(price|rate|kitna|bhav)\b/.test(lower) || /^(btc|bitcoin)(\s+price)?$/.test(lower)) {
    return { intent: "btc" };
  }
  if (/\b(trending news|today'?s news|aaj ki news|khabar|headlines?)\b/.test(lower) || /^(news|open news)$/.test(lower)) {
    return { intent: "news" };
  }
  if (/\b(my bills|show bills|bill watch|bills dikhao)\b/.test(lower) || lower === "bills") return { intent: "bills" };
  if (/\b(play a game|khel|games?)\b/.test(lower)) return { intent: "games" };
  if (/\b(read a book|book padh|books?)\b/.test(lower)) return { intent: "books" };
  if (/\b(recharge|prepaid plan|data plan)\b/.test(lower)) return { intent: "recharge" };
  if (/\b(weather|mausam)\b/.test(lower)) return { intent: "weather" };
  if (/\b(notes?|voice note)\b/.test(lower) && /\b(show|open|inbox)\b/.test(lower)) return { intent: "notes" };
  if (/\b(reminders?)\b/.test(lower) && /\b(show|open|list)\b/.test(lower)) return { intent: "reminders" };
  if (/\b(saved|reel|instagram)\b/.test(lower)) return { intent: "saved" };
  if (/\b(calendar|meeting)\b/.test(lower)) return { intent: "calendar" };
  if (/\b(trade|crypto)\b/.test(lower)) return { intent: "trade" };
  return { intent: "unknown", text };
}

export function replyFor(result) {
  if (result.intent === "reminder" && result.at) {
    return `Reminder saved: ${result.title} at ${new Date(result.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}.`;
  }
  if (result.intent === "reminder") return "Tell me the time, like 6 pm, and I will save the reminder.";
  if (result.intent === "expense") return `Logged ₹${result.amount} for ${result.category}.`;
  if (result.intent === "digest") return "Opening what you missed.";
  if (result.intent === "btc") return "Checking the live BTC price.";
  if (result.intent === "news") return "Opening today's news.";
  if (result.intent === "bills") return "Opening your bills.";
  if (result.intent === "games") return "Opening games.";
  if (result.intent === "books") return "Opening books.";
  if (result.intent === "recharge") return "Opening recharge plans.";
  return "";
}
