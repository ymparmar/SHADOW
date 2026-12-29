import { $, escapeHtml, loadJson, saveJson, toast } from "./core.js";
import { sendTelegramAlert, getAlertConfig } from "./alerts.js";
import { istDayKey } from "./ist.js";
import { initRecharge, refreshRechargeIfOpen } from "./recharge.js";
import { liveUpdatedLabel } from "./freshness.js";
import {
  billReminderHits,
  daysUntil,
  dueCountdownLabel,
  nextDueDate
} from "./bill-engine.js";

export { billReminderHits, daysUntil, dueCountdownLabel, nextDueDate, reminderMilestone } from "./bill-engine.js";

const ALERTS_KEY = "shadow_smart_alerts_web_v75";
const BILLS_KEY = "shadow_smart_bills_v75";
const CFG_KEY = "shadow_smart_alert_cfg_v75";
const SEEN_KEY = "shadow_smart_bill_seen_v75";

function cfg() {
  return { telegramForward: true, ...loadJson(CFG_KEY, {}) };
}

function saveCfg(patch) {
  const next = { ...cfg(), ...patch };
  saveJson(CFG_KEY, next);
  syncNative();
  return next;
}

function bills() {
  return loadJson(BILLS_KEY, []);
}

function saveBills(rows) {
  saveJson(BILLS_KEY, rows.slice(0, 80));
  syncNative();
}

function webAlerts() {
  return loadJson(ALERTS_KEY, []);
}

function saveWebAlerts(rows) {
  saveJson(ALERTS_KEY, rows.slice(0, 200));
}

