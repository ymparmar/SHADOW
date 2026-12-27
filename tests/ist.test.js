import test from "node:test";
import assert from "node:assert/strict";
import { istDayKey, istMonthKey, istDayOfMonth } from "../public/js/ist.js";

test("IST dayKey at 01:00 IST uses the Indian calendar date", () => {
  const instant = new Date("2026-12-26T19:30:00Z");
  assert.equal(istDayKey(instant), "2026-12-27");
  assert.equal(istMonthKey(instant), "2026-12");
  assert.equal(istDayOfMonth(instant), 27);
  assert.equal(instant.toISOString().slice(0, 10), "2026-12-26");
});

test("IST dayKey just before midnight IST stays on the previous Indian day", () => {
  const instant = new Date("2026-12-26T18:29:00Z");
  assert.equal(istDayKey(instant), "2026-12-26");
});
