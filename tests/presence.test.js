import test from "node:test";
import assert from "node:assert/strict";
import { buildBriefing, cardOrder, daypart, greetingFor, ownerName } from "../public/js/presence.js";

test("greeting uses the owner name and India daypart", () => {
  assert.equal(ownerName(""), "Yashrajsinh");
  assert.equal(ownerName(" Yash "), "Yash");
  const morning = new Date("2026-12-30T03:30:00Z");
  assert.equal(daypart(morning), "morning");
  assert.equal(greetingFor("Yashrajsinh", morning), "Good morning, Yashrajsinh.");
  assert.equal(daypart(new Date("2026-12-30T16:30:00Z")), "night");
});

test("briefing uses only supplied real fields and stays empty otherwise", () => {
  const empty = buildBriefing({
    name: "Yashrajsinh",
    pulse: { pnl: "—", cash: "₹0" },
    bills: [],
    learn: null,
    news: null,
    calendar: null,
    hasBridge: false,
    now: new Date("2026-12-30T03:30:00Z")
  });
  assert.match(empty.spoken, /Good morning, Yashrajsinh/);
  assert.match(empty.spoken, /Trade P&L is not on this screen yet/);
  assert.match(empty.spoken, /No bills on the watchlist/);
  assert.match(empty.spoken, /Learn picks are empty/);
  assert.match(empty.spoken, /Live news has not arrived yet/);
  assert.doesNotMatch(empty.spoken, /demo|sample|placeholder profit/i);

  const live = buildBriefing({
    name: "Yashrajsinh",
    pulse: { pnl: "+12.40", cash: "₹800" },
    bills: [{ service: "Airtel", dueDate: "2026-12-31" }],
    learn: { books: { books: [{ title: "Atomic Habits" }] } },
    news: { items: [{ title: "Live chip headline" }] },
    calendar: { hasPermission: true, events: [{ title: "Standup" }] },
    hasBridge: true,
    now: new Date("2026-12-30T08:30:00Z")
  });
  assert.match(live.spoken, /Trade P&L \+12\.40/);
  assert.match(live.spoken, /Airtel/);
  assert.match(live.spoken, /Atomic Habits/);
  assert.match(live.spoken, /Live chip headline/);
  assert.match(live.spoken, /Standup/);
});

test("predictive card order changes with the India daypart", () => {
  assert.equal(cardOrder(new Date("2026-12-30T03:30:00Z"))[0], "calendar");
  assert.equal(cardOrder(new Date("2026-12-30T08:30:00Z"))[0], "money");
  assert.equal(cardOrder(new Date("2026-12-30T13:30:00Z"))[0], "bills");
  assert.equal(cardOrder(new Date("2026-12-30T18:30:00Z"))[0], "learn");
});
