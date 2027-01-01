import { istDayKey } from "./ist.js";

export const ACTION_TYPES = [
  "sleep",
  "social",
  "movement",
  "habits",
  "calendar",
  "places",
  "budget",
  "plan",
  "goals"
];

export const ACTION_RULES = [
  "sleep_winddown",
  "sleep_bedtime",
  "sleep_alarm",
  "social_focus_plan",
  "social_nudge",
  "social_app_limit",
  "sedentary_walk",
  "habit_reminder",
  "calendar_prep",
  "place_arrive",
  "place_leave",
  "budget_alert",
  "next_day_plan",
  "auto_goal"
];

const IST = "Asia/Kolkata";

export function median(values) {
  const rows = values.filter((value) => Number.isFinite(value)).sort((a, b) => a - b);
  if (!rows.length) return null;
  const mid = Math.floor(rows.length / 2);
  return rows.length % 2 ? rows[mid] : Math.round((rows[mid - 1] + rows[mid]) / 2);
}

export function istClock(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return null;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: IST,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).formatToParts(new Date(ms));
  const hour = Number(parts.find((part) => part.type === "hour")?.value);
  const minute = Number(parts.find((part) => part.type === "minute")?.value);
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return null;
  return { hour, minute, minutes: hour * 60 + minute };
}

export function clockLabel(clock) {
  if (!clock) return "";
  return `${String(clock.hour).padStart(2, "0")}:${String(clock.minute).padStart(2, "0")}`;
}

export function atIst(dayKey, hour, minute) {
  const stamp = Date.parse(`${dayKey}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00+05:30`);
  return Number.isFinite(stamp) ? stamp : null;
}

export function shiftDay(dayKey, delta) {
  const stamp = Date.parse(`${dayKey}T12:00:00+05:30`) + delta * 86400000;
  return new Date(stamp).toLocaleDateString("en-CA", { timeZone: IST });
}

export function nextOccurrence(hour, minute, now = Date.now()) {
  const today = istDayKey(new Date(now));
  let at = atIst(today, hour, minute);
  if (at == null) return null;
  if (at <= now + 60_000) at = atIst(shiftDay(today, 1), hour, minute);
  return at;
}

export function sleepDebt(nights = []) {
  const rows = (Array.isArray(nights) ? nights : [])
    .map((night) => Number(night?.durationMin))
    .filter((value) => Number.isFinite(value) && value > 0);
  if (rows.length < 3) {
    return { ready: false, message: "Collecting data. Sleep debt needs 3 recorded nights." };
  }
  const need = median(rows);
  const recent = rows.slice(-14);
  const debtMin = recent.reduce((sum, value) => sum + Math.max(0, need - value), 0);
  return { ready: true, needMin: need, debtMin, nights: recent.length };
}

export function socialMinutes(usage) {
  if (!usage?.hasPermission) return null;
  const apps = Array.isArray(usage.apps) ? usage.apps : [];
  const social = apps.filter((app) => app.social).reduce((sum, app) => sum + Number(app.minutes || 0), 0);
  if (social > 0) return social;
  if (Number.isFinite(usage.socialShare) && Number.isFinite(usage.todayMin)) {
    return Math.round(usage.socialShare * usage.todayMin);
  }
  return usage.todayMin === 0 ? 0 : null;
}

