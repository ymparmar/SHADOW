import test from "node:test";
import assert from "node:assert/strict";
import { classifyJobNotice, parseInterviewWhen, upsertJobApplication } from "../public/js/job-intel.js";
import { classifyNotice } from "../public/js/notice-intel.js";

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

test("live Naukri, Wellfound, and Apna wording is tracked with clear fields", () => {
  const naukri = classifyJobNotice({
    title: "Naukri",
    body: "You applied for 4 jobs on 01 Jan Your applications were sent, Good luck! Applied on January 01, 2027 Opening For Bank Officer ... Aspire Consultancy Services"
  });
  assert.equal(naukri.status, "applied");
  assert.equal(naukri.role, "Bank Officer");
  assert.match(naukri.company, /Aspire Consultancy/);

  const wellfound = classifyNotice({
    title: "Wellfound",
    body: "Application to Example Company successfully submitted Your application has been submitted! AI Engineer Example Company · Ahmedabad Salary Rs 12 LPA"
  });
  assert.equal(wellfound.kind, "job");
  assert.equal(wellfound.role, "AI Engineer");
  assert.equal(wellfound.company, "Example Company");

  const apna = classifyJobNotice({
    title: "Apna",
    body: "HR wants to connect with you for Back Office Executive application The HR team at Example Company viewed your profile and is interested in connecting with you for the Back Office Executive position."
  });
  assert.equal(apna.status, "recruiter");
  assert.equal(apna.role, "Back Office Executive");
  assert.equal(apna.company, "Example Company");

  const incomplete = classifyJobNotice({
    title: "Apna",
    body: "Complete your application for Factory Supervisor job. Positions filling fast at Example Company"
  });
  assert.equal(incomplete.status, "incomplete");
  assert.equal(incomplete.role, "Factory Supervisor");
  assert.equal(incomplete.company, "Example Company");
});

test("reviews, interview advice, and salary-only job mail are not money or applications", () => {
  assert.equal(classifyJobNotice({
    title: "Naukri",
    body: "Reviews & Salaries of Example Company, and Other Companies you Applied to. Read reviews, salaries, and interview questions"
  }), null);
  assert.equal(classifyNotice({
    title: "LinkedIn",
    body: "How to Answer Tell Me About a Time You Failed in an Interview"
  }).keep, false);
  assert.equal(classifyNotice({ title: "GPay", body: "You paid Rs 200 to Cafe" }).kind, "money");
});

test("same company keeps different roles separate and repeated updates dedupe", () => {
  let apps = upsertJobApplication([], {
    id: "n1",
    company: "Example Company",
    role: "Back Office Executive",
    status: "applied",
    title: "Submitted",
    body: "Application submitted"
  }, 1);
  apps = upsertJobApplication(apps, {
    id: "n2",
    company: "Example Company",
    role: "Analyst",
    status: "applied",
    title: "Submitted",
    body: "Application submitted"
  }, 2);
  apps = upsertJobApplication(apps, {
    id: "n1",
    company: "Example Company",
    role: "Back Office Executive",
    status: "applied",
    title: "Submitted",
    body: "Application submitted"
  }, 3);
  assert.equal(apps.length, 2);
  assert.equal(apps.find((row) => row.role === "Back Office Executive").timeline.length, 1);
});

test("reimporting the same incomplete notice does not duplicate or override a manual status", () => {
  const notice = {
    id: "apna-1",
    company: "Example Company",
    role: "Factory Supervisor",
    status: "incomplete",
    title: "Apna",
    body: "Complete your application for Factory Supervisor job. Positions filling fast at Example Company"
  };
  let apps = upsertJobApplication([], notice, 1);
  apps = upsertJobApplication(apps, notice, 2);
  apps = upsertJobApplication(apps, notice, 3);
  assert.equal(apps.length, 1);
  apps[0].status = "applied";
  apps[0].manual = true;
  apps = upsertJobApplication(apps, notice, 4);
  assert.equal(apps[0].status, "applied");
  apps = upsertJobApplication([], notice, 5, { dismissed: ["id:apna-1"] });
  assert.equal(apps.length, 0);
});

test("interview reminder time is saved only when date and time are both clear", () => {
  const now = Date.parse("2027-01-02T08:00:00+05:30");
  assert.equal(parseInterviewWhen("Interview tomorrow", now), null);
  assert.equal(parseInterviewWhen("Interview at 4", now), null);
  const at = parseInterviewWhen("Interview on 3 January 2027 at 10 am", now);
  assert.equal(new Date(at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", hour12: false }), "3/1/2027, 10:00:00");
});
