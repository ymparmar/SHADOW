export function buildInsights(signals = {}, dismissed = {}) {
  const cards = [];
  const spend = spendCard(signals);
  const free = freeTimeCard(signals);
  const sleep = sleepCard(signals);
  const bill = billCard(signals);
  const usage = usageCard(signals);
  const place = placeCard(signals);
  const trade = tradeCard(signals);
  for (const card of [spend, free, sleep, bill, usage, place, trade]) {
    if (!card) continue;
    if ((dismissed[card.kind] || 0) >= 2) continue;
    cards.push(card);
  }
  return cards;
}

export function alertPriority({ kind, text, quiet, toggles = {} }) {
  const body = String(text || "");
  if (/\b(otp|one[\s-]?time|verification code|do not share)\b/i.test(body)) {
    return { action: "skip", reason: "otp" };
  }
  if (toggles[kind] === false) return { action: "skip", reason: "category off" };
  if (quiet) return { action: "digest", reason: "quiet hours" };
  if (kind === "money" || kind === "bill" || kind === "insight") {
    return { action: "heads-up", reason: "important" };
  }
  if (kind === "delivery" || kind === "calendar" || kind === "message") {
    return { action: "digest", reason: "grouped" };
  }
  return { action: "skip", reason: "not important" };
}

function spendCard(signals) {
  const today = Number(signals.spentToday);
  const usual = Number(signals.usualDailySpend);
  if (!Number.isFinite(today) || !Number.isFinite(usual) || usual <= 0) return null;
  const left = Math.round(usual - today);
  if (left <= 0) {
    return card("spend", `You are ₹${Math.abs(left)} over your usual daily spend.`, "Today's logged expenses are already past the average of earlier days.", "money");
  }
  return card("spend", `You can still spend ₹${left} today within your usual pattern.`, `Usual day is about ₹${Math.round(usual)}. Today you have logged ₹${Math.round(today)}.`, "money");
}

function freeTimeCard(signals) {
  const minutes = Number(signals.freeMinutes);
  const task = String(signals.nextTask || "").trim();
  if (!Number.isFinite(minutes) || minutes < 30 || !task) return null;
  const hours = Math.round((minutes / 60) * 10) / 10;
  return card("free", `You have about ${hours} free hours before your next event, good time for ${task}.`, "The next calendar event and an open reminder are both on this phone.", "calendar");
}

function sleepCard(signals) {
  const minutes = Number(signals.sleepMin);
  if (!Number.isFinite(minutes) || minutes <= 0) return null;
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (minutes >= 420) return null;
  return card("sleep", `You slept ${hours}h ${mins}m, take it easy and aim to sleep by 11:30 PM.`, "This sleep time is an on-device estimate, not a medical reading.", "me");
}

function billCard(signals) {
  const bill = signals.billDue;
  if (!bill?.amount || bill.daysUntil !== 1) return null;
  return card("bill", `Your bill of ₹${bill.amount} is due tomorrow.`, `${bill.service || "A watched bill"} is on the phone watchlist.`, "alerts");
}

function usageCard(signals) {
  const app = signals.topSocial;
  if (!app?.name || !Number.isFinite(app.minutes) || !Number.isFinite(app.averageMin)) return null;
  const over = Math.round(app.minutes - app.averageMin);
  if (over <= 0) return null;
  return card("usage", `You've used ${app.name} ${formatMin(app.minutes)} today, ${over}m over your average.`, "Usage access counted today's foreground time against earlier days.", "me");
}

function placeCard(signals) {
  const place = String(signals.nearPlace || "").trim();
  const reminder = String(signals.placeReminder || "").trim();
  if (!place || !reminder) return null;
  return card("place", `You're near ${place}, your reminder ${reminder} applies here.`, "The latest saved visit matches a reminder title.", "reminders");
}

function tradeCard(signals) {
  const move = Number(signals.btcMovePct);
  const position = String(signals.botPosition || "").trim();
  if (!Number.isFinite(move) || !position) return null;
  const signed = `${move > 0 ? "+" : ""}${move.toFixed(1)}%`;
  return card("trade", `BTC moved ${signed} today, the bot holds ${position}.`, "Read-only trading status. P.I. does not place orders.", "trade");
}

function card(kind, title, why, open) {
  return { id: kind, kind, title, why, open, priority: kind === "bill" || kind === "spend" ? "high" : "normal" };
}

function formatMin(minutes) {
  const hours = Math.floor(minutes / 60);
  const mins = Math.round(minutes % 60);
  return hours ? `${hours}h ${mins}m` : `${mins}m`;
}
