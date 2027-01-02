const WEEKDAY = { sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6 };
const MONTHS = {
  january: 1, jan: 1, february: 2, feb: 2, march: 3, mar: 3, april: 4, apr: 4,
  may: 5, june: 6, jun: 6, july: 7, jul: 7, august: 8, aug: 8, september: 9, sep: 9, sept: 9,
  october: 10, oct: 10, november: 11, nov: 11, december: 12, dec: 12,
  जनवरी: 1, फरवरी: 2, मार्च: 3, अप्रैल: 4, मई: 5, जून: 6, जुलाई: 7, अगस्त: 8,
  सितंबर: 9, सितम्बर: 9, अक्टूबर: 10, नवंबर: 11, नवम्बर: 11, दिसंबर: 12, दिसम्बर: 12
};

const DEVANAGARI = [
  ["याद दिलाना", " yaad dilana "],
  ["याद दिला", " yaad dila "],
  ["रिमाइंडर", " reminder "],
  ["रिमाइंड", " remind "],
  ["परसों", " parso "],
  ["दोपहर", " dopahar "],
  ["सुबह", " subah "],
  ["शाम", " shaam "],
  ["रात", " raat "],
  ["आज", " aaj "],
  ["कल", " kal "],
  ["बजे", " baje "],
  ["मिनट", " minute "],
  ["घंटे", " hours "],
  ["घंटा", " hour "],
  ["बाद", " baad "],
  ["रोज", " roz "],
  ["रोज़", " roz "],
  ["हर दिन", " har din "],
  ["नोट", " note "],
  ["खर्च", " kharch "],
  ["रुपये", " rupaye "],
  ["रुपए", " rupaye "],
  ["खाना", " khana "],
  ["कॉल", " call "],
  ["फोन", " phone "],
  ["को", " "]
];

export function normalizeCommand(text) {
  let out = String(text || "");
  for (const [from, to] of DEVANAGARI) out = out.split(from).join(to);
  return out.replace(/\s+/g, " ").trim();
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

function periodOf(raw) {
  if (/\b(raat|night)\b/.test(raw)) return "night";
  if (/\b(shaam|sham|evening)\b/.test(raw)) return "evening";
  if (/\b(dopahar|afternoon)\b/.test(raw)) return "afternoon";
  if (/\b(subah|morning)\b/.test(raw)) return "morning";
  return "";
}

function applyPeriod(hour, meridiem, period) {
  let next = hour;
  if (meridiem === "pm" && next < 12) next += 12;
  if (meridiem === "am" && next === 12) next = 0;
  if (!meridiem && period === "night" && next === 12) next = 0;
  if (!meridiem && (period === "evening" || period === "night") && next >= 1 && next <= 11) next += 12;
  if (!meridiem && period === "afternoon" && next >= 1 && next <= 6) next += 12;
  if (!meridiem && period === "morning" && next === 12) next = 0;
  return next;
}

function explicitDate(raw, now) {
  const parts = istParts(now);
  const named = raw.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sept|sep|october|oct|november|nov|december|dec|जनवरी|फरवरी|मार्च|अप्रैल|मई|जून|जुलाई|अगस्त|सितंबर|सितम्बर|अक्टूबर|नवंबर|नवम्बर|दिसंबर|दिसम्बर)\b/i)
    || raw.match(/\b(january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sept|sep|october|oct|november|nov|december|dec)\s+(\d{1,2})(?:st|nd|rd|th)?\b/i);
  if (!named) return null;
  const dayFirst = /^\d/.test(named[1]);
  const day = Number(dayFirst ? named[1] : named[2]);
  const monthName = String(dayFirst ? named[2] : named[1]).toLowerCase();
  const month = MONTHS[monthName];
  if (!month || day < 1 || day > 31) return null;
  let year = parts.year;
  const candidate = { year, month, day };
  if (istStamp(candidate, 23, 59) < now.getTime() - 24 * 60 * 60 * 1000) year += 1;
  return { year, month, day };
}

