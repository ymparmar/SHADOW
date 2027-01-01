import { $, escapeHtml, haptic, loadJson, saveJson, toast } from "./core.js";
import { istDayKey, istMonthKey } from "./ist.js";
import { saveNote, saveReminder } from "./daily.js";
import {
  ACTION_TYPES,
  answerLifeQuestion,
  buildActionRules,
  hourBuckets,
  lifeScores,
  storyCards,
  wrappedMonth
} from "./pi-actions.js";

const PILOT_KEY = "shadow_pi_autopilot_v86";
const LOG_KEY = "shadow_pi_action_log_v86";
const GOAL_KEY = "shadow_pi_goals_v84";
const APPLIED_KEY = "shadow_pi_applied_v86";

function life() {
  try {
    const raw = window.AndroidBridge?.getLifeSnapshot?.();
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function money() {
  const cash = loadJson("shadow_cash_v6", loadJson("shadow_cash_v5", { entries: [] }));
  const entries = Array.isArray(cash.entries) ? cash.entries.filter((row) => row.type === "expense") : [];
  const today = istDayKey();
  const month = istMonthKey();
  const spentToday = entries.filter((row) => row.day === today).reduce((sum, row) => sum + Number(row.amount || 0), 0);
  const monthSpend = entries.filter((row) => String(row.day || "").startsWith(month)).reduce((sum, row) => sum + Number(row.amount || 0), 0);
  const byDay = {};
  for (const row of entries) {
    if (!row.day || row.day === today) continue;
    byDay[row.day] = (byDay[row.day] || 0) + Number(row.amount || 0);
  }
  const days = Object.values(byDay);
  return {
    spentToday: entries.length ? spentToday : null,
    monthSpend,
    usualDailySpend: days.length ? days.reduce((sum, value) => sum + value, 0) / days.length : null
  };
}

function input() {
  const snapshot = life() || {};
  const cash = money();
  return { snapshot, ...cash, stepMedian: snapshot.auto?.stepMedian ?? null };
}

export function lifeReply(question) {
  const data = input();
  return answerLifeQuestion(question, data.snapshot, data);
}

function pilot() {
  const saved = loadJson(PILOT_KEY, {});
  const next = {};
  for (const type of ACTION_TYPES) next[type] = saved[type] === true;
  return next;
}

function logRows() {
  const rows = loadJson(LOG_KEY, []);
  return Array.isArray(rows) ? rows : [];
}

function applied() {
  const rows = loadJson(APPLIED_KEY, {});
  return rows && typeof rows === "object" ? rows : {};
}

function ring(label, value) {
  const ready = value != null;
  const pct = ready ? value : 0;
  const offset = 264 - (264 * pct) / 100;
  return `<div class="life-ring ${ready ? "" : "is-collecting"}">
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="50" cy="50" r="42"></circle>
      <circle class="life-ring-value" cx="50" cy="50" r="42" style="stroke-dashoffset:${ready ? offset : 264}"></circle>
    </svg>
    <strong>${ready ? value : "—"}</strong>
    <span>${escapeHtml(label)}</span>
  </div>`;
}

function clockSvg(hours) {
  if (!hours) {
    return `<div class="life-skeleton"><strong>Collecting data.</strong><p>The 24h clock fills after app usage is recorded.</p></div>`;
  }
  const max = Math.max(...hours, 1);
  const bars = hours.map((value, hour) => {
    const angle = (hour / 24) * Math.PI * 2 - Math.PI / 2;
    const len = 18 + (value / max) * 28;
    const x1 = 50 + Math.cos(angle) * 16;
    const y1 = 50 + Math.sin(angle) * 16;
    const x2 = 50 + Math.cos(angle) * len;
    const y2 = 50 + Math.sin(angle) * len;
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" />`;
  }).join("");
  return `<svg class="life-clock" viewBox="0 0 100 100" role="img" aria-label="24 hour activity">${bars}</svg>`;
}

function placeMap(visits) {
  const points = (visits || []).filter((visit) => Number.isFinite(visit.lat) && Number.isFinite(visit.lon));
  if (!points.length) {
    return `<div class="life-skeleton"><strong>Collecting data.</strong><p>The place timeline draws after locations are recorded. It works offline from points already on this phone.</p></div>`;
  }
  const lats = points.map((point) => point.lat);
  const lons = points.map((point) => point.lon);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLon = Math.min(...lons);
  const maxLon = Math.max(...lons);
  const spanLat = Math.max(0.002, maxLat - minLat);
  const spanLon = Math.max(0.002, maxLon - minLon);
  const dots = points.map((point, index) => {
    const x = 8 + ((point.lon - minLon) / spanLon) * 84;
    const y = 92 - ((point.lat - minLat) / spanLat) * 84;
    return `<circle cx="${x}" cy="${y}" r="2.4" /><text x="${x + 3}" y="${y}">${index + 1}</text>`;
  }).join("");
  const line = points.map((point) => {
    const x = 8 + ((point.lon - minLon) / spanLon) * 84;
    const y = 92 - ((point.lat - minLat) / spanLat) * 84;
    return `${x},${y}`;
  }).join(" ");
  return `<svg class="life-map" viewBox="0 0 100 100" role="img" aria-label="Place timeline">${`<polyline points="${line}" />`}${dots}</svg>
    <p class="muted">Offline place timeline from coordinates stored on this phone. No map key.</p>`;
}

function spark(values) {
  if (!values.length) return `<div class="life-skeleton"><strong>Collecting data.</strong><p>Sparklines appear after repeated days.</p></div>`;
  const max = Math.max(...values, 1);
  const pts = values.map((value, index) => `${(index / Math.max(1, values.length - 1)) * 100},${30 - (value / max) * 26}`).join(" ");
  return `<svg class="life-spark" viewBox="0 0 100 32" aria-hidden="true"><polyline points="${pts}" /></svg>`;
}

export function renderLifeOs() {
  const root = $("#piLifeOs");
  if (!root) return;
  const data = input();
  const scores = lifeScores(data.snapshot, data);
  const actions = buildActionRules(data);
  const switches = pilot();
  const story = storyCards(data.snapshot, data, "day");
  const wrapped = wrappedMonth(data.snapshot, data);
  const hours = hourBuckets(data.snapshot);
  const sleepTrend = (data.snapshot.sleep || []).map((night) => Number(night.durationMin)).filter((value) => value > 0);
  root.innerHTML = `
    <div class="life-orb ${scores.balance == null ? "is-collecting" : ""}" style="--life:${scores.balance ?? 12}"></div>
    <div class="life-rings">
      ${ring("Sleep", scores.sleep)}
      ${ring("Focus", scores.focus)}
      ${ring("Movement", scores.movement)}
      ${ring("Balance", scores.balance)}
    </div>
    ${scores.ready ? "" : `<div class="life-skeleton"><strong>Collecting data.</strong><p>Score rings fill from recorded sleep, screen time, and steps. Empty rings stay blank.</p></div>`}
    <div class="life-split">
      <div>${clockSvg(hours)}</div>
      <div>${placeMap(data.snapshot.visits)}</div>
    </div>
    ${spark(sleepTrend)}
    <div class="life-story-actions">
      <button type="button" class="primary-btn" id="btnLifeStory">Life Story</button>
      <button type="button" class="ghost-btn" id="btnLifeWrapped">Wrapped</button>
    </div>
    <div class="kicker">INSIGHT TO ACTION</div>
    <div id="piActionList">${actions.length ? actions.map((action) => `
      <article class="pi-card">
        <h3>${escapeHtml(action.title)}</h3>
        <p class="muted">${escapeHtml(action.why)}</p>
        <button type="button" class="primary-btn small" data-apply-action="${escapeHtml(action.id)}" data-apply-key="${escapeHtml(actionKey(action))}">Apply</button>
      </article>`).join("") : `<div class="life-skeleton"><strong>Collecting data.</strong><p>Actions appear when a sleep, social, movement, habit, calendar, place, or spend signal is actually recorded.</p></div>`}</div>
    <div class="kicker">AUTO-PILOT</div>
    <p class="muted">Default is suggest only. Turn a type on to apply it without a tap.</p>
    ${ACTION_TYPES.map((type) => `
      <div class="row" style="justify-content:space-between;margin-top:10px">
        <p>${escapeHtml(type)}</p>
        <button class="switch ${switches[type] ? "on" : ""}" data-pilot="${type}" aria-pressed="${switches[type]}"><i></i></button>
      </div>`).join("")}
    <div class="kicker">ACTION LOG</div>
    <div id="piActionLog">${logRows().slice(0, 8).map((row) => `
      <article class="pi-card">
        <p>${escapeHtml(row.title)}</p>
        <p class="muted">${escapeHtml(row.status)}</p>
        ${row.status === "applied" ? `<button type="button" class="ghost-btn small" data-undo-action="${escapeHtml(row.id)}">Undo</button>` : ""}
      </article>`).join("") || `<p class="muted">No action has run yet.</p>`}</div>
    <p class="muted" id="piStoryHint">${story.ready ? `${story.cards.length} story cards ready.` : story.message}</p>
    <p class="muted">${wrapped.ready ? "Monthly Wrapped is ready from recorded days." : wrapped.message}</p>
  `;
  maybeAutopilot(actions, switches);
}

function actionKey(action) {
  return `${action.id}:${action.execute?.label || ""}:${action.execute?.transition || ""}`;
}

function maybeAutopilot(actions, switches) {
  const done = applied();
  const day = istDayKey();
  for (const action of actions) {
    if (!switches[action.type]) continue;
    const key = `${day}:${actionKey(action)}`;
    if (done[key]) continue;
    applyAction(action, true);
  }
}

export function applyAction(action, silent = false) {
  const result = execute(action);
  const row = {
    id: `a_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    title: action.title,
    rule: action.id,
    status: result.ok ? "applied" : "failed",
    undo: result.undo || null,
    at: Date.now()
  };
  saveJson(LOG_KEY, [row, ...logRows()].slice(0, 40));
  const done = applied();
  done[`${istDayKey()}:${actionKey(action)}`] = true;
  saveJson(APPLIED_KEY, done);
  haptic(24);
  if (!silent) toast(result.ok ? `${action.title} applied.` : result.message || "Could not apply that action.");
  renderLifeOs();
  return result;
}

function execute(action) {
  const spec = action.execute || {};
  try {
    if (spec.kind === "reminder") {
      const row = saveReminder({ title: spec.title, at: spec.at });
      return { ok: true, undo: { kind: "reminder", id: row.id } };
    }
    if (spec.kind === "note") {
      const row = saveNote(spec.text);
      return { ok: Boolean(row), undo: row ? { kind: "note", id: row.id } : null };
    }
    if (spec.kind === "alarm") {
      const native = window.AndroidBridge?.setWakeAlarm?.(String(spec.hour), String(spec.minute), spec.message || "SHADOW wake");
      if (!native) return { ok: false, message: "Wake alarm needs the SHADOW Android app." };
      return { ok: true, undo: { kind: "alarm" } };
    }
    if (spec.kind === "wellbeing") {
      const native = window.AndroidBridge?.openWellbeing?.();
      if (!native) return { ok: false, message: "Digital Wellbeing opens from the SHADOW Android app." };
      return { ok: true, undo: null };
    }
    if (spec.kind === "alert") {
      window.AndroidBridge?.showAlertNotification?.(`pi_${action.id}`, spec.title, spec.body);
      if (!window.AndroidBridge) toast(spec.body);
      return { ok: true, undo: { kind: "alert", id: `pi_${action.id}` } };
    }
    if (spec.kind === "geofence") {
      const native = window.AndroidBridge?.setPlaceFence?.(
        `${spec.label}_${spec.transition}`,
        String(spec.lat),
        String(spec.lon),
        spec.transition,
        spec.title
      );
      if (!native || native === "denied") return { ok: false, message: "Place reminders need location permission in the Android app." };
      return { ok: true, undo: { kind: "geofence", id: `${spec.label}_${spec.transition}` } };
    }
    if (spec.kind === "plan") {
      const ids = [];
      for (const item of spec.items || []) {
        const row = saveReminder({ title: item.title, at: item.at });
        ids.push(row.id);
      }
      return { ok: ids.length > 0, undo: { kind: "reminders", ids } };
    }
    if (spec.kind === "goal") {
      const goals = loadJson(GOAL_KEY, []);
      const added = [];
      for (const goal of spec.goals || []) {
        if (goals.some((row) => row.title === goal.title)) continue;
        const row = { id: `g_${Date.now()}_${added.length}`, ...goal };
        goals.unshift(row);
        added.push(row.id);
      }
      saveJson(GOAL_KEY, goals.slice(0, 20));
      return { ok: added.length > 0, undo: { kind: "goals", ids: added } };
    }
  } catch (error) {
    return { ok: false, message: String(error.message || error) };
  }
  return { ok: false, message: "Unknown action." };
}

export function undoAction(id) {
  const rows = logRows();
  const row = rows.find((item) => item.id === id);
  if (!row?.undo) return;
  const undo = row.undo;
  if (undo.kind === "reminder") removeReminder(undo.id);
  if (undo.kind === "reminders") (undo.ids || []).forEach(removeReminder);
  if (undo.kind === "note") {
    saveJson("shadow_notes_v83", loadJson("shadow_notes_v83", []).filter((note) => note.id !== undo.id));
  }
  if (undo.kind === "alert") window.AndroidBridge?.cancelStickyNotification?.(undo.id);
  if (undo.kind === "geofence") window.AndroidBridge?.clearPlaceFence?.(undo.id);
  if (undo.kind === "goals") {
    saveJson(GOAL_KEY, loadJson(GOAL_KEY, []).filter((goal) => !(undo.ids || []).includes(goal.id)));
  }
  row.status = "undone";
  saveJson(LOG_KEY, rows);
  haptic(18);
  toast("Action undone.");
  renderLifeOs();
}

function removeReminder(id) {
  saveJson("shadow_timed_reminders_v83", loadJson("shadow_timed_reminders_v83", []).filter((row) => row.id !== id));
  try { window.AndroidBridge?.cancelReminder?.(id); } catch { /* browser preview */ }
}

let storyIndex = 0;
let storyMode = "day";

export function openStory(mode = "day") {
  const data = input();
  storyMode = mode;
  storyIndex = 0;
  const pack = mode === "wrapped" ? wrappedCards(data) : storyCards(data.snapshot, data, mode);
  const stage = $("#piStoryStage");
  if (!stage) return;
  if (!pack.ready) {
    toast(pack.message);
    return;
  }
  stage.hidden = false;
  stage.dataset.count = String(pack.cards.length);
  paintStory(pack.cards);
  haptic(20);
}

function wrappedCards(data) {
  const wrapped = wrappedMonth(data.snapshot, data);
  if (!wrapped.ready) return wrapped;
  const cards = [];
  if (wrapped.nights) cards.push({ kicker: "WRAPPED", title: `${wrapped.nights} nights`, body: wrapped.sleepMedian ? `Median sleep ${wrapped.sleepMedian} min.` : "Sleep nights recorded." });
  if (wrapped.screenMin != null) cards.push({ kicker: "SCREEN", title: `${wrapped.screenMin} min`, body: "Recorded screen time in the stored window." });
  if (wrapped.places) cards.push({ kicker: "PLACES", title: `${wrapped.places}`, body: "Distinct places on this phone." });
  if (wrapped.spend) cards.push({ kicker: "SPEND", title: `₹${Math.round(wrapped.spend)}`, body: "Expenses recorded this month." });
  if (!cards.length) return { ready: false, message: "Collecting data. Wrapped needs a few recorded days this month." };
  return { ready: true, cards };
}

function paintStory(cards) {
  const stage = $("#piStoryStage");
  const card = cards[storyIndex];
  if (!stage || !card) return;
  stage.innerHTML = `
    <div class="story-progress">${cards.map((_, index) => `<i class="${index <= storyIndex ? "on" : ""}"></i>`).join("")}</div>
    <p class="kicker">${escapeHtml(card.kicker)}</p>
    <h2>${escapeHtml(card.title)}</h2>
    <p>${escapeHtml(card.body)}</p>
    <div class="action-row">
      <button type="button" class="ghost-btn" id="btnStoryShare">Share PNG</button>
      <button type="button" class="ghost-btn" id="btnStoryClose">Close</button>
    </div>`;
  stage.onclick = (event) => {
    if (event.target.closest("#btnStoryClose")) {
      stage.hidden = true;
      stage.innerHTML = "";
      return;
    }
    if (event.target.closest("#btnStoryShare")) {
      shareStory(card);
      return;
    }
    const rect = stage.getBoundingClientRect();
    storyIndex = event.clientX > rect.left + rect.width / 2
      ? Math.min(cards.length - 1, storyIndex + 1)
      : Math.max(0, storyIndex - 1);
    paintStory(cards);
  };
}

function shareStory(card) {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#070814";
  ctx.fillRect(0, 0, 1080, 1920);
  ctx.fillStyle = "#f4f1ea";
  ctx.font = "48px sans-serif";
  ctx.fillText("SHADOW P.I.", 80, 180);
  ctx.font = "36px sans-serif";
  ctx.fillText(card.kicker, 80, 420);
  ctx.font = "92px sans-serif";
  ctx.fillText(String(card.title).slice(0, 18), 80, 560);
  ctx.font = "40px sans-serif";
  wrapText(ctx, card.body, 80, 680, 900, 56);
  const data = canvas.toDataURL("image/png");
  const native = window.AndroidBridge?.sharePng?.(data, `shadow-${storyMode}.png`);
  if (native) {
    toast("Share sheet opened.");
    return;
  }
  const link = document.createElement("a");
  link.href = data;
  link.download = `shadow-${storyMode}.png`;
  link.click();
}

function wrapText(ctx, text, x, y, width, lineHeight) {
  const words = String(text || "").split(" ");
  let line = "";
  let top = y;
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > width) {
      ctx.fillText(line, x, top);
      line = word;
      top += lineHeight;
    } else line = next;
  }
  if (line) ctx.fillText(line, x, top);
}

export function bindLifeOs() {
  $("#piLifeOs")?.addEventListener("click", (event) => {
    const apply = event.target.closest("[data-apply-action]");
    const undo = event.target.closest("[data-undo-action]");
    const pilotBtn = event.target.closest("[data-pilot]");
    if (apply) {
      const data = input();
      const action = buildActionRules(data).find((row) => actionKey(row) === apply.dataset.applyKey);
      if (action) applyAction(action);
    }
    if (undo) undoAction(undo.dataset.undoAction);
    if (pilotBtn) {
      const next = pilot();
      next[pilotBtn.dataset.pilot] = !next[pilotBtn.dataset.pilot];
      saveJson(PILOT_KEY, next);
      haptic(16);
      renderLifeOs();
    }
  });
  document.addEventListener("click", (event) => {
    if (event.target.closest("#btnLifeStory")) openStory("day");
    if (event.target.closest("#btnLifeWrapped")) openStory("wrapped");
  });
}
