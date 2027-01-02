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
  assert.equal(parseCommand("open job tracker").intent, "jobs");
  assert.equal(parseCommand("list my applications").intent, "jobs-list");
  assert.equal(parseCommand("add application Back Office Executive at Example Company").intent, "jobs-add");
  assert.equal(parseCommand("meri neend kaisi rahi is hafte").intent, "pi-life");
  assert.equal(parseCommand("aaj ke steps").intent, "pi-life");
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

function istLabel(stamp) {
  return new Date(stamp).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", hour12: false });
}

test("natural reminder commands keep IST times and clean titles", () => {
  const now = new Date("2027-01-01T18:51:00+05:30");

  const relative = parseCommand("remind me in 10 minutes to drink water", now);
  assert.equal(relative.intent, "reminder");
  assert.equal(relative.title, "drink water");
  assert.equal(relative.at, now.getTime() + 10 * 60 * 1000);

  const night = parseCommand("aaj raat 9 baje medicine yaad dilana", now);
  assert.equal(night.intent, "reminder");
  assert.match(night.title, /medicine/i);
  assert.equal(istLabel(night.at), "1/1/2027, 21:00:00");

  const dated = parseCommand("remind me on 3 January at 10 am to pay electricity bill", now);
  assert.equal(dated.intent, "reminder");
  assert.match(dated.title, /pay electricity bill/i);
  assert.equal(istLabel(dated.at), "3/1/2027, 10:00:00");

  const plural = parseCommand("add reminders to call xyz at 9 pm", now);
  assert.equal(plural.intent, "reminder");
  assert.equal(plural.title, "call xyz");
  assert.equal(istLabel(plural.at), "1/1/2027, 21:00:00");

  const hindi = parseCommand("कल शाम 6 बजे राहुल को कॉल याद दिलाना", now);
  assert.equal(hindi.intent, "reminder");
  assert.match(hindi.title, /राहुल|rahul|call/i);
  assert.equal(istLabel(hindi.at), "2/1/2027, 18:00:00");

  const daily = parseCommand("roz subah 8 baje paani yaad dilana", now);
  assert.equal(daily.repeat, "daily");
  assert.equal(istLabel(daily.at), "2/1/2027, 08:00:00");

  const missing = parseCommand("remind me to drink water", now);
  assert.equal(missing.intent, "reminder");
  assert.equal(missing.at, null);
  assert.match(replyFor(missing), /Tell me the time/);
});

test("Hinglish expenses and notes are recognized without a key", () => {
  const expense = parseCommand("aaj 200 rupaye khana par kharch kiye");
  assert.equal(expense.intent, "expense");
  assert.equal(expense.amount, 200);
  assert.match(expense.category, /food|khana/);

  const note = parseCommand("add note buy milk");
  assert.equal(note.intent, "note");
  assert.equal(note.body, "buy milk");

  const later = parseCommand("10 minute baad mummy ko call yaad dilana", new Date("2027-01-01T18:51:00+05:30"));
  assert.equal(later.intent, "reminder");
  assert.equal(later.at, new Date("2027-01-01T19:01:00+05:30").getTime());
});

test("OTP notices are dropped and codes are redacted", () => {
  assert.equal(looksLikeOtp("Your OTP is 448291. Do not share"), true);
  assert.equal(classifyNotice({ title: "HDFC", body: "OTP 448291 for login" }).keep, false);
  assert.match(redactSecrets("OTP code 448291"), /code removed/);
  assert.equal(classifyNotice({ title: "GPay", body: "You paid Rs 200 to Cafe" }).kind, "money");
  assert.equal(classifyNotice({ title: "Shop", body: "Flat 40% off sale today" }).keep, false);
  assert.equal(classifyNotice({ title: "Amazon", body: "Out for delivery" }).kind, "delivery");
  assert.equal(classifyNotice({ title: "Gmail", body: "Application for Back Office Executive role in Example Company has been submitted successfully" }).kind, "job");
  assert.equal(classifyNotice({ title: "LinkedIn", body: "Interview invitation for Analyst at Example Company" }).kind, "job");
  assert.equal(classifyNotice({ title: "Naukri", body: "Congratulations, we are extending a job offer to you" }).kind, "job");
  assert.equal(classifyNotice({ title: "Naukri", body: "Job alert: 12 new jobs for you" }).keep, false);
  assert.equal(classifyNotice({ title: "LinkedIn", body: "You appeared in 8 recent searches" }).keep, false);
  assert.equal(classifyNotice({ title: "Wellfound", body: "Application to Example Company successfully submitted Your application has been submitted! AI Engineer Example Company Salary Rs 12 LPA" }).kind, "job");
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
