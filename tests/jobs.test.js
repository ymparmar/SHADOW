import test from "node:test";
import assert from "node:assert/strict";
import { classifyJobNotice, parseInterviewWhen, upsertJobApplication } from "../public/js/job-intel.js";

test("job notices keep real updates and drop alerts, searches, and OTPs", () => {
  const submitted = classifyJobNotice({
    title: "Gmail",
    body: "Application for Back Office Executive role in Example Company has been submitted successfully"
  });
  assert.equal(submitted.kind, "job");
  assert.equal(submitted.role, "Back Office Executive");
  assert.equal(submitted.company, "Example Company");
  assert.equal(classifyJobNotice({ title: "LinkedIn", body: "Interview invitation for Analyst at Example Company" }).status, "interview");
  assert.equal(classifyJobNotice({ title: "Naukri", body: "Congratulations, we are extending a job offer to you" }).status, "offer");
  assert.equal(classifyJobNotice({ title: "Naukri", body: "Job alert: 12 new jobs for you" }), null);
  assert.equal(classifyJobNotice({ title: "LinkedIn", body: "You appeared in 8 recent searches" }), null);
  assert.equal(classifyJobNotice({ title: "Gmail", body: "Your OTP is 448291" }), null);
});

test("same company keeps different roles separate and repeated updates dedupe", () => {
  let apps = upsertJobApplication([], {
    company: "Example Company",
    role: "Back Office Executive",
    status: "applied",
    title: "Submitted",
    body: "Application submitted"
  }, 1);
  apps = upsertJobApplication(apps, {
    company: "Example Company",
    role: "Analyst",
    status: "applied",
    title: "Submitted",
    body: "Application submitted"
  }, 2);
  apps = upsertJobApplication(apps, {
    company: "Example Company",
    role: "Back Office Executive",
    status: "applied",
    title: "Submitted",
    body: "Application submitted"
  }, 3);
  assert.equal(apps.length, 2);
  assert.equal(apps.find((row) => row.role === "Back Office Executive").timeline.length, 1);
});

test("interview reminder time is saved only when date and time are both clear", () => {
  const now = Date.parse("2027-01-02T08:00:00+05:30");
  assert.equal(parseInterviewWhen("Interview tomorrow", now), null);
  assert.equal(parseInterviewWhen("Interview at 4", now), null);
  const at = parseInterviewWhen("Interview on 3 January 2027 at 10 am", now);
  assert.equal(new Date(at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", hour12: false }), "3/1/2027, 10:00:00");
});
