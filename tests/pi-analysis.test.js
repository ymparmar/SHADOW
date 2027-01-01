import test from "node:test";
import assert from "node:assert/strict";
import { analyzeLife, answerAnalysis } from "../public/js/pi-analysis.js";

test("life analysis refuses to invent a profile", () => {
  const empty = analyzeLife({ daysRecorded: 1 });
  assert.equal(empty.ready, false);
  assert.equal(empty.daysNeeded, 2);
  assert.match(empty.message, /Not enough data yet/);
});

test("life analysis ranks real most, least, and improvements", () => {
  const analysis = analyzeLife({
    daysRecorded: 8,
    apps: [
      { name: "Instagram", minutes: 160 },
      { name: "Books", minutes: 10 }
    ],
    places: [{ name: "Home", minutes: 400 }, { name: "Market", minutes: 20 }],
    spendCategories: [{ name: "food", amount: 400 }, { name: "travel", amount: 80 }],
    sleepMin: 400,
    weekdaySleepMin: 370,
    focusMin: 100,
    socialMin: 160,
    placesCount: 2,
    places: 2,
    spendDays: 4,
    learnMin: 0,
    instagramOverMin: 45,
    instagramPeak: "11 PM-1 AM",
    rhythm: { wake: "07:10", sleep: "23:40", peakHour: 23, activeMin: 300, idleMin: 500 },
    screenThisWeek: 900,
    screenLastWeek: 800
  });
  assert.equal(analysis.ready, true);
  assert.equal(analysis.most.app.name, "Instagram");
  assert.equal(analysis.least.app.name, "Books");
  assert.match(analysis.improvements[0].text, /Sleep 1h 20m more/);
  assert.match(analysis.improvements.map((row) => row.text).join(" "), /Cut Instagram 45m/);
  assert.match(analysis.improvements.map((row) => row.text).join(" "), /0 min this week/);
  assert.equal(analysis.trends.ready, false);
  assert.equal(analysis.balance.find((row) => row.id === "learning").score, 0);
  assert.match(answerAnalysis("main kya sabse zyada karta hoon", analysis), /Instagram/);
  assert.match(answerAnalysis("kya improve karun", analysis), /Sleep/);
});
