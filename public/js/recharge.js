import { $, escapeHtml, loadJson, saveJson, toast , apiOrigin } from "./core.js";
import { liveUpdatedLabel, updatedTodayLabel } from "./freshness.js";
import { daysUntil, dueCountdownLabel } from "./bill-engine.js";
import { sendTelegramAlert, getAlertConfig } from "./alerts.js";
import { istDayKey } from "./ist.js";
import {
  cycleStartMs,
  latestPlanFromAlerts,
  operatorKey,
  shouldReplacePlan,
  usagePercent
} from "./recharge-plan.js";

const PLAN_KEY = "shadow_recharge_plan_v76";
const SEEN_KEY = "shadow_recharge_seen_v76";
const API_ORIGIN = apiOrigin();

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

function capturedAlerts() {
  const rows = [];
  try {
    const raw = window.AndroidBridge?.getSmartAlerts?.();
    const native = raw ? JSON.parse(raw) : [];
    if (Array.isArray(native)) rows.push(...native);
  } catch { /* web */ }
  try {
    const web = loadJson("shadow_smart_alerts_web_v75", []);
    if (Array.isArray(web)) rows.push(...web);
  } catch { /* ignore */ }
  return rows;
}

function syncPlanFromNotifications() {
  const incoming = latestPlanFromAlerts(capturedAlerts());
  const current = currentPlan();
  if (!shouldReplacePlan(current, incoming)) return current;
  const next = {
    ...(current || {}),
    ...incoming,
    dataCapGb: incoming.dataCapGb || current?.dataCapGb || "",
    dailyGb: incoming.dailyGb || current?.dailyGb || "",
    validityDays: incoming.validityDays || current?.validityDays || "",
    dueDate: incoming.dueDate || current?.dueDate || "",
    price: incoming.price || current?.price || ""
  };
  if (!next.dueDate) return current;
  savePlan(next);
  return next;
}