export function buildActionRules(input = {}, now = Date.now()) {
  const snap = input.snapshot || {};
  const usage = snap.usage || {};
  const nights = Array.isArray(snap.sleep) ? snap.sleep : [];
  const passive = snap.passive || {};
  const clusters = snap.auto?.clusters || [];
  const habits = snap.auto?.habits || [];
  const visits = Array.isArray(snap.visits) ? snap.visits : [];
  const actions = [];
  const debt = sleepDebt(nights);
  const bed = median(nights.map((night) => istClock(night.sleepAt)?.minutes).filter((value) => value != null));
  const wake = median(nights.map((night) => istClock(night.wakeAt)?.minutes).filter((value) => value != null));

  if (debt.ready && debt.debtMin >= 60 && bed != null) {
    const wind = ((bed - 45) + 1440) % 1440;
    actions.push(rule("sleep_winddown", "sleep", "Wind-down reminder", `Sleep debt is ${debt.debtMin} min against your ${debt.needMin} min median. Wind down at ${clockFromMinutes(wind)}.`, {
      kind: "reminder",
      title: "Wind down. Sleep debt is open.",
      at: nextOccurrence(Math.floor(wind / 60), wind % 60, now)
    }));
    actions.push(rule("sleep_bedtime", "sleep", "Suggested bedtime", `Your recorded bedtime median is ${clockFromMinutes(bed)}.`, {
      kind: "reminder",
      title: `Bedtime ${clockFromMinutes(bed)}`,
      at: nextOccurrence(Math.floor(bed / 60), bed % 60, now)
    }));
  }
  if (debt.ready && debt.debtMin >= 60 && wake != null) {
    actions.push(rule("sleep_alarm", "sleep", "Wake alarm", `Set the clock for your usual wake time ${clockFromMinutes(wake)}.`, {
      kind: "alarm",
      hour: Math.floor(wake / 60),
      minute: wake % 60,
      message: "SHADOW wake"
    }));
  }

  const social = socialMinutes(usage);
  const share = usage.hasPermission && Number.isFinite(usage.socialShare) ? usage.socialShare : null;
  if (social != null && (social >= 60 || (share != null && share >= 0.4))) {
    const top = (usage.apps || []).find((app) => app.social);
    const peak = Number.isFinite(usage.peakSocialHour) && usage.peakSocialHour >= 0 ? usage.peakSocialHour : 21;
    actions.push(rule("social_focus_plan", "social", "Focus plan", `${social} min in social apps today. Save a short focus plan.`, {
      kind: "note",
      text: `Focus plan: social apps are at ${social} min${top ? `, led by ${top.label}` : ""}. Pause reels at ${String(peak).padStart(2, "0")}:00 and keep the next block for one task.`
    }));
    actions.push(rule("social_nudge", "social", "Nudge timer", `Nudge at ${String(peak).padStart(2, "0")}:00, the recorded social peak.`, {
      kind: "reminder",
      title: "Pause social apps for 10 minutes.",
      at: nextOccurrence(peak, 0, now)
    }));
    actions.push(rule("social_app_limit", "social", "App limit", "Open Digital Wellbeing to set the system app timer.", {
      kind: "wellbeing"
    }));
  }

  const steps = finite(passive.steps);
  const stepMedian = finite(input.stepMedian ?? snap.auto?.stepMedian);
  const stillMin = finite(passive.stillMin);
  if ((steps != null && stepMedian != null && steps < stepMedian / 2) || (stillMin != null && stillMin >= 90)) {
    const why = steps != null && stepMedian != null && steps < stepMedian / 2
      ? `Steps are ${steps}, under half of your ${stepMedian} median.`
      : `Still time is ${stillMin} min.`;
    actions.push(rule("sedentary_walk", "movement", "Walk reminder", why, {
      kind: "reminder",
      title: "Walk for 10 minutes.",
      at: now + 15 * 60 * 1000
    }));
  }

  if (habits.length && (visits.length >= 3 || nights.length >= 3)) {
    const hour = habitHour(visits, usage);
    actions.push(rule("habit_reminder", "habits", "Habit reminder", `${habits[0]} Reminder at ${String(hour).padStart(2, "0")}:00.`, {
      kind: "reminder",
      title: `Habit: ${String(habits[0]).slice(0, 80)}`,
      at: nextOccurrence(hour, 0, now),
      streakNote: habits[0]
    }));
  }

  const events = Array.isArray(passive.calendar) ? passive.calendar : [];
  if (events.length >= 3) {
    const titles = events.slice(0, 4).map((event) => event.title || event.name).filter(Boolean);
    actions.push(rule("calendar_prep", "calendar", "Morning prep brief", `${events.length} calendar events today.`, {
      kind: "reminder",
      title: `Prep: ${titles.join(", ") || `${events.length} events today`}`,
      at: morningBriefAt(now)
    }));
  }

  for (const cluster of clusters) {
    if (!["Home", "Work"].includes(cluster.label)) continue;
    if (!Number.isFinite(cluster.lat) || !Number.isFinite(cluster.lon)) continue;
    actions.push(rule("place_arrive", "places", `Arrive ${cluster.label}`, `Remind on arrival at ${cluster.name || cluster.label}.`, {
      kind: "geofence",
      transition: "enter",
      label: cluster.label,
      name: cluster.name || cluster.label,
      lat: cluster.lat,
      lon: cluster.lon,
      title: `You arrived at ${cluster.name || cluster.label}.`
    }));
    actions.push(rule("place_leave", "places", `Leave ${cluster.label}`, `Remind on leaving ${cluster.name || cluster.label}.`, {
      kind: "geofence",
      transition: "exit",
      label: cluster.label,
      name: cluster.name || cluster.label,
      lat: cluster.lat,
      lon: cluster.lon,
      title: `You left ${cluster.name || cluster.label}.`
    }));
  }

  const spent = finite(input.spentToday);
  const usual = finite(input.usualDailySpend);
  if (spent != null && usual != null && usual > 0 && spent > usual) {
    actions.push(rule("budget_alert", "budget", "Budget alert", `Today's spend ₹${Math.round(spent)} is above your usual ₹${Math.round(usual)}.`, {
      kind: "alert",
      title: "Spend is above your usual day",
      body: `Today ₹${Math.round(spent)}. Usual day ₹${Math.round(usual)}.`
    }));
  }

  const plan = nextDayPlan(input, now);
  if (plan.ready) {
    actions.push(rule("next_day_plan", "plan", "Next-day plan", plan.summary, {
      kind: "plan",
      items: plan.items
    }));
  }

  const goals = autoGoals(input);
  if (goals.length) {
    actions.push(rule("auto_goal", "goals", "Auto goal", goals[0].title, {
      kind: "goal",
      goals
    }));
  }

  return actions;
}

