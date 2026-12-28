import { $, escapeHtml, loadJson, saveJson, toast } from "./core.js";
import { liveUpdatedLabel } from "./freshness.js";
import { daysUntil, dueCountdownLabel } from "./bill-engine.js";
import { sendTelegramAlert, getAlertConfig } from "./alerts.js";
import { istDayKey } from "./ist.js";

const PLAN_KEY = "shadow_recharge_plan_v76";
const SEEN_KEY = "shadow_recharge_seen_v76";
const API_ORIGIN = location.hostname.endsWith("github.io")
  ? "https://shadow-v2-kohl.vercel.app"
  : "";

const OFFICIAL = {
  vi: { prepaid: "https://www.myvi.in/prepaid/best-prepaid-plans", postpaid: "https://www.myvi.in/postpaid/vi-postpaid-plans" },
  jio: { prepaid: "https://www.jio.com/selfcare/plans/mobility/prepaid-plans-home/", postpaid: "https://www.jio.com/selfcare/plans/mobility/postpaid-plans-home/" },
  airtel: { prepaid: "https://www.airtel.in/recharge-online", postpaid: "https://www.airtel.in/myplan-infinity/" },
  bsnl: { prepaid: "https://portal.bsnl.in/", postpaid: "https://portal.bsnl.in/" }
};

let lastPlans = null;
let operator = "vi";
let planType = "prepaid";

function currentPlan() {
  return loadJson(PLAN_KEY, null);
}

function savePlan(plan) {
  saveJson(PLAN_KEY, plan);
}