function usageSnapshot() {
  try {
    const plan = currentPlan();
    const start = cycleStartMs(plan);
    const raw = start && window.AndroidBridge?.getDataUsageStatsSince
      ? window.AndroidBridge.getDataUsageStatsSince(String(start))
      : window.AndroidBridge?.getDataUsageStats?.();
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function dailyGbFromUsage(usage) {
  const typed = Number($("#rechargeDailyGb")?.value);
  if (Number.isFinite(typed) && typed > 0) return typed;
  const plan = currentPlan();
  const start = cycleStartMs(plan);
  if (!usage?.hasPermission || usage.queryOk === false || !start || usage.cycleMobileGb == null) return null;
  const days = Math.max(1, (Date.now() - start) / (24 * 60 * 60 * 1000));
  const avg = Number(usage.cycleMobileGb) / days;
  return Number.isFinite(avg) && avg > 0 ? Number(avg.toFixed(2)) : null;
}

function gbLabel(value) {
  return value == null || !Number.isFinite(Number(value)) ? "Unavailable" : `${Number(value).toFixed(2)} GB`;
}

function renderUsage() {
  const box = $("#rechargeUsageMeter");
  if (!box) return;
  const usage = usageSnapshot();
  const plan = currentPlan();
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
  if (usage.queryOk === false || usage.unavailable) {
    box.innerHTML = `<p class="muted">Android usage query failed. Mobile and Wi-Fi totals are unavailable, not zero.</p>`;
    return;
  }
  const cycleKnown = Boolean(usage.cycleKnown && cycleStartMs(plan));
  box.innerHTML = `
    <div class="stat-row">
      <div class="stat"><small>TODAY MOBILE</small><strong>${gbLabel(usage.todayMobileGb)}</strong></div>
      <div class="stat"><small>TODAY WI-FI</small><strong>${gbLabel(usage.todayWifiGb)}</strong></div>
      <div class="stat"><small>${cycleKnown ? "PLAN CYCLE MOBILE" : "PLAN CYCLE"}</small><strong>${cycleKnown ? gbLabel(usage.cycleMobileGb) : "Unknown"}</strong></div>
    </div>
    <p class="muted">${cycleKnown ? `Plan cycle started ${escapeHtml(new Date(cycleStartMs(plan)).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" }))}.` : "Plan cycle start is unknown, so SHADOW does not show a cycle percentage."} ${plan?.dailyGb ? `Daily allowance ${escapeHtml(String(plan.dailyGb))} GB.` : "Daily allowance is not saved."} ${plan?.dataCapGb ? `Total allowance ${escapeHtml(String(plan.dataCapGb))} GB.` : "Total allowance is not saved."} · ${liveUpdatedLabel(new Date(usage.fetchedAt || Date.now()).toISOString())}</p>
  `;
}

function renderCurrentPlan() {
  const box = $("#rechargeCurrentPlan");
  if (!box) return;
  const plan = syncPlanFromNotifications() || currentPlan();
  if (!plan) {
    box.innerHTML = `<p class="muted">No current plan saved. SHADOW fills this from a captured operator notification when one arrives. You can also enter the plan yourself.</p>`;
    return;
  }
  const usage = usageSnapshot();
  const cycleKnown = Boolean(usage?.hasPermission && usage.queryOk !== false && usage.cycleKnown && cycleStartMs(plan));
  const dailyPct = usage?.todayMobileGb != null && plan.dailyGb ? usagePercent(usage.todayMobileGb, plan.dailyGb) : null;
  const cyclePct = cycleKnown && plan.dataCapGb ? usagePercent(usage.cycleMobileGb, plan.dataCapGb) : null;
  const usageLine = !window.AndroidBridge
    ? "Device usage needs the SHADOW Android APK"
    : usage?.queryOk === false
    ? "Device usage unavailable"
    : cyclePct != null
      ? `${cyclePct}% of total allowance used this plan cycle`
      : dailyPct != null
        ? `${dailyPct}% of today's daily allowance used`
        : "Plan cycle or allowance is unknown, so no usage percentage is shown";
  box.innerHTML = `
    <div class="smart-card">
      <div class="ai-card-top">
        <span class="ai-source-name">${escapeHtml(plan.operator)}</span>
        <span class="ai-cat">${escapeHtml(plan.planType)}</span>
      </div>
      <h3>${escapeHtml(plan.price || "Price not set")}</h3>
      <p>${plan.dueDate ? `${escapeHtml(dueCountdownLabel(plan.dueDate))} · ${escapeHtml(plan.dueDate)}` : "Validity date not captured"}</p>
      <p class="muted">${plan.dailyGb ? `Daily allowance ${escapeHtml(String(plan.dailyGb))} GB` : "Daily allowance not saved"} · ${plan.dataCapGb ? `Total allowance ${escapeHtml(String(plan.dataCapGb))} GB` : "Total allowance not saved"}</p>
      <p class="muted">${escapeHtml(usageLine)}${plan.operatorUsagePct != null ? ` · Operator reported ${escapeHtml(String(plan.operatorUsagePct))}% data used` : ""}</p>
      <p class="muted">Source: ${escapeHtml(plan.sourceLabel || (plan.source === "manual" ? "Manual entry" : "Saved plan"))}</p>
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
    ? `${row.sourceDate ? `Source date ${row.sourceDate}` : updatedTodayLabel(lastPlans.fetchedAt)} · ${row.plans.length} live plans`
    : `${updatedTodayLabel(lastPlans.fetchedAt)} · live plans unavailable`;
  if (row.liveStatus !== "live") {
    box.innerHTML = `
      <p class="muted">${escapeHtml(row.note || `Live plans are unavailable for ${operator.toUpperCase()} ${planType}.`)} SHADOW will not invent plan prices.</p>
      <a class="primary-btn" href="${escapeHtml(OFFICIAL[operator][planType])}" target="_blank" rel="noopener">Open official ${escapeHtml(operator)} recharge</a>
    `;
    return;
  }
  const sourceNote = row.sourceKind === "third-party"
    ? `Third-party source rechargecompare.com · source date ${row.sourceDate || "not published"}`
    : `Official source`;
  box.innerHTML = row.plans.map(planCard).join("")
    + `<p class="muted recharge-source">${escapeHtml(sourceNote)} · <a href="${escapeHtml(row.sourceUrl)}" target="_blank" rel="noopener">${escapeHtml(row.sourceUrl)}</a></p>`;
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
    inferPlanFromLivePlans();
    renderPlans();
    renderCurrentPlan();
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
    dailyGb: $("#planDailyGb")?.value.trim() || "",
    validityDays: $("#planValidityDays")?.value.trim() || "",
    source: "manual",
    sourceLabel: "Manual entry",
    savedAt: new Date().toISOString()
  });
  const key = operatorKey(operatorValue);
  if (key) {
    operator = key;
    const select = $("#rechargeOperator");
    if (select) select.value = key;
  }
  toast("Current plan saved.");
  renderCurrentPlan();
  maybePlanReminders();
}

function inferPlanFromLivePlans() {
  const plan = currentPlan();
  if (!plan?.price || plan.validityDays) return;
  const price = Number(String(plan.price).replace(/[^\d.]/g, ""));
  const key = operatorKey(plan.operator);
  const row = lastPlans?.operators?.find((item) => item.operator === key && item.planType === (plan.planType || "prepaid"));
  const match = row?.plans?.find((item) => Number(item.priceInr) === price && item.validityDays);
  if (!match) return;
  savePlan({
    ...plan,
    validityDays: match.validityDays,
    dailyGb: plan.dailyGb || match.dailyGb || "",
    dataCapGb: plan.dataCapGb || match.totalGb || "",
    matchedPlan: match.name
  });
}

function applyKnownOperator() {
  const plan = currentPlan();
  const key = operatorKey(plan?.operator);
  if (!key) return;
  operator = key;
  const select = $("#rechargeOperator");
  if (select) select.value = key;
  if (plan?.planType) {
    planType = plan.planType;
    const typeSelect = $("#rechargePlanType");
    if (typeSelect) typeSelect.value = plan.planType;
  }
}

export function initRecharge() {
  syncPlanFromNotifications();
  applyKnownOperator();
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
      syncPlanFromNotifications();
      applyKnownOperator();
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
