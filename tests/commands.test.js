import test from "node:test";
import assert from "node:assert/strict";
import { parseCommand, parseWhen, replyFor } from "../public/js/commands.js";
import { buildDigest, classifyNotice, looksLikeOtp, redactSecrets } from "../public/js/notice-intel.js";

test("Hinglish reminder command keeps the task and a real time", () => {
  const now = new Date("2027-01-01T10:00:00+05:30");
  const parsed = parseCommand("add reminder to call Rahul at 6 pm", now);
  assert.equal(parsed.intent, "reminder");
  assert.match(parsed.title, /call Rahul/i);
  assert.equal(new Date(parsed.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", hour12: true }), "6 pm");
  assert.match(replyFor(parsed), /Reminder saved/);
});

test("daily commands map to in-app actions", () => {
  assert.equal(parseCommand("open today's trending news").intent, "news");
  assert.equal(parseCommand("show my bills").intent, "bills");
  assert.equal(parseCommand("BTC price").intent, "btc");
  assert.equal(parseCommand("play a game").intent, "games");
  assert.equal(parseCommand("read a book").intent, "books");
  assert.equal(parseCommand("recharge plans").intent, "recharge");
  assert.equal(parseCommand("what did I miss").intent, "digest");
  const expense = parseCommand("add expense 200 food");
  assert.equal(expense.intent, "expense");
  assert.equal(expense.amount, 200);
  assert.equal(expense.category, "food");
});

test("past clock times roll to the next day", () => {
  const now = new Date("2027-01-01T20:00:00+05:30");
  const at = parseWhen("call at 6 pm", now);
  assert.ok(at > now.getTime());
});

test("OTP notices are dropped and codes are redacted", () => {
  assert.equal(looksLikeOtp("Your OTP is 448291. Do not share"), true);
  assert.equal(classifyNotice({ title: "HDFC", body: "OTP 448291 for login" }).keep, false);
  assert.match(redactSecrets("OTP code 448291"), /code removed/);
  assert.equal(classifyNotice({ title: "GPay", body: "You paid Rs 200 to Cafe" }).kind, "money");
  assert.equal(classifyNotice({ title: "Shop", body: "Flat 40% off sale today" }).keep, false);
  assert.equal(classifyNotice({ title: "Amazon", body: "Out for delivery" }).kind, "delivery");
});

test("digest summarises only saved important items", () => {
  const digest = buildDigest([
    { kind: "money", title: "Paid Rs 200", at: Date.now() },
    { kind: "delivery", title: "Out for delivery", at: Date.now() }
  ]);
  assert.equal(digest.count, 2);
  assert.match(digest.summary, /2 important items/);
  assert.equal(buildDigest([]).count, 0);
});