function usageSnapshot() {
  try {
    const raw = window.AndroidBridge?.getDataUsageStats?.();
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function dailyGbFromUsage(usage) {
  const typed = Number($("#rechargeDailyGb")?.value);
  if (Number.isFinite(typed) && typed > 0) return typed;
  if (!usage?.hasPermission) return null;
  const avg = Number(usage.avgDailyMobileGb);
  return Number.isFinite(avg) && avg > 0 ? avg : null;
}

function renderUsage() {
  const box = $("#rechargeUsageMeter");
  if (!box) return;
  const usage = usageSnapshot();
  if (!window.AndroidBridge) {
    box.innerHTML = `<p class="muted">Live device usage needs the SHADOW Android APK. On the phone, grant Usage Access to read real mobile and Wi-Fi totals from NetworkStatsManager.</p>`;
    return;
  }
  if (!usage?.hasPermission) {
    box.innerHTML = `
      <p class="muted">Usage Access is off. SHADOW will not invent data totals.</p>
      <button type="button" class="primary-btn" id="btnGrantUsageAccess">Grant Usage Access</button>
    `;
    $("#btnGrantUsageAccess")?.addEventListener("click", () => {
      window.AndroidBridge?.openUsageAccessSettings?.();
      toast("Turn on usage access for SHADOW.");
    });
    return;
  }
  box.innerHTML = `
    <div class="stat-row">
      <div class="stat"><small>TODAY MOBILE</small><strong>${Number(usage.todayMobileGb || 0).toFixed(2)} GB</strong></div>
      <div class="stat"><small>TODAY WI-FI</small><strong>${Number(usage.todayWifiGb || 0).toFixed(2)} GB</strong></div>
      <div class="stat"><small>30-DAY MOBILE</small><strong>${Number(usage.cycleMobileGb || 0).toFixed(2)} GB</strong></div>
    </div>
    <p class="muted">Average daily mobile data ${Number(usage.avgDailyMobileGb || 0).toFixed(2)} GB · ${liveUpdatedLabel(new Date(usage.fetchedAt || Date.now()).toISOString())}</p>
  `;
}

function renderCurrentPlan() {
  const box = $("#rechargeCurrentPlan");
  if (!box) return;
  const plan = currentPlan();
  if (!plan) {
    box.innerHTML = `<p class="muted">No current plan saved. Enter your real operator, price, data cap, and recharge or bill date. SHADOW starts empty.</p>`;
    return;
  }
  const usage = usageSnapshot();
  const usedGb = usage?.hasPermission ? Number(usage.cycleMobileGb || 0) : null;
  const cap = Number(plan.dataCapGb);
  const pct = usedGb != null && cap > 0 ? Math.min(999, Math.round((usedGb / cap) * 100)) : null;
  box.innerHTML = `
    <div class="smart-card">
      <div class="ai-card-top">
        <span class="ai-source-name">${escapeHtml(plan.operator)}</span>
        <span class="ai-cat">${escapeHtml(plan.planType)}</span>
      </div>
      <h3>${escapeHtml(plan.price || "Price not set")}</h3>
      <p>${escapeHtml(dueCountdownLabel(plan.dueDate))} · ${escapeHtml(plan.dueDate)}</p>
      <p class="muted">${plan.dataCapGb ? `${escapeHtml(String(plan.dataCapGb))} GB cap` : "No data cap saved"}${pct != null ? ` · ${pct}% of cap used this cycle` : ""}</p>
    </div>
  `;
}

function planCard(plan) {
  return `
    <article class="smart-card ${plan.bestValue ? "critical" : ""}">
      <div class="ai-card-top">
        ${plan.bestValue ? `<span class="smart-urgency upcoming">BEST VALUE</span>` : ""}
        <span class="ai-source-name">${escapeHtml(plan.name)}</span>
      </div>
      <h3>₹${escapeHtml(String(plan.priceInr))}</h3>
      <p>${escapeHtml(plan.dataLabel || "Data not published")} · ${escapeHtml(plan.validityLabel || "")}</p>
      <p class="muted">${plan.costPerDay != null ? `₹${plan.costPerDay}/day` : "₹/day n/a"} · ${plan.costPerGb != null ? `₹${plan.costPerGb}/GB` : "₹/GB n/a"}</p>
    </article>
  `;
}

function renderPlans() {
  const box = $("#rechargePlanList");
  const meta = $("#rechargePlanMeta");
  if (!box || !meta) return;
  const row = lastPlans?.operators?.find((item) => item.operator === operator);
  if (!row) {
    meta.textContent = "Fetching live plans…";
    box.innerHTML = "";
    return;
  }
  meta.textContent = row.liveStatus === "live"
    ? `${liveUpdatedLabel(lastPlans.fetchedAt)} · ${row.plans.length} live plans`
    : `${liveUpdatedLabel(lastPlans.fetchedAt).replace("Live ·", "Checked ·")} · live fetch blocked`;
  if (row.liveStatus !== "live") {
    box.innerHTML = `
      <p class="muted">Live fetch is blocked for ${escapeHtml(operator.toUpperCase())} ${escapeHtml(planType)}. SHADOW will not invent plan prices.</p>
      <a class="primary-btn" href="${escapeHtml(row.sourceUrl || OFFICIAL[operator][planType])}" target="_blank" rel="noopener">Open official ${escapeHtml(operator)} recharge</a>
    `;
    return;
  }
  box.innerHTML = row.plans.map(planCard).join("")
    + `<p class="muted recharge-source">Source: <a href="${escapeHtml(row.sourceUrl)}" target="_blank" rel="noopener">${escapeHtml(row.sourceUrl)}</a></p>`;
}

async function loadPlans({ refresh = false } = {}) {
  const usage = usageSnapshot();
  const dailyGb = dailyGbFromUsage(usage);
  const params = new URLSearchParams({ operator, planType });
  if (dailyGb != null) params.set("dailyGb", String(dailyGb));
  if (refresh) params.set("refresh", "1");
  const meta = $("#rechargePlanMeta");
  if (meta) meta.textContent = refresh ? "Refreshing live operator pages…" : "Fetching live operator pages…";
  try {
    const res = await fetch(`${API_ORIGIN}/api/recharge/plans?${params}`, { headers: { Accept: "application/json" } });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    lastPlans = data;
    renderPlans();
  } catch (err) {
    if (meta) meta.textContent = err.message || "Live recharge plans unavailable.";
    const box = $("#rechargePlanList");
    if (box) {
      box.innerHTML = `
        <p class="muted">Could not load live plans. No placeholder prices are shown.</p>
        <a class="primary-btn" href="${escapeHtml(OFFICIAL[operator][planType])}" target="_blank" rel="noopener">Open official recharge</a>
      `;
    }
  }
}

async function maybePlanReminders() {
  const plan = currentPlan();
  if (!plan?.dueDate) return;
  const days = daysUntil(plan.dueDate);
  const milestone = days === 3 ? "3d" : days === 1 ? "1d" : days === 0 ? "due" : days < 0 ? "overdue" : null;
  if (!milestone) return;
  const key = `plan|${plan.operator}|${plan.dueDate}|${milestone}`;
  const seen = new Set(loadJson(SEEN_KEY, []));
  if (seen.has(key)) return;
  seen.add(key);
  saveJson(SEEN_KEY, [...seen].slice(-40));
  const title = `${plan.operator} ${plan.planType} ${milestone === "due" ? "is due today" : milestone === "overdue" ? "is overdue" : `due in ${days} day${days === 1 ? "" : "s"}`}`;
  try { window.AndroidBridge?.showAlertNotification?.(key, title, plan.dueDate); } catch { /* web */ }
  const cfg = getAlertConfig();
  if (cfg.telegramToken && cfg.telegramChatId) {
    await sendTelegramAlert(`[SHADOW ALERT]\n${title}\nDue ${plan.dueDate}`);
  }
}

function savePlanFromForm(event) {
  event.preventDefault();
  const operatorValue = $("#planOperator")?.value;
  const planTypeValue = $("#planKind")?.value;
  const price = $("#planPrice")?.value.trim();
  const dataCapGb = $("#planDataCap")?.value.trim();
  const dueDate = $("#planDueDate")?.value;
  if (!operatorValue || !dueDate) {
    toast("Choose an operator and a real recharge or bill date.");
    return;
  }
  savePlan({
    operator: operatorValue,
    planType: planTypeValue,
    price: price ? (price.startsWith("₹") ? price : `₹${price}`) : "",
    dataCapGb: dataCapGb || "",
    dueDate,
    savedAt: new Date().toISOString()
  });
  toast("Current plan saved.");
  renderCurrentPlan();
  maybePlanReminders();
}

export function initRecharge() {
  $("#rechargeOperator")?.addEventListener("change", (event) => {
    operator = event.target.value;
    loadPlans();
  });
  $("#rechargePlanType")?.addEventListener("change", (event) => {
    planType = event.target.value;
    loadPlans();
  });
  $("#rechargeDailyGb")?.addEventListener("change", () => loadPlans());
  $("#btnRechargeRefresh")?.addEventListener("click", () => {
    renderUsage();
    loadPlans({ refresh: true });
  });
  $("#rechargePlanForm")?.addEventListener("submit", savePlanFromForm);
  $("#smartAlertTabs")?.addEventListener("click", (event) => {
    const chip = event.target.closest("[data-alert-tab]");
    if (!chip) return;
    const tab = chip.dataset.alertTab;
    document.querySelectorAll("[data-alert-tab]").forEach((btn) => btn.classList.toggle("active", btn === chip));
    $("#smartAlertsMain")?.toggleAttribute("hidden", tab !== "alerts");
    $("#smartRechargeMain")?.toggleAttribute("hidden", tab !== "recharge");
    if (tab === "recharge") {
      renderUsage();
      renderCurrentPlan();
      loadPlans();
    }
  });
  renderUsage();
  renderCurrentPlan();
  maybePlanReminders();
}

export function refreshRechargeIfOpen() {
  if ($("#smartRechargeMain") && !$("#smartRechargeMain").hidden) {
    renderUsage();
    loadPlans();
  }
}
