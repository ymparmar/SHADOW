import { classifyJobNotice, looksLikeJobContext } from "./job-intel.js";

const OTP = /\b(otp|one[\s-]?time password|verification code|login code|do not share|don't share)\b/i;
const PROMO = /\b(sale|% ?off|cashback|offer|win a|lucky draw|unsubscribe|promo|discount|limited time|upgrade now)\b/i;
const MONEY = /\b(debited|credited|upi|paid|received|spent|withdrawn|a\/c|account|imps|neft|rs\.?|inr|₹)\b/i;
const BILL = /\b(bill|due|invoice|electricity|postpaid|recharge due|payment due|overdue)\b/i;
const DELIVERY = /\b(out for delivery|delivered|shipped|courier|arriving|dispatched|order update)\b/i;
const CALENDAR = /\b(meeting|calendar|appointment|event starts|reminder:)\b/i;
const WORK = /\b(meeting|invoice|deadline|interview|action required|please review|standup)\b/i;
const MAIL = /(gmail|outlook|google\.android\.gm|office\.outlook)/i;

export function looksLikeOtp(text) {
  return OTP.test(String(text || ""));
}

export function redactSecrets(text) {
  return String(text || "")
    .replace(/\b\d{4,8}\b/g, (digits, offset, source) => {
      const window = source.slice(Math.max(0, offset - 24), offset + digits.length + 8);
      return OTP.test(window) || /code|otp/i.test(window) ? "[code removed]" : digits;
    })
    .replace(/\b(otp|code)\s*(is|:)?\s*\d{4,8}\b/gi, "$1 [code removed]");
}

export function classifyNotice({ title = "", body = "", packageName = "", sender = "", senderCount = 0 } = {}) {
  const text = `${title} ${body}`.trim();
  if (!text) return { keep: false, kind: "empty", reason: "empty" };
  if (looksLikeOtp(text)) return { keep: false, kind: "otp", reason: "otp" };
  const job = classifyJobNotice({ title, body });
  if (job) return { ...job, title: redactSecrets(job.title), body: redactSecrets(job.body) };
  if (PROMO.test(text)) return { keep: false, kind: "promo", reason: "promo" };
  const safeTitle = redactSecrets(title).slice(0, 120);
  const safeBody = redactSecrets(body).slice(0, 280);
  if (MONEY.test(text) && !looksLikeJobContext(text)) return kept("money", safeTitle, safeBody, "Bank or UPI movement");
  if (BILL.test(text)) return kept("bill", safeTitle, safeBody, "Bill or due date");
  if (DELIVERY.test(text)) return kept("delivery", safeTitle, safeBody, "Delivery update");
  if (CALENDAR.test(text) || /calendar/i.test(packageName)) return kept("calendar", safeTitle, safeBody, "Calendar");
  if (senderCount >= 3 && sender) return kept("message", safeTitle, safeBody, "Frequent contact");
  if (MAIL.test(packageName) && WORK.test(text)) return kept("work", safeTitle, safeBody, "Work mail");
  return { keep: false, kind: "other", reason: "not important" };
}

function kept(kind, title, body, reason) {
  return { keep: true, kind, title, body, reason };
}

export function buildDigest(items, now = Date.now()) {
  const dayStart = now - 24 * 60 * 60 * 1000;
  const recent = (items || []).filter((item) => Number(item.at || 0) >= dayStart && item.kind !== "otp");
  if (!recent.length) {
    return {
      count: 0,
      summary: "No important notifications were saved in the last day.",
      items: []
    };
  }
  const groups = {};
  for (const item of recent) groups[item.kind] = (groups[item.kind] || 0) + 1;
  const bits = Object.entries(groups).map(([kind, count]) => `${count} ${kind}`);
  const first = recent[0];
  return {
    count: recent.length,
    summary: `${recent.length} important ${recent.length === 1 ? "item" : "items"}: ${bits.join(", ")}. Latest is ${first.title || first.body}.`,
    items: recent.slice(0, 12)
  };
}