export function parseWhen(text, now = new Date()) {
  const raw = normalizeCommand(text).toLowerCase();
  const relative = raw.match(/\b(?:in\s+)?(\d{1,3})\s*(minutes?|mins?|hours?|hrs?)\s*(?:baad|later|mein|me)?\b/)
    || raw.match(/\b(\d{1,3})\s*(minutes?|mins?|hours?|hrs?)\s+baad\b/);
  if (relative && /\b(in|baad|later|minutes?|mins?|hours?|hrs?)\b/.test(raw) && !/\b(am|pm|baje)\b/.test(raw)) {
    const amount = Number(relative[1]);
    const unit = relative[2];
    const ms = /hour|hr/.test(unit) ? amount * 60 * 60 * 1000 : amount * 60 * 1000;
    if (amount > 0) return now.getTime() + ms;
  }

  const clock = raw.match(/\b(?:at\s*)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/)
    || raw.match(/\b(\d{1,2})(?::(\d{2}))?\s*baje\b/)
    || raw.match(/\b(?:at\s+)(\d{1,2})(?::(\d{2}))?\b/);
  if (!clock) return null;
  let hour = Number(clock[1]);
  const minute = Number(clock[2] || 0);
  const meridiem = clock[3] === "am" || clock[3] === "pm" ? clock[3] : "";
  hour = applyPeriod(hour, meridiem, periodOf(raw));
  if (hour > 23 || minute > 59 || hour < 0) return null;

  const parts = istParts(now);
  const dated = explicitDate(raw, now);
  let dayParts = dated || parts;
  if (!dated) {
    if (/\b(parso|day after tomorrow)\b/.test(raw)) dayParts = addIstDays(parts, 2);
    else if (/\b(kal|tomorrow)\b/.test(raw)) dayParts = addIstDays(parts, 1);
  }
  let stamp = istStamp(dayParts, hour, minute);
  const pinnedDay = Boolean(dated) || /\b(aaj|today|kal|tomorrow|parso|day after tomorrow)\b/.test(raw);
  if (!pinnedDay && stamp <= now.getTime()) stamp = istStamp(addIstDays(parts, 1), hour, minute);
  if (pinnedDay && stamp <= now.getTime() && !dated && /\b(aaj|today)\b/.test(raw)) return null;

  const weekday = Object.keys(WEEKDAY).find((name) => new RegExp(`\\b${name}\\b`).test(raw));
  if (weekday && !dated) {
    const delta = (WEEKDAY[weekday] - istWeekday(now) + 7) % 7 || 7;
    stamp = istStamp(addIstDays(parts, delta), hour, minute);
  }
  return stamp;
}

function reminderTitle(text) {
  return normalizeCommand(text)
    .replace(/^(please\s+)?(add\s+)?(a\s+|an\s+)?(reminders?|remind me|yaad dilana|yaad dila)\s*(to|for|that)?\s*/i, "")
    .replace(/\b(in\s+)?\d{1,3}\s*(minutes?|mins?|hours?|hrs?)\s*(baad|later|mein|me)?\b/ig, "")
    .replace(/\b(?:on\s+)?\d{1,2}(?:st|nd|rd|th)?\s+(january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sept|sep|october|oct|november|nov|december|dec)\b/ig, "")
    .replace(/\b(january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sept|sep|october|oct|november|nov|december|dec)\s+\d{1,2}(?:st|nd|rd|th)?\b/ig, "")
    .replace(/\b(?:at\s*)?\d{1,2}(?::\d{2})?\s*(am|pm|baje)?\b/ig, "")
    .replace(/\b(aaj|today|kal|tomorrow|parso|subah|dopahar|shaam|sham|raat|morning|afternoon|evening|night|roz|daily|every day|har din)\b/ig, "")
    .replace(/\b(ko|ke liye|yaad dilana|yaad dila|reminders?|remind me)\b/ig, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(to|for|that)\s+/i, "")
    .trim();
}

function isReminder(lower) {
  return /\b(reminders?|remind|yaad dilana|yaad dila|alarm)\b/.test(lower)
    || /\b(call|phone)\b.+\b(at|baje)\b/.test(lower);
}

function parseExpense(text, lower) {
  const patterns = [
    /(?:add\s+)?(?:expense|kharcha|kharch|spent)\s*(?:of\s*)?(?:rs\.?|inr|₹|rupaye|rupees)?\s*(\d+(?:\.\d+)?)\s*(.*)$/i,
    /(?:rs\.?|inr|₹)\s*(\d+(?:\.\d+)?)\s+(?:ka\s+)?(?:expense|kharcha|kharch)\s*(.*)$/i,
    /\b(\d+(?:\.\d+)?)\s*(?:rs\.?|inr|₹|rupaye|rupees)\b(?:\s+\w+){0,4}?\s*(?:par|pe|on|for)?\s*(?:kharch|kharcha|spent|expense)?/i,
    /\b(?:kharch|kharcha|spent)\b.*?(\d+(?:\.\d+)?)/i
  ];
  for (const pattern of patterns) {
    const match = lower.match(pattern);
    if (!match) continue;
    const amount = Number(match[1]);
    if (!amount) continue;
    let category = String(match[2] || "").replace(/\b(aaj|today|kiya|kiye|hua|par|pe|on|for|rupaye|rupees|rs)\b/ig, " ").replace(/\s+/g, " ").trim();
    if (!category) {
      const food = lower.match(/\b(khana|food|dinner|lunch|breakfast|chai|coffee)\b/);
      category = food ? food[1] : "expense";
    }
    if (category === "khana") category = "food";
    return { intent: "expense", amount, category };
  }
  return null;
}