export function nextDayPlan(input = {}, now = Date.now()) {
  const snap = input.snapshot || {};
  const nights = Array.isArray(snap.sleep) ? snap.sleep : [];
  const items = [];
  const bed = median(nights.map((night) => istClock(night.sleepAt)?.minutes).filter((value) => value != null));
  const wake = median(nights.map((night) => istClock(night.wakeAt)?.minutes).filter((value) => value != null));
  if (nights.length >= 3 && wake != null) {
    items.push({ title: `Wake ${clockFromMinutes(wake)}`, hour: Math.floor(wake / 60), minute: wake % 60 });
  }
  const events = snap.passive?.calendar || [];
  if (events.length >= 3) {
    items.push({ title: "Morning prep for a heavy calendar", hour: 8, minute: 0 });
  }
  const steps = finite(snap.passive?.steps);
  const stepMedian = finite(input.stepMedian ?? snap.auto?.stepMedian);
  if (steps != null && stepMedian != null && steps < stepMedian) {
    items.push({ title: "Walk before the evening screen peak", hour: 18, minute: 30 });
  }
  if (nights.length >= 3 && bed != null) {
    const wind = ((bed - 45) + 1440) % 1440;
    items.push({ title: `Wind down ${clockFromMinutes(wind)}`, hour: Math.floor(wind / 60), minute: wind % 60 });
  }
  if (items.length < 2) {
    return { ready: false, message: "Collecting data. A next-day plan needs a repeated sleep or day pattern." };
  }
  const tomorrow = shiftDay(istDayKey(new Date(now)), 1);
  return {
    ready: true,
    day: tomorrow,
    items: items.map((item) => ({ ...item, at: atIst(tomorrow, item.hour, item.minute) })),
    summary: items.map((item) => item.title).join(" · ")
  };
}

