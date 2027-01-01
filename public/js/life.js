import { $, escapeHtml, loadJson, saveJson, toast } from "./core.js";
import { applyTab } from "./nav.js";

const WA_KEY = "shadow_wa_cfg_v84";
const SRC_KEY = "shadow_life_sources_v84";

const PERMS = [
  ["usage", "Usage access", "Settings → Usage access → SHADOW → Allow. Isse app time padha jata hai."],
  ["location", "Location · Allow all the time", "Pehle While using the app, phir Allow all the time. Background visits ke liye zaroori."],
  ["notifications", "Notification access", "SHADOW ko notification access do. WhatsApp reply isi se jata hai."],
  ["battery", "Battery optimisation exemption", "Unrestricted battery, warna background timeline ruk sakti hai."],
  ["activity", "Activity recognition", "Sleep API, stillness, and walking detection ke liye. Android 10+ par zaroori."],
  ["health", "Health Connect", "Steps aur sleep sessions, jab Health Connect available ho. Warna phone sensors fallback hain."],
  ["contacts", "Contacts", "Naam match aur birthdays ke liye. Messages upload nahi hote."]
];

function bridge() {
  return window.AndroidBridge || null;
}

function readJson(fn, fallback) {
  try {
    const raw = fn?.();
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function sources() {
  return { location: false, usage: true, sleep: true, mood: true, whatsapp: false, ...loadJson(SRC_KEY, {}) };
}

function waConfig() {
  return {
    enabled: false,
    mode: "suggest",
    allowlist: "",
    blocklist: "",
    groupsEnabled: false,
    quietStartHour: 23,
    quietEndHour: 7,
    rateLimitPerHour: 6,
    reelReply: "😂🔥",
    awayTemplate: "Abhi busy hoon, thodi der mein reply karta/karti hoon.",
    warned: false,
    ...loadJson(WA_KEY, {})
  };
}

function snapshot() {
  return readJson(bridge()?.getLifeSnapshot, null);
}

function renderPermissions() {
  const box = $("#lifePermissionList");
  if (!box) return;
  const status = readJson(bridge()?.getPermissionChecklist, null);
  box.innerHTML = PERMS.map(([id, label, help]) => {
    const on = Boolean(status?.[id]);
    const state = !bridge() ? "Needs the Android app" : on ? "Allowed" : "Not allowed yet";
    return `<article class="deal-card">
      <div class="deal-top"><span class="deal-store">${escapeHtml(state)}</span></div>
      <h3>${escapeHtml(label)}</h3>
      <p class="muted">${escapeHtml(help)}</p>
      <button type="button" class="ghost-btn small" data-life-perm="${id}">Open setting</button>
    </article>`;
  }).join("");
}

function renderSources() {
  const box = $("#lifeSources");
  if (!box) return;
  const cfg = sources();
  box.innerHTML = [
    ["location", "Location timeline"],
    ["usage", "App usage"],
    ["sleep", "Sleep estimate"],
    ["mood", "Mood estimate"],
    ["whatsapp", "WhatsApp replies"]
  ].map(([id, label]) => `
    <div class="row" style="justify-content:space-between;margin-top:10px">
      <p>${label}</p>
      <button class="switch ${cfg[id] ? "on" : ""}" data-life-source="${id}" aria-pressed="${cfg[id] ? "true" : "false"}" aria-label="Toggle ${label}"><i></i></button>
    </div>
  `).join("");
}

function renderLife() {
  const snap = snapshot();
  renderPermissions();
  renderSources();
  const usageBox = $("#lifeUsage");
  const usage = snap?.usage;
  if (usageBox) {
    if (!usage?.hasPermission || !usage.apps?.length) {
      usageBox.innerHTML = `<div class="empty-state"><strong>No usage yet.</strong><p>${bridge() ? "Usage access dene ke baad aaj ka screen time yahan aayega." : "App usage needs the SHADOW Android app."}</p></div>`;
    } else {
      usageBox.innerHTML = `<p><strong>${usage.todayMin} min today</strong> · ${usage.weekMin} min this week · ${usage.pickups || 0} pickups</p>
        <p class="muted">Late night ${usage.lateNightMin || 0} min. Top app: ${escapeHtml(usage.topApp || "none yet")}.</p>
        ${usage.apps.map((app) => `<p>${escapeHtml(app.label)} · ${app.minutes} min</p>`).join("")}`;
    }
  }
  const sleepBox = $("#lifeSleep");
  const nights = snap?.sleep || [];
  if (sleepBox) {
    if (!nights.length) {
      sleepBox.innerHTML = `<div class="empty-state"><strong>No sleep estimate yet.</strong><p>Raat ke screen events ke baad estimate dikhega.</p></div>`;
    } else {
      const last = nights[nights.length - 1];
      const week = snap.sleepWeek || {};
      sleepBox.innerHTML = `<p><strong>${escapeHtml(last.sleepIst)}</strong> to <strong>${escapeHtml(last.wakeIst)}</strong></p>
        <p class="muted">${last.durationMin} min · ${last.corrected ? "Corrected by you" : "Estimate"} · week average ${week.averageMin || 0} min · consistency ${week.consistency || 0}</p>`;
    }
  }
  const moodBox = $("#lifeMood");
  if (moodBox) {
    if (!snap?.mood || (!nights.length && !(usage?.todayMin))) {
      moodBox.innerHTML = `<div class="empty-state"><strong>No mood estimate yet.</strong><p>Sleep, screen time, and places ke baad estimate banega.</p></div>`;
    } else {
      moodBox.innerHTML = `<p><strong>${escapeHtml(snap.mood.label)}</strong> · ${snap.mood.score}</p>
        ${(snap.mood.why || []).map((line) => `<p class="muted">${escapeHtml(line)}</p>`).join("")}
        ${(snap.patterns || []).map((line) => `<p>${escapeHtml(line)}</p>`).join("")}`;
    }
  }
  const report = $("#lifeReport");
  if (report) {
    if (!snap || (!(snap.visits || []).length && !(usage?.todayMin) && !nights.length)) {
      report.innerHTML = `<div class="empty-state"><strong>Report waits for real data.</strong><p>Jab visits, usage, ya sleep aa jayein, report yahan banegi.</p></div>`;
    } else {
      report.innerHTML = `<p>Visits today: ${(snap.visits || []).length}. Screen time: ${usage?.todayMin || 0} min. Sleep estimate: ${nights.at(-1)?.durationMin || 0} min.</p>
        <p class="muted">Weekly screen time: ${usage?.weekMin || 0} min. This stays on the phone.</p>`;
    }
  }
  const log = $("#waLog");
  const replies = snap?.replies || [];
  if (log) {
    log.innerHTML = replies.length ? replies.map((row) => `
      <article class="deal-card">
        <div class="deal-top"><span class="deal-store">${escapeHtml(row.status)}</span></div>
        <h3>${escapeHtml(row.contact)}</h3>
        <p class="muted">${escapeHtml(row.incoming)}</p>
        <p>${escapeHtml(row.reply)}</p>
        <p class="muted">Undo: WhatsApp chat kholo aur reply delete karo.</p>
      </article>
    `).join("") : `<div class="empty-state"><strong>No auto-replies yet.</strong><p>Jo reply jayegi, woh yahan log hogi. WhatsApp mein khud undo kar sakte ho.</p></div>`;
  }
  renderNextSteps(snap);
}

function renderNextSteps(snap) {
  const box = $("#todayNextSteps");
  if (!box) return;
  const steps = [];
  const reminders = loadJson("shadow_timed_reminders_v83", []);
  if (Array.isArray(reminders) && reminders[0]?.title) steps.push(`Reminder: ${reminders[0].title}`);
  const bills = loadJson("shadow_smart_bills_v75", []).filter((bill) => !bill.handled);
  if (bills[0]?.service) steps.push(`Bill on watch: ${bills[0].service}`);
  const sleep = snap?.sleep?.at(-1);
  if (sleep && sleep.durationMin < 390) steps.push("Sleep estimate was short. Keep tonight earlier if you can.");
  if ((snap?.usage?.todayMin || 0) > 300) steps.push("Screen time is already high today.");
  box.innerHTML = steps.length
    ? steps.map((step) => `<p>${escapeHtml(step)}</p>`).join("")
    : `<div class="empty-state"><strong>No next step yet.</strong><p>Reminders, bills, sleep, and screen time ke real signals aane par yahan dikhenge.</p></div>`;
}

function fillWhatsApp() {
  const cfg = { ...waConfig(), ...(snapshot()?.whatsapp || {}) };
  $("#waMaster")?.classList.toggle("on", Boolean(cfg.enabled));
  $("#waGroups")?.classList.toggle("on", Boolean(cfg.groupsEnabled));
  if ($("#waMode")) $("#waMode").value = cfg.mode || "suggest";
  if ($("#waAllow")) $("#waAllow").value = cfg.allowlist || "";
  if ($("#waBlock")) $("#waBlock").value = cfg.blocklist || "";
  if ($("#waAway")) $("#waAway").value = cfg.awayTemplate || "";
  if ($("#waReel")) $("#waReel").value = cfg.reelReply || "😂🔥";
  if ($("#waRate")) $("#waRate").value = cfg.rateLimitPerHour || 6;
  if ($("#btnWaWarn")) $("#btnWaWarn").hidden = Boolean(cfg.warned);
}

function saveWhatsApp(patch = {}) {
  const next = {
    ...waConfig(),
    enabled: $("#waMaster")?.classList.contains("on") || false,
    mode: $("#waMode")?.value || "suggest",
    allowlist: $("#waAllow")?.value || "",
    blocklist: $("#waBlock")?.value || "",
    groupsEnabled: $("#waGroups")?.classList.contains("on") || false,
    rateLimitPerHour: Number($("#waRate")?.value || 6),
    reelReply: $("#waReel")?.value || "😂🔥",
    awayTemplate: $("#waAway")?.value || "",
    ...patch
  };
  saveJson(WA_KEY, next);
  bridge()?.saveWhatsAppConfig?.(JSON.stringify(next));
  fillWhatsApp();
  return next;
}

export function initLife() {
  if (!$("#tab-me")) return;
  fillWhatsApp();
  renderLife();
  $("#btnOpenLife")?.addEventListener("click", () => applyTab("me"));
  $("#lifePermissionList")?.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-life-perm]");
    if (!btn) return;
    if (bridge()?.requestLifePermission) bridge().requestLifePermission(btn.dataset.lifePerm);
    else toast("Phone permissions need the SHADOW Android app.");
  });
  $("#lifeSources")?.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-life-source]");
    if (!btn) return;
    const cfg = sources();
    const id = btn.dataset.lifeSource;
    cfg[id] = !cfg[id];
    saveJson(SRC_KEY, cfg);
    bridge()?.setLifeSource?.(id, cfg[id] ? "true" : "false");
    renderSources();
  });
  $("#btnLifeExport")?.addEventListener("click", () => {
    const raw = bridge()?.exportLifeData?.() || JSON.stringify({ visits: [], replies: [], note: "No Android life data on this preview." });
    const blob = new Blob([raw], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "shadow-life.json";
    link.click();
    URL.revokeObjectURL(url);
  });
  $("#btnLifeDelete")?.addEventListener("click", () => {
    bridge()?.deleteLifeData?.();
    toast("Life data deleted on this phone.");
    renderLife();
  });
  $("#btnSleepCorrect")?.addEventListener("click", () => {
    const sleep = window.prompt("Sleep time, like 2027-01-01 23:10");
    const wake = window.prompt("Wake time, like 2027-01-02 07:05");
    if (!sleep || !wake) return;
    const sleepAt = Date.parse(sleep.replace(" ", "T") + ":00+05:30");
    const wakeAt = Date.parse(wake.replace(" ", "T") + ":00+05:30");
    if (!sleepAt || !wakeAt) return toast("Could not read those times.");
    const day = new Date(wakeAt).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    bridge()?.correctSleep?.(day, String(sleepAt), String(wakeAt));
    toast("Sleep correction saved.");
    renderLife();
  });
  $("#lifeCheckIn")?.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-checkin]");
    if (!btn) return;
    bridge()?.saveMoodCheckIn?.(btn.dataset.checkin);
    toast("Check-in saved.");
    renderLife();
  });
  $("#lifeEveningToggle")?.addEventListener("click", () => {
    const next = !$("#lifeEveningToggle").classList.contains("on");
    $("#lifeEveningToggle").classList.toggle("on", next);
    bridge()?.setEveningReport?.(next ? "true" : "false");
  });
  $("#btnWaWarn")?.addEventListener("click", () => saveWhatsApp({ warned: true }));
  $("#waMaster")?.addEventListener("click", () => {
    if (!waConfig().warned) {
      toast("Pehle warning padho aur I understand dabao.");
      return;
    }
    $("#waMaster").classList.toggle("on");
  });
  $("#waGroups")?.addEventListener("click", () => $("#waGroups").classList.toggle("on"));
  $("#btnWaSave")?.addEventListener("click", () => {
    saveWhatsApp();
    toast("WhatsApp settings saved. Master switch stays off until you turn it on.");
  });
  window.addEventListener("shadow:tab", (event) => {
    if (event.detail === "me" || event.detail === "today") renderLife();
  });
}