function parseNote(text, lower) {
  const match = text.match(/^(?:please\s+)?(?:add\s+)?(?:a\s+)?(?:note|notes)\s*[:\-]?\s+(.+)$/i)
    || text.match(/^(?:please\s+)?(?:note likho|likh do|save note)\s*[:\-]?\s+(.+)$/i);
  if (!match) return null;
  const body = match[1].trim();
  if (!body || /\b(show|open|inbox|list)\b/.test(lower)) return null;
  return { intent: "note", body, title: body };
}

export function parseCommand(raw, now = new Date()) {
  const text = String(raw || "").trim();
  const normalized = normalizeCommand(text);
  const lower = normalized.toLowerCase();
  if (!text) return { intent: "empty" };

  const note = parseNote(normalized, lower);
  if (note) return note;

  const expense = parseExpense(normalized, lower);
  if (expense) return expense;

  if (isReminder(lower)) {
    const at = parseWhen(normalized, now);
    const title = reminderTitle(normalized) || text;
    const repeat = /\b(roz|daily|every day|har din)\b/.test(lower) ? "daily" : "";
    return { intent: "reminder", title, at, repeat };
  }

  if (/\b(meri neend|neend kaisi|sleep this week|aaj ke steps|kal ke steps|screen time|aaj kahan|mood kaisa|is hafte)\b/.test(lower) && /\b(neend|sleep|steps|screen|kahan|place|mood|hafte)\b/.test(lower)) {
    return { intent: "pi-life", text };
  }
  if (/\b(mere bare me batao|main kya sabse zyada karta hoon|kya improve karun|life analysis|about me)\b/.test(lower)) {
    return { intent: "pi-analysis", text };
  }
  if (/\b(what did i miss|kya miss|digest|important inbox|missed)\b/.test(lower)) return { intent: "digest" };
  if (/\b(list|show)\b.*\b(applications?|jobs?)\b|\bmy applications\b/.test(lower)) return { intent: "jobs-list" };
  if (/\b(open|show)\b.*\b(job tracker|jobs)\b|\bjob tracker\b/.test(lower)) return { intent: "jobs" };
  const jobAdd = text.match(/^(?:please\s+)?add (?:an? )?application(?:\s+for)?\s+(.+?)(?:\s+at\s+|\s+in\s+)(.+)$/i);
  if (jobAdd) return { intent: "jobs-add", role: jobAdd[1].trim(), company: jobAdd[2].trim() };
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
    const when = new Date(result.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
    return result.repeat === "daily"
      ? `Daily reminder saved: ${result.title} at ${when}.`
      : `Reminder saved: ${result.title} at ${when}.`;
  }
  if (result.intent === "reminder") return "Tell me the time, like 6 pm or in 10 minutes, and I will save the reminder.";
  if (result.intent === "expense") return `Logged ₹${result.amount} for ${result.category}.`;
  if (result.intent === "note") return `Note saved: ${result.body}.`;
  if (result.intent === "pi-life") return "Checking your recorded P.I. data.";
  if (result.intent === "pi-analysis") return "Opening P.I. life analysis.";
  if (result.intent === "digest") return "Opening what you missed.";
  if (result.intent === "jobs") return "Opening the job tracker.";
  if (result.intent === "jobs-list") return "Listing saved applications.";
  if (result.intent === "jobs-add") return `Saved ${result.role} at ${result.company}.`;
  if (result.intent === "btc") return "Checking the live BTC price.";
  if (result.intent === "news") return "Opening today's news.";
  if (result.intent === "bills") return "Opening your bills.";
  if (result.intent === "games") return "Opening games.";
  if (result.intent === "books") return "Opening books.";
  if (result.intent === "recharge") return "Opening recharge plans.";
  return "";
}