export function autoGoals(input = {}) {
  const snap = input.snapshot || {};
  const nights = Array.isArray(snap.sleep) ? snap.sleep : [];
  const goals = [];
  const debt = sleepDebt(nights);
  if (debt.ready && debt.debtMin >= 60) {
    goals.push({ area: "health", title: `Sleep near your ${debt.needMin} min median`, target: debt.needMin, metric: "sleepMin" });
  }
  const social = socialMinutes(snap.usage);
  if (social != null && social >= 60) {
    goals.push({ area: "mindset", title: "Keep social apps under 60 min", target: 60, metric: "socialMin" });
  }
  const steps = finite(snap.passive?.steps);
  const stepMedian = finite(input.stepMedian ?? snap.auto?.stepMedian);
  if (steps != null && stepMedian != null && steps < stepMedian) {
    goals.push({ area: "fitness", title: `Reach your ${stepMedian} step median`, target: stepMedian, metric: "steps" });
  }
  const spent = finite(input.spentToday);
  const usual = finite(input.usualDailySpend);
  if (spent != null && usual != null && spent > usual) {
    goals.push({ area: "money", title: `Keep a day near ₹${Math.round(usual)}`, target: Math.round(usual), metric: "spend" });
  }
  return goals;
}

export function lifeScores(snapshot = {}, money = {}) {
  const nights = Array.isArray(snapshot.sleep) ? snapshot.sleep : [];
  const last = nights.at(-1);
  const usage = snapshot.usage || {};
  const social = socialMinutes(usage);
  const steps = finite(snapshot.passive?.steps);
  const places = Array.isArray(snapshot.visits) ? snapshot.visits.length : null;
  const sleep = last && Number.isFinite(last.durationMin) ? clampScore(last.durationMin, 450) : null;
  const focus = usage.hasPermission && social != null && Number.isFinite(usage.todayMin)
    ? clampScore(Math.max(0, usage.todayMin - social), 90)
    : null;
  const movement = steps != null ? clampScore(steps, 6000) : (places ? clampScore(places, 3) : null);
  const parts = [sleep, focus, movement].filter((value) => value != null);
  const balance = parts.length >= 2 ? Math.round(parts.reduce((sum, value) => sum + value, 0) / parts.length) : null;
  return {
    sleep,
    focus,
    movement,
    balance,
    spend: finite(money.spentToday),
    ready: parts.length > 0
  };
}

export function storyCards(snapshot = {}, money = {}, range = "day") {
  const scores = lifeScores(snapshot, money);
  const cards = [];
  const last = snapshot.sleep?.at?.(-1);
  if (last?.durationMin) {
    cards.push({ kicker: "SLEEP", title: `${last.durationMin} min`, body: `${last.sleepIst || ""} → ${last.wakeIst || ""}`.trim(), source: last.source || "recorded night" });
  }
  if (snapshot.usage?.hasPermission && Number.isFinite(snapshot.usage.todayMin)) {
    cards.push({ kicker: "SCREEN", title: `${snapshot.usage.todayMin} min`, body: snapshot.usage.topApp ? `Top app ${snapshot.usage.topApp}` : "Foreground time recorded today.", source: "usage" });
  }
  if (finite(snapshot.passive?.steps) != null) {
    cards.push({ kicker: "STEPS", title: `${snapshot.passive.steps}`, body: "Steps recorded on this phone.", source: snapshot.passive.stepSource || "steps" });
  }
  if (snapshot.visits?.length) {
    const names = snapshot.visits.map((visit) => visit.label || visit.place).filter(Boolean).slice(0, 3);
    cards.push({ kicker: "PLACES", title: `${snapshot.visits.length} stops`, body: names.join(" · ") || "Places recorded today.", source: "location" });
  }
  if (finite(money.spentToday) != null && money.spentToday > 0) {
    cards.push({ kicker: "SPEND", title: `₹${Math.round(money.spentToday)}`, body: "From the expense tracker on this device.", source: "expenses" });
  }
  if (scores.balance != null) {
    cards.push({ kicker: "BALANCE", title: `${scores.balance}`, body: "Average of the rings that have real data.", source: "life os" });
  }
  if (!cards.length) {
    return { ready: false, range, message: "Collecting data. Story cards appear after sleep, usage, steps, places, or spend is recorded." };
  }
  return { ready: true, range, cards };
}

