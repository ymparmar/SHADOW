import test from "node:test";
import assert from "node:assert/strict";
import { autoHabitDone, goalProgress, habitStreak, learnForGoal, milestoneFor, weeklyGrowthReport } from "../public/js/pi-growth.js";

test("goal progress uses real signals and refuses missing data", () => {
  const goal = { area: "learning", target: 60, title: "Read" };
  assert.equal(goalProgress(goal, {}).ready, false);
  const progress = goalProgress(goal, { learnMin: 30 });
  assert.equal(progress.pct, 50);
  assert.equal(progress.done, false);
});

test("habit streaks count consecutive days and auto checks", () => {
  assert.equal(habitStreak(["2027-01-01", "2026-12-31", "2026-12-30"], "2027-01-01"), 3);
  assert.equal(habitStreak(["2026-12-30"], "2027-01-01"), 0);
  assert.equal(milestoneFor(7), "7-day streak");
  assert.equal(autoHabitDone({ auto: "learn" }, { learnMin: 12 }), true);
  assert.equal(autoHabitDone({ auto: "screen", limitMin: 120 }, { screenMin: 180 }), false);
});

test("weekly growth report stays empty until real entries exist", () => {
  assert.equal(weeklyGrowthReport({}).ready, false);
  const report = weeklyGrowthReport({
    goals: [{ title: "Read" }],
    habits: [{ days: ["2027-01-01", "2026-12-31"] }],
    journal: [{ mood: 5 }, { mood: 3 }]
  });
  assert.equal(report.ready, true);
  assert.equal(report.habitChecks, 2);
  assert.equal(report.moodAvg, 4);
});

test("learn recommendations stay inside the given catalog", () => {
  const picks = learnForGoal({ area: "learning" }, [
    { title: "Study skills", category: "learning" },
    { title: "Market news", category: "trade" }
  ]);
  assert.equal(picks.length, 1);
  assert.equal(picks[0].title, "Study skills");
});
