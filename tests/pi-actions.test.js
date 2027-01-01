import test from "node:test";
import assert from "node:assert/strict";
import {
  ACTION_RULES,
  answerLifeQuestion,
  autoGoals,
  buildActionRules,
  lifeScores,
  nextDayPlan,
  sleepDebt,
  storyCards,
  wrappedMonth
} from "../public/js/pi-actions.js";

const NOW = Date.parse("2027-01-01T10:00:00+05:30");

function night(day, durationMin, sleepHour, wakeHour) {
  return {
    day,
    durationMin,
    sleepAt: Date.parse(`${day}T${String(sleepHour).padStart(2, "0")}:30:00+05:30`),
    wakeAt: Date.parse(`${day}T${String(wakeHour).padStart(2, "0")}:00:00+05:30`),
    sleepIst: `${sleepHour}:30`,
    wakeIst: `${wakeHour}:00`,
    source: "heuristic"
  };
}

const rich = {
  snapshot: {
    sleep: [
      night("2026-12-29", 500, 23, 7),
      night("2026-12-30", 300, 1, 6),
      night("2026-12-31", 320, 1, 6)
    ],
    usage: {
      hasPermission: true,
      todayMin: 180,
      weekMin: 900,
      socialShare: 0.5,
      peakSocialHour: 22,
      topApp: "Instagram",
      hours: Array.from({ length: 24 }, (_, hour) => (hour === 22 ? 40 : 2)),
      apps: [{ label: "Instagram", minutes: 90, social: true }]
    },
    visits: [
      { label: "Home", place: "Home", arrivedAt: Date.parse("2027-01-01T08:00:00+05:30"), lat: 28.6, lon: 77.2 },
      { label: "Work", place: "Work", arrivedAt: Date.parse("2027-01-01T10:00:00+05:30"), lat: 28.61, lon: 77.21 },
      { label: "Home", place: "Home", arrivedAt: Date.parse("2027-01-01T19:00:00+05:30"), lat: 28.6, lon: 77.2 }
    ],
    passive: {
      steps: 1200,
      stillMin: 120,
      calendar: [{ title: "Standup" }, { title: "Review" }, { title: "Call" }]
    },
    auto: {
      stepMedian: 5000,
      habits: ["Home visited 4 times."],
      clusters: [
        { label: "Home", name: "Home", lat: 28.6, lon: 77.2 },
        { label: "Work", name: "Office", lat: 28.61, lon: 77.21 }
      ]
    }
  },
  spentToday: 800,
  usualDailySpend: 300,
  stepMedian: 5000
};

test("sleep debt waits for three recorded nights and uses the personal median", () => {
  assert.equal(sleepDebt([{ durationMin: 400 }]).ready, false);
  const debt = sleepDebt(rich.snapshot.sleep);
  assert.equal(debt.ready, true);
  assert.equal(debt.needMin, 320);
  assert.equal(debt.debtMin, 20);
});

test("every action rule can fire from real signals and stays quiet without them", () => {
  const empty = buildActionRules({ snapshot: {} }, NOW);
  assert.equal(empty.length, 0);
  const shortSleep = {
    ...rich,
    snapshot: {
      ...rich.snapshot,
      sleep: [
        night("2026-12-29", 480, 23, 7),
        night("2026-12-30", 480, 23, 7),
        night("2026-12-31", 300, 1, 6)
      ]
    }
  };
  const ids = buildActionRules(shortSleep, NOW).map((row) => row.id);
  for (const id of ACTION_RULES) {
    assert.ok(ids.includes(id), `missing rule ${id}`);
  }
  const wind = buildActionRules(shortSleep, NOW).find((row) => row.id === "sleep_winddown");
  assert.equal(wind.execute.kind, "reminder");
  assert.ok(wind.execute.at > NOW);
  const alarm = buildActionRules(shortSleep, NOW).find((row) => row.id === "sleep_alarm");
  assert.equal(alarm.execute.kind, "alarm");
  assert.equal(alarm.execute.hour, 7);
});

test("social, walk, calendar, place, and budget rules use measured thresholds", () => {
  const rows = buildActionRules(rich, NOW);
  assert.equal(rows.find((row) => row.id === "social_nudge").execute.kind, "reminder");
  assert.equal(rows.find((row) => row.id === "social_app_limit").execute.kind, "wellbeing");
  assert.match(rows.find((row) => row.id === "sedentary_walk").why, /1200/);
  assert.match(rows.find((row) => row.id === "calendar_prep").why, /3 calendar/);
  assert.equal(rows.filter((row) => row.id === "place_arrive").length, 2);
  assert.equal(rows.find((row) => row.id === "budget_alert").execute.kind, "alert");
  const calm = buildActionRules({
    snapshot: {
      usage: { hasPermission: true, todayMin: 40, socialShare: 0.1, apps: [{ label: "Notes", minutes: 10, social: false }] },
      passive: { steps: 8000, stillMin: 10, calendar: [{ title: "One" }] },
      auto: { stepMedian: 5000, habits: [], clusters: [] },
      visits: []
    },
    spentToday: 100,
    usualDailySpend: 300,
    stepMedian: 5000
  }, NOW);
  assert.equal(calm.some((row) => row.type === "social" || row.id === "sedentary_walk" || row.id === "budget_alert"), false);
});

test("next-day plan and auto goals stay empty until a pattern exists", () => {
  assert.equal(nextDayPlan({ snapshot: {} }, NOW).ready, false);
  const plan = nextDayPlan(rich, NOW);
  assert.equal(plan.ready, true);
  assert.ok(plan.items.length >= 2);
  assert.equal(autoGoals({ snapshot: {} }).length, 0);
  assert.ok(autoGoals(rich).some((goal) => goal.area === "fitness"));
});

test("scores, stories, wrapped, and chat answers refuse missing data", () => {
  assert.equal(lifeScores({}).ready, false);
  assert.equal(storyCards({}).ready, false);
  assert.equal(wrappedMonth({}).ready, false);
  assert.match(answerLifeQuestion("meri neend kaisi rahi is hafte", {}), /recorded night/);
  assert.match(answerLifeQuestion("aaj ke steps", {}), /Activity permission/);
  assert.match(answerLifeQuestion("aaj screen time", {}), /Usage access/);
  assert.match(answerLifeQuestion("aaj kahan gaya", {}), /Location permission/);
  assert.match(answerLifeQuestion("mood kaisa hai aaj", {}), /mood estimate/);
  const scores = lifeScores(rich.snapshot, rich);
  assert.equal(scores.ready, true);
  assert.ok(scores.sleep > 0);
  const story = storyCards(rich.snapshot, rich);
  assert.equal(story.ready, true);
  assert.ok(story.cards.some((card) => card.kicker === "SLEEP"));
  assert.match(answerLifeQuestion("meri neend kaisi rahi is hafte", rich.snapshot), /recorded nights/);
  assert.match(answerLifeQuestion("aaj ke steps", rich.snapshot), /1200 steps/);
  assert.match(answerLifeQuestion("aaj screen time", rich.snapshot), /180 min/);
  assert.match(answerLifeQuestion("aaj kahan gaya", rich.snapshot), /Home/);
  const wrapped = wrappedMonth(rich.snapshot, { monthSpend: 1200 });
  assert.equal(wrapped.ready, true);
  assert.equal(wrapped.sleepMedian, 320);
});