export function wrappedMonth(snapshot = {}, money = {}, history = []) {
  const nights = Array.isArray(history) && history.length ? history : (snapshot.sleep || []);
  const sleepMin = nights.map((night) => Number(night.durationMin)).filter((value) => Number.isFinite(value) && value > 0);
  const places = new Set((snapshot.visits || []).map((visit) => visit.label || visit.place).filter(Boolean));
  if (sleepMin.length < 3 && !snapshot.usage?.hasPermission && !places.size && !(money.monthSpend > 0)) {
    return { ready: false, message: "Collecting data. Wrapped needs a few recorded days this month." };
  }
  return {
    ready: true,
    nights: sleepMin.length,
    sleepMedian: median(sleepMin),
    screenMin: snapshot.usage?.hasPermission ? snapshot.usage.weekMin || snapshot.usage.todayMin : null,
    places: places.size || null,
    spend: money.monthSpend > 0 ? money.monthSpend : null
  };
}

export function questionRange(question, now = new Date()) {
  const q = String(question || "").toLowerCase();
  if (/\b(kal|yesterday)\b/.test(q)) return { id: "yesterday", day: shiftDay(istDayKey(now), -1), label: "Kal" };
  if (/\b(hafte|hafta|week)\b/.test(q)) return { id: "week", day: istDayKey(now), label: "Is hafte" };
  return { id: "today", day: istDayKey(now), label: "Aaj" };
}

export function answerLifeQuestion(question, snapshot = {}, money = {}, now = new Date()) {
  const q = String(question || "").toLowerCase();
  const range = questionRange(q, now);
  if (/neend|sleep|soya|soyi/.test(q)) return answerSleep(snapshot, range);
  if (/step|chal|walk|movement/.test(q)) return answerSteps(snapshot, range);
  if (/jagah|place|kahan|location|gaya|gayi/.test(q)) return answerPlaces(snapshot, range);
  if (/mood|mann|mood kaisa/.test(q)) return answerMood(snapshot, range);
  if (/focus|reels|social|screen/.test(q)) return answerScreen(snapshot, range);
  if (/kharcha|spend|paisa|budget/.test(q)) {
    const spent = finite(money.spentToday);
    return spent == null ? "Aaj ka koi expense record nahi hai." : `Aaj ₹${Math.round(spent)} spend record hua.`;
  }
  if (/score|balance|life os|kaisa raha/.test(q)) {
    const scores = lifeScores(snapshot, money);
    if (!scores.ready) return "Life score ke liye sleep, screen time, ya steps ka recorded data chahiye.";
    return `Life balance ${scores.balance ?? "collecting"}. Sleep ${scores.sleep ?? "collecting"}, focus ${scores.focus ?? "collecting"}, movement ${scores.movement ?? "collecting"}.`;
  }
  return null;
}

function answerSleep(snapshot, range) {
  const nights = Array.isArray(snapshot.sleep) ? snapshot.sleep : [];
  if (!nights.length) return "Sleep batane ke liye kam se kam ek recorded night chahiye.";
  if (range.id === "week") {
    const week = nights.slice(-7);
    const avg = Math.round(week.reduce((sum, night) => sum + Number(night.durationMin || 0), 0) / week.length);
    return `Is hafte ${week.length} recorded nights, average ${avg} min.`;
  }
  const night = nights.find((row) => row.day === range.day) || (range.id === "today" ? nights.at(-1) : null);
  if (!night || !Number.isFinite(Number(night.durationMin))) {
    return `${range.label} ki sleep record nahi hui. Ek aur recorded night chahiye.`;
  }
  return `${range.label} sleep ${night.durationMin} min, ${night.sleepIst || ""} se ${night.wakeIst || ""}.`.replace(/\s+/g, " ").trim();
}

function answerSteps(snapshot, range) {
  if (range.id === "today") {
    const steps = finite(snapshot.passive?.steps);
    return steps == null ? "Steps ke liye Activity permission aur aaj ka step record chahiye." : `Aaj ${steps} steps record hue.`;
  }
  const history = Array.isArray(snapshot.stepHistory) ? snapshot.stepHistory : [];
  if (range.id === "yesterday") {
    const row = history.find((item) => item.day === range.day);
    return row ? `Kal ${row.steps} steps record hue.` : "Kal ke steps abhi save nahi hue. Activity permission ke baad ek din ka record chahiye.";
  }
  if (!history.length) return "Is hafte ke steps ke liye Activity permission aur recorded din chahiye.";
  const total = history.reduce((sum, row) => sum + Number(row.steps || 0), 0);
  return `Is hafte ${history.length} recorded din, ${total} steps.`;
}