function nativeAlerts() {
  try {
    const raw = window.AndroidBridge?.getSmartAlerts?.();
    const rows = raw ? JSON.parse(raw) : [];
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

function allAlerts() {
  const merged = [...nativeAlerts(), ...webAlerts()];
  const seen = new Set();
  return merged.filter((row) => {
    const key = row.id || row.dedupeKey;
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return row.status !== "dismissed";
  });
}

function openAlerts() {
  return allAlerts().filter((row) => row.status !== "handled");
}

function unreadCount() {
  return openAlerts().length;
}

function clearBillAlerts(billId) {
  for (const row of allAlerts()) {
    const key = `${row.dedupeKey || ""} ${row.id || ""}`;
    if (key.includes(`bill|${billId}|`) || key.includes(`bill_${billId}_`) || key.includes(`web_bill|${billId}|`)) {
      markAlertHandled(row.id, false);
    }
  }
}

function urgentItems() {
  const today = istDayKey();
  const alerts = openAlerts().filter((row) => {
    if (row.urgency === "critical") return true;
    const days = row.dueDate ? daysUntil(row.dueDate, today) : null;
    return days != null && days <= 3;
  });
  const covered = new Set(alerts.map((row) => row.service).filter(Boolean));
  const billHits = billReminderHits(bills(), today)
    .filter((hit) => hit.daysUntil <= 3)
    .filter((hit) => !covered.has(hit.service));
  return { alerts, billHits };
}

function syncNative() {
  try {
    window.AndroidBridge?.syncSmartAlertConfig?.(JSON.stringify({
      telegramForward: cfg().telegramForward,
      bills: bills()
    }));
  } catch { /* web only */ }
}

function captureStatusText() {
  if (window.AndroidBridge?.hasNotificationListener) {
    return window.AndroidBridge.hasNotificationListener() === "true"
      ? "Notification Access is on. SHADOW can capture bill, renewal, and payment-failure alerts from this phone."
      : "Notification Access is off. Enable it so SHADOW can auto-capture Gmail, SMS, Play, bank, telecom, and OTT alerts.";
  }
  return "Auto-capture needs the SHADOW Android APK. Manual bill and subscription reminders work in this browser.";
}

function urgencyLabel(row) {
  if (row.urgency === "critical") return "CRITICAL";
  const days = row.dueDate ? daysUntil(row.dueDate) : null;
  if (days != null && days <= 3) return "DUE SOON";
  return "UPCOMING";
}

function categoryLabel(value) {
  return {
    payment_failed: "Payment failed",
    subscription_renewal: "Renewal",
    bill_due: "Bill due",
    telecom_usage: "Telecom usage",
    email_alert: "Email",
    social_alert: "X",
    bill: "Bill",
    subscription: "Subscription",
    emi: "EMI",
    card: "Card"
  }[value] || "Alert";
}

function alertCard(row) {
  const countdown = row.dueDate ? dueCountdownLabel(row.dueDate) : "";
  return `
    <article class="smart-card ${escapeHtml(row.urgency || "upcoming")}" data-alert-id="${escapeHtml(row.id)}">
      <div class="ai-card-top">
        <span class="smart-urgency ${escapeHtml(row.urgency || "upcoming")}">${escapeHtml(urgencyLabel(row))}</span>
        <span class="ai-source-name">${escapeHtml(row.service || "Alert")}</span>
        <span class="ai-cat">${escapeHtml(categoryLabel(row.category))}</span>
      </div>
      <h3>${escapeHtml(row.title || row.service || "Important alert")}</h3>
      <p>${escapeHtml(row.body || "")}</p>
      <div class="muted">${[row.amount, countdown, row.dueDate].filter(Boolean).map(escapeHtml).join(" · ")}</div>
      <div class="action-row">
        <button type="button" class="primary-btn small" data-alert-handled="${escapeHtml(row.id)}">Mark Paid / Handled</button>
        <button type="button" class="ghost-btn small" data-alert-tg="${escapeHtml(row.id)}">Telegram</button>
        <button type="button" class="ghost-btn small" data-alert-dismiss="${escapeHtml(row.id)}">Dismiss</button>
      </div>
    </article>
  `;
}

function billCard(bill) {
  const countdown = dueCountdownLabel(bill.dueDate);
  return `
    <article class="smart-card" data-bill-id="${escapeHtml(bill.id)}">
      <div class="ai-card-top">
        <span class="ai-source-name">${escapeHtml(bill.service)}</span>
        <span class="ai-cat">${escapeHtml(categoryLabel(bill.category))}</span>
        <span class="muted">${escapeHtml(bill.recurrence || "one-time")}</span>
      </div>
      <h3>${escapeHtml(bill.amount || "Amount not set")}</h3>
      <p>${escapeHtml(countdown)}${bill.dueDate ? ` · ${escapeHtml(bill.dueDate)}` : ""}</p>
      <div class="action-row">
        <button type="button" class="primary-btn small" data-bill-handled="${escapeHtml(bill.id)}">Mark Paid / Handled</button>
        <button type="button" class="ghost-btn small" data-bill-tg="${escapeHtml(bill.id)}">Telegram</button>
        <button type="button" class="ghost-btn small" data-bill-dismiss="${escapeHtml(bill.id)}">Dismiss</button>
      </div>
    </article>
  `;
}

function renderBadge() {
  const badge = $("#smartAlertBadge");
  const count = unreadCount();
  if (!badge) return;
  badge.textContent = String(count);
  badge.classList.toggle("show", count > 0);
}

function renderBanner() {
  const banner = $("#smartAlertBanner");
  if (!banner) return;
  const { alerts, billHits } = urgentItems();
  const total = alerts.length + billHits.length;
  if (!total) {
    banner.hidden = true;
    banner.innerHTML = "";
    return;
  }
  const first = alerts[0] || billHits[0];
  banner.hidden = false;
  banner.innerHTML = `
    <div>
      <strong>${total} important alert${total === 1 ? "" : "s"} ${total === 1 ? "needs" : "need"} attention</strong>
      <small>${escapeHtml(first.service || first.title || "Open Alerts & Bills")}</small>
    </div>
    <button type="button" class="primary-btn small" id="btnOpenSmartAlertsBanner">Open</button>
  `;
  $("#btnOpenSmartAlertsBanner")?.addEventListener("click", openPanel);
}

function renderPanel() {
  const status = $("#smartCaptureStatus");
  if (status) status.textContent = captureStatusText();
  const toggle = $("#smartTelegramToggle");
  if (toggle) {
    toggle.classList.toggle("on", Boolean(cfg().telegramForward));
    toggle.setAttribute("aria-pressed", String(Boolean(cfg().telegramForward)));
  }
  const alertBox = $("#smartAlertFeed");
  if (alertBox) {
    const rows = openAlerts();
    alertBox.innerHTML = rows.map(alertCard).join("")
      || `<p class="muted">No captured alerts yet. Enable Notification Access on the Android app, or add a bill below. SHADOW does not invent alerts.</p>`;
  }
  const billBox = $("#smartBillList");
  if (billBox) {
    const rows = bills().filter((bill) => !bill.handled);
    billBox.innerHTML = rows.map(billCard).join("")
      || `<p class="muted">No bills or subscriptions yet. Tap + Add Bill / Subscription to set a real due date reminder.</p>`;
  }
  renderBadge();
  renderBanner();
}

function openPanel() {
  $("#smartAlertsPanel")?.removeAttribute("hidden");
  $("#smartAlertsBackdrop")?.removeAttribute("hidden");
  renderPanel();
}

function closePanel() {
  $("#smartAlertsPanel")?.setAttribute("hidden", "");
  $("#smartAlertsBackdrop")?.setAttribute("hidden", "");
}

async function telegramText(text) {
  const alertCfg = getAlertConfig();
  if (!alertCfg.telegramToken || !alertCfg.telegramChatId) {
    toast("Add Telegram in Profile to send alerts.");
    return;
  }
  const result = await sendTelegramAlert(text);
  toast(result.ok ? "Alert sent to Telegram." : (result.reason || "Could not send Telegram alert."));
}

function formatAlertTelegram(row) {
  return [
    "[SHADOW ALERT]",
    `${(row.urgency || "upcoming").toUpperCase()} · ${categoryLabel(row.category)}`,
    [row.service, row.amount].filter(Boolean).join(" · "),
    row.title,
    row.body,
    row.dueDate ? `Due ${row.dueDate}` : ""
  ].filter(Boolean).join("\n");
}

function markAlertHandled(id, refresh = true) {
  try { window.AndroidBridge?.markSmartAlertHandled?.(id); } catch { /* web */ }
  saveWebAlerts(webAlerts().map((row) => row.id === id ? { ...row, status: "handled" } : row));
  if (refresh) renderPanel();
}

function dismissAlert(id) {
  try { window.AndroidBridge?.dismissSmartAlert?.(id); } catch { /* web */ }
  saveWebAlerts(webAlerts().map((row) => row.id === id ? { ...row, status: "dismissed" } : row));
  renderPanel();
}

function markBillHandled(id) {
  const rows = bills().map((bill) => {
    if (bill.id !== id) return bill;
    if (bill.recurrence && bill.recurrence !== "one-time") {
      return { ...bill, dueDate: nextDueDate(bill.dueDate, bill.recurrence), handled: false };
    }
    return { ...bill, handled: true };
  });
  saveBills(rows);
  clearBillAlerts(id);
  renderPanel();
}

function dismissBill(id) {
  saveBills(bills().filter((bill) => bill.id !== id));
  clearBillAlerts(id);
  renderPanel();
}

async function maybeBillReminders() {
  const today = istDayKey();
  const seen = new Set(loadJson(SEEN_KEY, []));
  const hits = billReminderHits(bills(), today);
  const nextAlerts = webAlerts();
  for (const hit of hits) {
    const key = `bill|${hit.id}|${hit.dueDate}|${hit.milestone}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const title = hit.milestone === "3d"
      ? `${hit.service} is due in 3 days`
      : hit.milestone === "1d"
        ? `${hit.service} is due tomorrow`
        : hit.milestone === "due"
          ? `${hit.service} is due today`
          : `${hit.service} is overdue`;
    const row = {
      id: `web_${key}`,
      service: hit.service,
      category: hit.category === "subscription" ? "subscription_renewal" : "bill_due",
      urgency: hit.urgency,
      amount: hit.amount || "",
      dueDate: hit.dueDate,
      title,
      body: [hit.amount, dueCountdownLabel(hit.dueDate, today)].filter(Boolean).join(" · "),
      status: "open",
      origin: "bill",
      dedupeKey: key
    };
    nextAlerts.unshift(row);
    try {
      window.AndroidBridge?.showAlertNotification?.(row.id, title, row.body);
    } catch { /* web */ }
    if (cfg().telegramForward) {
      const alertCfg = getAlertConfig();
      if (alertCfg.telegramToken && alertCfg.telegramChatId) {
        await sendTelegramAlert(formatAlertTelegram(row));
      }
    }
  }
  saveWebAlerts(nextAlerts);
  saveJson(SEEN_KEY, [...seen].slice(-300));
  try { window.AndroidBridge?.checkBillReminders?.(); } catch { /* web */ }
}

function addBillFromForm(event) {
  event.preventDefault();
  const service = $("#billService")?.value.trim();
  const amount = $("#billAmount")?.value.trim();
  const dueDate = $("#billDueDate")?.value;
  const category = $("#billCategory")?.value || "bill";
  const recurrence = $("#billRecurrence")?.value || "monthly";
  if (!service || !dueDate) {
    toast("Add a service name and due date.");
    return;
  }
  const rows = bills();
  rows.unshift({
    id: `bill_${Date.now().toString(36)}`,
    service,
    amount: amount ? (amount.startsWith("₹") || amount.startsWith("$") ? amount : `₹${amount}`) : "",
    dueDate,
    category,
    recurrence,
    handled: false
  });
  saveBills(rows);
  event.target.reset();
  toast("Bill reminder saved.");
  maybeBillReminders().then(renderPanel);
}

export function initSmartAlerts() {
  $("#btnSmartAlerts")?.addEventListener("click", openPanel);
  $("#btnCloseSmartAlerts")?.addEventListener("click", closePanel);
  $("#smartAlertsBackdrop")?.addEventListener("click", closePanel);
  $("#btnMeSmartAlerts")?.addEventListener("click", openPanel);
  $("#btnEnableSmartCapture")?.addEventListener("click", () => {
    if (window.AndroidBridge?.openNotificationListenerSettings) {
      window.AndroidBridge.openNotificationListenerSettings();
      toast("Turn on SHADOW in Notification access.");
      return;
    }
    toast("Auto-capture requires the SHADOW Android APK.");
  });
  $("#smartTelegramToggle")?.addEventListener("click", () => {
    const next = !cfg().telegramForward;
    saveCfg({ telegramForward: next });
    toast(next ? "Telegram forwarding ON." : "Telegram forwarding OFF.");
    renderPanel();
  });
  $("#smartBillForm")?.addEventListener("submit", addBillFromForm);
  $("#smartAlertsPanel")?.addEventListener("click", (event) => {
    const handled = event.target.closest("[data-alert-handled]");
    if (handled) markAlertHandled(handled.dataset.alertHandled);
    const dismiss = event.target.closest("[data-alert-dismiss]");
    if (dismiss) dismissAlert(dismiss.dataset.alertDismiss);
    const tg = event.target.closest("[data-alert-tg]");
    if (tg) {
      const row = allAlerts().find((item) => item.id === tg.dataset.alertTg);
      if (row) telegramText(formatAlertTelegram(row));
    }
    const billHandled = event.target.closest("[data-bill-handled]");
    if (billHandled) markBillHandled(billHandled.dataset.billHandled);
    const billDismiss = event.target.closest("[data-bill-dismiss]");
    if (billDismiss) dismissBill(billDismiss.dataset.billDismiss);
    const billTg = event.target.closest("[data-bill-tg]");
    if (billTg) {
      const bill = bills().find((item) => item.id === billTg.dataset.billTg);
      if (bill) telegramText(formatAlertTelegram({ ...bill, title: `${bill.service} due ${bill.dueDate}`, category: bill.category, urgency: "upcoming" }));
    }
  });

  window.ShadowOnSmartAlerts = () => renderPanel();
  syncNative();
  maybeBillReminders().then(renderPanel);
  initRecharge();
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      maybeBillReminders().then(renderPanel);
      refreshRechargeIfOpen();
    }
  });
}
