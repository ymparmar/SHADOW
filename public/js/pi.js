import { $, escapeHtml, loadJson, saveJson, toast } from "./core.js";
import { applyTab } from "./nav.js";
import { istDayKey } from "./ist.js";
import { daysUntil } from "./bill-engine.js";
import { saveReminder } from "./daily.js";
import { buildInsights } from "./pi-engine.js";
import { analyzeLife, answerAnalysis } from "./pi-analysis.js";
import { GOAL_AREAS, autoHabitDone, goalProgress, growthCoach, habitStreak, learnForGoal, milestoneFor, weeklyGrowthReport } from "./pi-growth.js";
import { hasLiveAi, completeChat } from "./ai-client.js";
import { bindLifeOs, lifeReply, renderLifeOs } from "./pi-lifeos.js";

const DISMISS_KEY = "shadow_pi_dismiss_v84";
const SNOOZE_KEY = "shadow_pi_snooze_v84";

function dismissed() {
  return loadJson(DISMISS_KEY, {});
}

function snoozed() {
  return loadJson(SNOOZE_KEY, {});
}

function life() {
  try {
    const raw = window.AndroidBridge?.getLifeSnapshot?.();
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function spendSignals() {
  const cash = loadJson("shadow_cash_v6", loadJson("shadow_cash_v5", { entries: [] }));
  const entries = Array.isArray(cash.entries) ? cash.entries.filter((row) => row.type === "expense") : [];
  if (!entries.length) return {};
  const today = istDayKey();
  const spentToday = entries.filter((row) => row.day === today).reduce((sum, row) => sum + Number(row.amount || 0), 0);
  const byDay = {};
  for (const row of entries) {
    if (!row.day || row.day === today) continue;
    byDay[row.day] = (byDay[row.day] || 0) + Number(row.amount || 0);
  }
  const days = Object.values(byDay);
  if (!days.length) return {};
  return { spentToday, usualDailySpend: days.reduce((sum, value) => sum + value, 0) / days.length };
}

function amountOf(value) {
  const match = String(value || "").replace(/,/g, "").match(/(\d+(?:\.\d+)?)/);
  return match ? Number(match[1]) : 0;
}

function signals() {
  const snap = life();
  const bills = loadJson("shadow_smart_bills_v75", []).filter((bill) => !bill.handled);
  const due = bills.find((bill) => daysUntil(bill.dueDate) === 1 && amountOf(bill.amount) > 0);
  const reminders = loadJson("shadow_timed_reminders_v83", []);
  const visits = snap?.visits || [];
  const place = visits[0]?.label || visits[0]?.place || "";
  const placeReminder = reminders.find((row) => place && String(row.title || "").toLowerCase().includes(String(place).toLowerCase()));
  const social = (snap?.usage?.apps || []).find((app) => app.social);
  return {
    ...spendSignals(),
    sleepMin: snap?.sleep?.at(-1)?.durationMin,
    billDue: due ? { amount: amountOf(due.amount), daysUntil: 1, service: due.service || due.name } : null,
    topSocial: social && snap?.usage?.weekMin ? {
      name: social.label,
      minutes: social.minutes,
      averageMin: Math.round((snap.usage.weekMin || 0) / 7)
    } : null,
    nearPlace: placeReminder ? place : "",
    placeReminder: placeReminder?.title || "",
    nextTask: reminders[0]?.title || "",
    freeMinutes: null,
    btcMovePct: null,
    botPosition: ""
  };
}

export function renderPi() {
  const box = $("#piCards");
  if (!box) return;
  const now = Date.now();
  const cards = buildInsights(signals(), dismissed()).filter((card) => (snoozed()[card.id] || 0) < now);
  box.innerHTML = cards.length ? cards.map((card) => `
    <article class="pi-card" data-pi-kind="${escapeHtml(card.kind)}">
      <div class="kicker">P.I.</div>
      <h3>${escapeHtml(card.title)}</h3>
      <p class="muted">${escapeHtml(card.why)}</p>
      <div class="action-row">
        <button type="button" class="ghost-btn small" data-pi-open="${escapeHtml(card.open)}">Open</button>
        <button type="button" class="ghost-btn small" data-pi-remind="${escapeHtml(card.title)}">Remind</button>
        <button type="button" class="ghost-btn small" data-pi-snooze="${escapeHtml(card.id)}">Snooze</button>
        <button type="button" class="ghost-btn small" data-pi-dismiss="${escapeHtml(card.kind)}">Dismiss</button>
      </div>
    </article>
  `).join("") : `<div class="empty-state"><strong>P.I. has no insight yet.</strong><p>Spend, sleep, bills, usage, and places appear here only after real phone data exists.</p></div>`;
}

export function openPi() {
  applyTab("pi");
  renderPi();
}

export function openPiSegment(segment) {
  applyTab("pi");
  showSegment(segment);
  renderPi();
}

export function analysisReply(question) {
  return lifeReply(question) || answerAnalysis(question, currentAnalysis());
}

function showSegment(segment) {
  $("#piNow").hidden = segment !== "now";
  if ($("#piLife")) $("#piLife").hidden = segment !== "life";
  $("#piAnalysis").hidden = segment !== "analysis";
  $("#piGrowth").hidden = segment !== "growth";
  if (segment === "life") renderLifeOs();
  document.querySelectorAll("[data-pi-seg]").forEach((btn) => btn.classList.toggle("active", btn.dataset.piSeg === segment));
}

function renderAuto() {
  const snap = life();
  const status = $("#piSourceStatus");
  const sources = snap?.sources || {};
  if (status) {
    const passive = snap?.passive || {};
    status.innerHTML = ["location", "usage", "sleep", "mood"].map((key) => `<p>${key}: ${sources[key] ? "active" : "waiting for permission"}</p>`).join("")
      + `<p>steps: ${passive.stepSource || "waiting"} · Health Connect: ${escapeHtml(passive.healthConnect || "unknown")} · Sleep API: ${escapeHtml(passive.sleepApi || "none")}</p>`;
  }
  const diary = $("#piDiary");
  if (diary) {
    const sleep = snap?.auto?.sleep;
    const mood = snap?.auto?.mood;
    const suggestions = snap?.auto?.suggestions || [];
    diary.innerHTML = `<p>${escapeHtml(snap?.auto?.diary || "Collecting data. Aaj ki kahani appears after real phone use.")}</p>
      ${sleep ? `<p>Sleep ${Math.floor(sleep.durationMin / 60)}h ${sleep.durationMin % 60}m · confidence ${sleep.confidence || 0}% · ${escapeHtml(sleep.source || "")}</p><p class="muted">${escapeHtml((sleep.why || []).join(" "))}</p>` : ""}
      ${mood ? `<p>${escapeHtml(mood.label)} · confidence ${mood.confidence || 0}%</p><p class="muted">${escapeHtml((mood.why || []).join(" "))}</p>` : ""}
      ${suggestions.map((row) => `<p>${escapeHtml(row.text)} <span class="muted">Confidence ${row.confidence}%. ${escapeHtml(row.why)}</span></p>`).join("")}`;
  }
  const growth = $("#piAutoGrowth");
  if (growth) {
    const goals = snap?.auto?.goals || [];
    const habits = snap?.auto?.habits || [];
    const clusters = snap?.auto?.clusters || [];
    growth.innerHTML = (goals.length || habits.length || clusters.length)
      ? `${clusters.map((row) => `<p>${escapeHtml(row.label)} · ${escapeHtml(row.name)} · confidence ${row.confidence || 0}% · ${escapeHtml(row.why || "")}</p>`).join("")}${habits.map((line) => `<p>${escapeHtml(line)}</p>`).join("")}${goals.map((line) => `<p>${escapeHtml(line)}</p>`).join("")}`
      : `<div class="empty-state"><strong>Collecting data.</strong><p>Auto habits and goals appear after repeated real visits and app use.</p></div>`;
  }
}

function currentAnalysis() {
  const snap = life();
  const apps = (snap?.usage?.apps || []).map((app) => ({ name: app.label, minutes: app.minutes }));
  const places = (snap?.visits || []).map((visit) => ({ name: visit.label || visit.place, minutes: visit.durationMin }));
  const cash = loadJson("shadow_cash_v6", { entries: [] });
  const spend = {};
  for (const row of cash.entries || []) {
    if (row.type !== "expense") continue;
    spend[row.category || "expense"] = (spend[row.category || "expense"] || 0) + Number(row.amount || 0);
  }
  const days = new Set([
    ...(snap?.visits || []).map((visit) => visit.day),
    snap?.usage?.todayMin ? snap.day : null,
    ...(snap?.sleep || []).map((night) => night.day)
  ].filter(Boolean));
  return analyzeLife({
    daysRecorded: days.size,
    apps,
    places,
    spendCategories: Object.entries(spend).map(([name, amount]) => ({ name, amount })),
    sleepMin: snap?.sleep?.at(-1)?.durationMin,
    weekdaySleepMin: snap?.sleep?.at(-1)?.durationMin,
    socialMin: snap?.usage?.apps?.filter((app) => app.social).reduce((sum, app) => sum + app.minutes, 0),
    learnMin: loadJson("shadow_learn_minutes_v84", null),
    screenThisWeek: snap?.usage?.weekMin,
    rhythm: {
      sleep: snap?.sleep?.at(-1)?.sleepIst || null,
      wake: snap?.sleep?.at(-1)?.wakeIst || null,
      activeMin: snap?.usage?.todayMin ?? null
    }
  });
}

function renderAnalysis() {
  const box = $("#piAnalysisBody");
  if (!box) return;
  const analysis = currentAnalysis();
  const auto = life()?.auto;
  if (!analysis.ready) {
    const mood = auto?.mood;
    box.innerHTML = `<div class="empty-state"><strong>Collecting data.</strong><p>${escapeHtml(analysis.message)}</p></div>
      ${mood ? `<p>${escapeHtml(mood.label)} · confidence ${mood.confidence || 0}%</p>` : ""}
      <p>${escapeHtml(auto?.diary || "")}</p>`;
    return;
  }
  box.innerHTML = `
    <p>${escapeHtml(analysis.summary)}</p>
    <p>Most app: ${escapeHtml(analysis.most.app?.name || "not enough data yet")}</p>
    <p>Least app: ${escapeHtml(analysis.least.app?.name || "not enough data yet")}</p>
    <p>Most place: ${escapeHtml(analysis.most.place?.name || "not enough data yet")}</p>
    <p>Most spend: ${escapeHtml(analysis.most.spend?.name || "not enough data yet")}</p>
    <p>Wake ${escapeHtml(analysis.rhythm.wake || "not enough data yet")} · sleep ${escapeHtml(analysis.rhythm.sleep || "not enough data yet")}</p>
    <p class="muted">${escapeHtml(analysis.trends.ready ? analysis.trends.text : analysis.trends.message)}</p>
    ${analysis.strengths.map((line) => `<p>${escapeHtml(line)}</p>`).join("")}
    ${analysis.balance.map((row) => `<p>${escapeHtml(row.id)}: ${row.score == null ? "not enough data yet" : row.score} · ${escapeHtml(row.why)}</p>`).join("")}
    ${analysis.improvements.map((row) => `<p>${escapeHtml(row.text)}</p>`).join("")}
  `;
  if (hasLiveAi()) {
    completeChat({
      messages: [{ role: "user", content: `Hinglish summary only from this JSON, no new numbers: ${JSON.stringify(analysis.summary)}` }]
    }).then((reply) => {
      const text = reply?.reply || reply?.text;
      if (text) box.insertAdjacentHTML("afterbegin", `<p>${escapeHtml(String(text).slice(0, 400))}</p>`);
    }).catch(() => {});
  }
}

function goals() { return loadJson("shadow_pi_goals_v84", []); }
function habits() { return loadJson("shadow_pi_habits_v84", []); }
function journal() { return loadJson("shadow_pi_journal_v84", []); }

function growthSignals() {
  const snap = life();
  return {
    learnMin: loadJson("shadow_learn_minutes_v84", null),
    places: snap?.visits?.length || null,
    screenMin: snap?.usage?.todayMin,
    saved: null,
    habitDays: habits().length ? Math.max(...habits().map((habit) => habitStreak(habit.days || []))) : null,
    journalDays: journal().length || null
  };
}

function renderGrowth() {
  const list = $("#piGoalList");
  const rows = goals();
  if (list) {
    list.innerHTML = rows.length ? rows.map((goal) => {
      const progress = goalProgress(goal, growthSignals());
      return `<article class="pi-card"><h3>${escapeHtml(goal.title)}</h3><p class="muted">${escapeHtml(goal.area)} · ${progress.ready ? `${progress.pct}%` : progress.message}</p></article>`;
    }).join("") : "";
  }
  const habitBox = $("#piHabitList");
  const habitRows = habits().map((habit) => {
    if (!habit.auto || !autoHabitDone(habit, growthSignals())) return habit;
    const days = new Set(habit.days || []);
    days.add(istDayKey());
    return { ...habit, days: [...days] };
  });
  if (habitRows.some((habit, index) => habit !== habits()[index])) saveJson("shadow_pi_habits_v84", habitRows);
  if (habitBox) {
    habitBox.innerHTML = habitRows.length ? habitRows.map((habit) => {
      const streak = habitStreak(habit.days || []);
      const mark = milestoneFor(streak);
      return `<article class="pi-card"><h3>${escapeHtml(habit.title)}</h3><p class="muted">Streak ${streak}${mark ? ` · ${mark}` : ""}</p><button type="button" class="ghost-btn small" data-habit-check="${escapeHtml(habit.id)}">Check today</button></article>`;
    }).join("") : `<div class="empty-state"><strong>Collecting data.</strong><p>Habits are detected automatically after 3 days.</p></div>`;
  }
  const journalBox = $("#piJournalList");
  if (journalBox) {
    journalBox.innerHTML = journal().slice(0, 5).map((row) => `<p>${escapeHtml(row.day)} · mood ${row.mood || "-"} · ${escapeHtml(row.text)}</p>`).join("");
  }
  const coach = growthCoach(currentAnalysis(), rows, growthSignals());
  if ($("#piGrowthCoach")) {
    $("#piGrowthCoach").innerHTML = coach.ready
      ? `<p>${escapeHtml(coach.next)}</p>${coach.helping.map((line) => `<p class="muted">${escapeHtml(line)}</p>`).join("")}`
      : `<div class="empty-state"><strong>${escapeHtml(coach.message)}</strong></div>`;
  }
  const catalog = loadJson("shadow_learn_snapshot_v79", null);
  const books = catalog?.books || catalog?.items || [];
  const picks = rows[0] ? learnForGoal(rows[0], books) : [];
  const report = weeklyGrowthReport({
    goals: rows,
    habits: habitRows,
    journal: journal(),
    reflections: loadJson("shadow_pi_reflections_v84", [])
  });
  if ($("#piWeeklyReport")) {
    $("#piWeeklyReport").innerHTML = report.ready
      ? `<p><strong>Weekly growth report.</strong> ${escapeHtml(report.text)}</p>${report.reflection ? `<p class="muted">${escapeHtml(report.reflection)}</p>` : ""}`
      : `<div class="empty-state"><strong>No weekly report yet.</strong><p>${escapeHtml(report.message)}</p></div>`;
  }
  if ($("#piLearnPicks")) {
    $("#piLearnPicks").innerHTML = picks.length
      ? picks.map((item) => `<p>${escapeHtml(item.title)}</p>`).join("")
      : `<p class="muted">Learn picks appear only from the catalog already on this device.</p>`;
  }
}

export function initPi() {
  if (!$("#tab-pi")) return;
  renderPi();
  renderAnalysis();
  renderGrowth();
  renderAuto();
  renderLifeOs();
  bindLifeOs();
  $("#btnEnableAuto")?.addEventListener("click", () => {
    if (window.AndroidBridge?.enableAutoMode) {
      window.AndroidBridge.enableAutoMode();
      toast("Full auto mode on. WhatsApp reply stays off.");
    } else toast("Full auto mode needs the SHADOW Android app.");
    renderAuto();
  });
  $("#piAutoToggles")?.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-auto-toggle]");
    if (!btn) return;
    const on = !btn.classList.contains("on");
    btn.classList.toggle("on", on);
    window.AndroidBridge?.setAutoToggle?.(btn.dataset.autoToggle, on ? "true" : "false");
  });
  $("#btnPiEditGrowth")?.addEventListener("click", () => {
    ["piGrowthSetup", "piHabitEdit", "piJournalEdit"].forEach((id) => {
      const node = document.getElementById(id);
      if (node) node.hidden = !node.hidden;
    });
  });
  $("#btnOpenPi")?.addEventListener("click", openPi);
  $("#piSegments")?.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-pi-seg]");
    if (!btn) return;
    showSegment(btn.dataset.piSeg);
    renderAnalysis();
    renderGrowth();
  });
  $("#btnPiGoal")?.addEventListener("click", () => {
    const title = $("#piGoalTitle")?.value.trim();
    const target = Number($("#piGoalTarget")?.value);
    const area = $("#piGoalArea")?.value;
    if (!title || !GOAL_AREAS.includes(area) || !target) return toast("Goal, area, and target chahiye.");
    saveJson("shadow_pi_goals_v84", [{ id: `g_${Date.now()}`, title, area, target }, ...goals()].slice(0, 20));
    renderGrowth();
  });
  $("#btnPiHabit")?.addEventListener("click", () => {
    const title = $("#piHabitTitle")?.value.trim();
    if (!title) return;
    const auto = /read|learn|book/i.test(title) ? "learn" : /walk|move|step/i.test(title) ? "move" : /screen|instagram|phone/i.test(title) ? "screen" : "";
    saveJson("shadow_pi_habits_v84", [{ id: `h_${Date.now()}`, title, days: [], auto, limitMin: 180 }, ...habits()].slice(0, 30));
    renderGrowth();
  });
  $("#piHabitList")?.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-habit-check]");
    if (!btn) return;
    const next = habits().map((habit) => {
      if (habit.id !== btn.dataset.habitCheck) return habit;
      const days = new Set(habit.days || []);
      days.add(istDayKey());
      return { ...habit, days: [...days] };
    });
    saveJson("shadow_pi_habits_v84", next);
    renderGrowth();
  });
  let mood = 3;
  $("#piGrowth")?.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-pi-mood]");
    if (btn) mood = Number(btn.dataset.piMood);
  });
  $("#btnPiJournalVoice")?.addEventListener("click", () => {
    if (window.AndroidBridge?.startSpeechRecognition) {
      window.ShadowNoteSpeech = (text) => {
        if ($("#piJournal")) $("#piJournal").value = text;
      };
      window.AndroidBridge.startSpeechRecognition();
      return;
    }
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) return toast("Voice journal needs the phone or a browser that can listen.");
    const rec = new SpeechRec();
    rec.lang = "en-IN";
    rec.onresult = (event) => {
      const text = event.results?.[0]?.[0]?.transcript || "";
      if (text && $("#piJournal")) $("#piJournal").value = text;
    };
    rec.start();
  });
  $("#btnPiReflection")?.addEventListener("click", () => {
    const text = $("#piReflection")?.value.trim();
    if (!text) return;
    const rows = loadJson("shadow_pi_reflections_v84", []);
    saveJson("shadow_pi_reflections_v84", [{ day: istDayKey(), text }, ...rows].slice(0, 20));
    renderGrowth();
  });
  $("#btnPiJournal")?.addEventListener("click", () => {
    const text = $("#piJournal")?.value.trim();
    if (!text) return;
    saveJson("shadow_pi_journal_v84", [{ day: istDayKey(), text, mood, at: Date.now() }, ...journal()].slice(0, 60));
    $("#piJournal").value = "";
    renderGrowth();
  });
  $("#piCards")?.addEventListener("click", (event) => {
    const open = event.target.closest("[data-pi-open]");
    const remind = event.target.closest("[data-pi-remind]");
    const snooze = event.target.closest("[data-pi-snooze]");
    const dismiss = event.target.closest("[data-pi-dismiss]");
    if (open) {
      const target = open.dataset.piOpen;
      if (target === "alerts") document.querySelector("#btnSmartAlerts")?.click();
      else applyTab(target);
    }
    if (remind) {
      saveReminder({ title: remind.dataset.piRemind, at: Date.now() + 60 * 60 * 1000 });
      toast("Reminder saved for one hour from now.");
    }
    if (snooze) {
      const next = snoozed();
      next[snooze.dataset.piSnooze] = Date.now() + 2 * 60 * 60 * 1000;
      saveJson(SNOOZE_KEY, next);
      renderPi();
    }
    if (dismiss) {
      const next = dismissed();
      next[dismiss.dataset.piDismiss] = (next[dismiss.dataset.piDismiss] || 0) + 1;
      saveJson(DISMISS_KEY, next);
      renderPi();
    }
  });
  $("#piAlertToggles")?.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-pi-alert]");
    if (!btn) return;
    const on = !btn.classList.contains("on");
    btn.classList.toggle("on", on);
    window.AndroidBridge?.setPiAlertPref?.(btn.dataset.piAlert, on ? "true" : "false");
  });
}