function answerScreen(snapshot, range) {
  if (range.id === "today") {
    if (!snapshot.usage?.hasPermission) return "Screen time ke liye Usage access chahiye.";
    if (!Number.isFinite(snapshot.usage.todayMin)) return "Aaj ka screen time abhi record nahi hua.";
    const social = socialMinutes(snapshot.usage);
    return `Aaj screen ${snapshot.usage.todayMin} min${social == null ? "" : `, social apps ${social} min`}.`;
  }
  const rows = Array.isArray(snapshot.usageHistory) ? snapshot.usageHistory : [];
  if (!snapshot.usage?.hasPermission && !rows.length) return "Screen time ke liye Usage access chahiye.";
  if (range.id === "yesterday") {
    const row = rows.find((item) => item.day === range.day);
    return row ? `Kal screen ${row.minutes} min.` : "Kal ka screen time save nahi hua. Usage access ke baad ek din ka record chahiye.";
  }
  if (!rows.length) return "Is hafte ka screen time abhi record nahi hua. Usage access chahiye.";
  const total = rows.reduce((sum, row) => sum + Number(row.minutes || 0), 0);
  return `Is hafte ${rows.length} recorded din, screen ${total} min.`;
}

function answerPlaces(snapshot, range) {
  const today = Array.isArray(snapshot.visits) ? snapshot.visits : [];
  const cutoff = shiftDay(range.day, range.id === "week" ? -6 : 0);
  const week = (Array.isArray(snapshot.visitWeek) ? snapshot.visitWeek : today)
    .filter((visit) => !visit.day || visit.day >= cutoff);
  const rows = range.id === "today" ? today : range.id === "yesterday" ? week.filter((visit) => visit.day === range.day) : week;
  if (!rows.length) return `${range.label} ki jagah record nahi hui. Location permission aur ek recorded visit chahiye.`;
  const names = [...new Set(rows.map((visit) => visit.label || visit.place).filter(Boolean))].slice(0, 4);
  return `${range.label} ${rows.length} stops${names.length ? `: ${names.join(", ")}` : ""}.`;
}

function answerMood(snapshot, range) {
  const mood = snapshot.mood || snapshot.auto?.mood;
  if (range.id !== "today") return `${range.label} ka mood history abhi save nahi hota. Aaj ka mood poochho.`;
  if (!mood || !mood.confidence) return "Aaj ka mood estimate ke liye sleep, screen, ya steps ka recorded signal chahiye.";
  return `Aaj mood ${mood.label}, confidence ${mood.confidence}%.`;
}

export function hourBuckets(snapshot = {}) {
  const hours = snapshot.usage?.hours;
  if (Array.isArray(hours) && hours.length === 24 && hours.some((value) => Number(value) > 0)) {
    return hours.map((value) => Number(value) || 0);
  }
  return null;
}

function rule(id, type, title, why, execute) {
  return { id, type, title, why, execute };
}

function clockFromMinutes(total) {
  const minutes = ((total % 1440) + 1440) % 1440;
  return clockLabel({ hour: Math.floor(minutes / 60), minute: minutes % 60 });
}

function habitHour(visits, usage) {
  const hours = visits.map((visit) => istClock(visit.arrivedAt)?.hour).filter((hour) => hour != null);
  const fromVisits = median(hours);
  if (fromVisits != null) return fromVisits;
  if (Number.isFinite(usage.peakSocialHour) && usage.peakSocialHour >= 0) return usage.peakSocialHour;
  return 20;
}

function morningBriefAt(now) {
  const today = istDayKey(new Date(now));
  const morning = atIst(today, 8, 0);
  if (morning != null && morning > now + 60_000) return morning;
  return now + 10 * 60 * 1000;
}

function clampScore(value, target) {
  return Math.max(0, Math.min(100, Math.round((Number(value) / target) * 100)));
}

function finite(value) {
  return Number.isFinite(Number(value)) ? Number(value) : null;
}
