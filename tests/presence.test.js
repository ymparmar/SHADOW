import test from "node:test";
import assert from "node:assert/strict";
import { buildBriefing, cardOrder, daypart, greetingFor, ownerName, pulseLabel } from "../public/js/presence.js";

test("greeting uses the owner name and India daypart", () => {
  assert.equal(ownerName(""), "Yashrajsinh");
  assert.equal(ownerName(" Yash "), "Yash");
  const morning = new Date("2026-12-30T03:30:00Z");
  assert.equal(daypart(morning), "morning");
  assert.equal(greetingFor("Yashrajsinh", morning), "Good morning, Yashrajsinh.");
  assert.equal(daypart(new Date("2026-12-30T16:30:00Z")), "night");
});

test("briefing speaks naturally and quotes real titles", () => {
  const empty = buildBriefing({
    name: "Yashrajsinh",
    pulse: { pnl: "+0.00", cash: "₹0" },
    bills: [],
    learn: null,
    news: null,
    calendar: null,
    hasBridge: false,
    now: new Date("2026-12-30T03:30:00Z")
  });
  assert.match(empty.spoken, /Good morning, Yashrajsinh\./);
  assert.match(empty.spoken, /No trade result is recorded for today\./);
  assert.doesNotMatch(empty.spoken, /\+0\.00/);
  assert.doesNotMatch(empty.spoken, /\?\./);
  assert.match(empty.spoken, /bill watchlist is empty/);

  const live = buildBriefing({
    name: "Yashrajsinh",
    pulse: { pnl: "+12.40", cash: "₹800" },
    bills: [{ service: "Airtel", dueDate: "2026-12-31" }],
    learn: {
      books: { books: [{ title: "Atomic Habits" }] },
      articles: { curated: [{ title: "Attention Is All You Need" }] },
      videos: { videos: [{ title: "But what is a neural network?" }] }
    },
    news: { items: [{ title: "Live chip headline" }] },
    calendar: { hasPermission: true, events: [{ title: "Standup" }] },
    hasBridge: true,
    now: new Date("2026-12-30T08:30:00Z")
  });
  assert.match(live.spoken, /Trade P&L is up 12\.40/);
  assert.match(live.spoken, /"Atomic Habits"/);
  assert.match(live.spoken, /"But what is a neural network"/);
  assert.doesNotMatch(live.spoken, /\?\./);
  assert.match(live.spoken, /"Live chip headline"/);
  assert.match(live.spoken, /"Standup"/);
});

test("zero pulse values become meaningful states", () => {
  assert.equal(pulseLabel("pnl", 0), "Flat");
  assert.equal(pulseLabel("cash", "₹0"), "No spend");
  assert.equal(pulseLabel("freeze", 0), "Clear");
  assert.equal(pulseLabel("streak", "0d"), "Start");
  assert.equal(pulseLabel("pnl", 12.4), "+12.40");
});

test("predictive card order changes with the India daypart", () => {
  assert.equal(cardOrder(new Date("2026-12-30T03:30:00Z"))[0], "calendar");
  assert.equal(cardOrder(new Date("2026-12-30T08:30:00Z"))[0], "money");
  assert.equal(cardOrder(new Date("2026-12-30T13:30:00Z"))[0], "bills");
  assert.equal(cardOrder(new Date("2026-12-30T18:30:00Z"))[0], "learn");
});
