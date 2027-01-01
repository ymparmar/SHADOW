import { istDayKey } from "./ist.js";

export const GOAL_AREAS = ["health", "fitness", "career", "money", "learning", "relationships", "mindset", "habits"];

export function goalProgress(goal, signals = {}) {
  if (!goal?.target || goal.target <= 0) return { ready: false, message: "Set a measurable target first." };
  const current = signalValue(goal.area, signals);
  if (current == null) return { ready: false, message: "Not enough data yet for this goal." };
  const pct = Math.max(0, Math.min(100, Math.round((current / goal.target) * 100)));
  return { ready: true, current, target: goal.target, pct, done: current >= goal.target };
}

export function habitStreak(checkins = [], today = istDayKey()) {
  const days = new Set(checkins);
  let streak = 0;
  let cursor = today;
  if (!days.has(cursor)) cursor = shiftDay(cursor, -1);
  while (days.has(cursor)) {
    streak += 1;
    cursor = shiftDay(cursor, -1);
  }
  return streak;
}

export function autoHabitDone(habit, signals = {}) {
  if (habit?.auto === "learn" && Number(signals.learnMin) > 0) return true;
  if (habit?.auto === "screen" && Number.isFinite(signals.screenMin) && Number.isFinite(habit.limitMin)) {
    return signals.screenMin <= habit.limitMin;
  }
  if (habit?.auto === "move" && Number(signals.places) > 0) return true;
  return false;
}

export function growthCoach(analysis, goals = [], signals = {}) {
  if (!goals.length) {
    return { ready: false, message: "Collecting data. Goals appear automatically from your trends." };
  }
  const helping = [];
  const blocking = [];
  for (const goal of goals) {
    const progress = goalProgress(goal, signals);
    if (progress.ready && progress.pct >= 70) helping.push(`${goal.title} is at ${progress.pct}%.`);
    if (progress.ready && progress.pct < 40) blocking.push(`${goal.title} is at ${progress.pct}%.`);
    if (!progress.ready) blocking.push(`${goal.title}: ${progress.message}`);
  }
  const next = analysis?.improvements?.[0]?.text || goals[0].nextStep || `Take one small step on ${goals[0].title}.`;
  return { ready: true, helping, blocking, next };
}

export function weeklyGrowthReport({ goals = [], habits = [], journal = [], reflections = [] } = {}) {
  if (!goals.length && !habits.length && !journal.length) {
    return { ready: false, message: "Weekly growth report needs a goal, habit, or journal entry." };
  }
  const checked = habits.reduce((sum, habit) => sum + (habit.days || []).length, 0);
  const moods = journal.map((row) => Number(row.mood)).filter((value) => Number.isFinite(value));
  const moodAvg = moods.length ? Math.round((moods.reduce((sum, value) => sum + value, 0) / moods.length) * 10) / 10 : null;
  return {
    ready: true,
    goals: goals.length,
    habitChecks: checked,
    journalDays: journal.length,
    moodAvg,
    reflection: reflections[0]?.text || "",
    text: `${goals.length} goals, ${checked} habit checks, ${journal.length} journal days${moodAvg == null ? "" : `, mood average ${moodAvg}`}.`
  };
}

export function milestoneFor(streak) {
  if (streak >= 30) return "30-day streak";
  if (streak >= 7) return "7-day streak";
  if (streak >= 3) return "3-day streak";
  return "";
}

export function learnForGoal(goal, catalog = []) {
  const area = String(goal?.area || "");
  const words = {
    learning: /learn|study|book|skill/i,
    career: /career|work|skill|business/i,
    money: /money|saving|finance/i,
    health: /health|sleep|food/i,
    fitness: /fitness|move|walk/i,
    mindset: /mind|habit|focus/i,
    relationships: /relation|family|friend/i,
    habits: /habit|routine/i
  };
  const pattern = words[area] || /./;
  return catalog.filter((item) => pattern.test(`${item.title || ""} ${item.category || ""} ${item.note || ""}`)).slice(0, 3);
}

function signalValue(area, signals) {
  if (area === "learning") return finite(signals.learnMin);
  if (area === "fitness" || area === "health") return finite(signals.places ?? signals.moveMin);
  if (area === "money") return finite(signals.saved);
  if (area === "habits") return finite(signals.habitDays);
  if (area === "mindset") return finite(signals.journalDays);
  return finite(signals[area]);
}

function finite(value) {
  return Number.isFinite(Number(value)) ? Number(value) : null;
}

function shiftDay(day, delta) {
  const stamp = Date.parse(`${day}T12:00:00+05:30`) + delta * 86400000;
  return new Date(stamp).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}
