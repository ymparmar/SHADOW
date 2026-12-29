import test from "node:test";
import assert from "node:assert/strict";
import {
  billReminderHits,
  daysUntil,
  dueCountdownLabel,
  nextDueDate,
  reminderMilestone
} from "../public/js/bill-engine.js";

test("due-date engine counts IST days and labels countdowns", () => {
  assert.equal(daysUntil("2026-12-31", "2026-12-28"), 3);
  assert.equal(daysUntil("2026-12-28", "2026-12-28"), 0);
  assert.equal(daysUntil("2026-12-20", "2026-12-28"), -8);
  assert.equal(dueCountdownLabel("2027-01-01", "2026-12-28"), "Due in 4 days");
  assert.equal(dueCountdownLabel("2026-12-28", "2026-12-28"), "Due today");
  assert.equal(dueCountdownLabel("2026-12-26", "2026-12-28"), "2 days overdue");
});

test("reminder milestones fire at 3 days, 1 day, due day, and overdue", () => {
  assert.equal(reminderMilestone("2026-12-31", "2026-12-28"), "3d");
  assert.equal(reminderMilestone("2026-12-29", "2026-12-28"), "1d");
  assert.equal(reminderMilestone("2026-12-28", "2026-12-28"), "due");
  assert.equal(reminderMilestone("2026-12-20", "2026-12-28"), "overdue");
  assert.equal(reminderMilestone("2027-01-20", "2026-12-28"), null);
});

test("bill hits skip handled rows and keep real due dates only", () => {
  const hits = billReminderHits([
    { id: "vi", service: "Vi Postpaid", dueDate: "2026-12-31", handled: false },
    { id: "x", service: "X Premium", dueDate: "2026-12-29", handled: false },
    { id: "paid", service: "Netflix", dueDate: "2026-12-28", handled: true },
    { id: "later", service: "Spotify", dueDate: "2027-02-01", handled: false }
  ], "2026-12-28");
  assert.deepEqual(hits.map((hit) => hit.id).sort(), ["vi", "x"]);
  assert.equal(hits.find((hit) => hit.id === "vi").milestone, "3d");
  assert.equal(hits.find((hit) => hit.id === "x").urgency, "critical");
});

test("recurring bills roll to the next real due date", () => {
  assert.equal(nextDueDate("2026-12-28", "weekly"), "2027-01-04");
  assert.equal(nextDueDate("2026-12-28", "monthly"), "2027-01-28");
  assert.equal(nextDueDate("2026-12-28", "yearly"), "2027-12-28");
  assert.equal(nextDueDate("2026-12-28", "one-time"), "2026-12-28");
});
