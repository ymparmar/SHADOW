import { $, escapeHtml, isAndroidApp, loadJson, saveJson, toast } from "./core.js";
import { getAlertConfig, whatsappUrl } from "./alerts.js";
import { closeSheets, openSheet } from "./sheets.js";
import {
  formatExpenseReport,
  getReportConfig,
  maybeAutoSendReports,
  saveReportConfig,
  sendDailyTelegramReport,
  sendMonthlyTelegramReport,
  shareDailyWhatsAppReport,
  shareMonthlyWhatsAppReport,
  summarizePeriod
} from "./reports.js";

const CASH_KEY = "shadow_cash_v6";
const UPI_KEY = "shadow_upi_id_v6";
const HABIT_KEY = "shadow_habits_v6";

const HABITS = [
  { id: "focus", label: "Deep work block" },
  { id: "money", label: "Log today's cashflow" },
  { id: "health", label: "Move / stretch" }
];

function today() {
  return new Date().toISOString().slice(0, 10);
}

function cashState() {
  return loadJson(CASH_KEY, loadJson("shadow_cash_v5", { entries: [], balance: 0 }));
}

function habitState() {
  const raw = loadJson(HABIT_KEY, loadJson("shadow_habits_v5", { days: {} }));
  raw.days = raw.days || {};
  return raw;
}

function streakFor(habitId, days) {
  let streak = 0;
  const cursor = new Date();
  while (true) {
    const key = cursor.toISOString().slice(0, 10);
    if (days[key]?.[habitId]) {
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    } else break;
  }
  return streak;
}

export function getMoneyPulse() {
  const data = cashState();
  const day = today();
  const todays = data.entries.filter((e) => e.day === day);
  const income = todays.filter((e) => e.type === "income").reduce((s, e) => s + e.amount, 0);
  const expense = todays.filter((e) => e.type === "expense").reduce((s, e) => s + e.amount, 0);
  const habits = habitState();
  const streak = Math.max(...HABITS.map((h) => streakFor(h.id, habits.days)), 0);
  return { net: income - expense, streak };
}

function importAutoTransactions() {
  let rows = [];
  try {
    const raw = window.AndroidBridge?.getAutoTransactions?.();
    rows = raw ? JSON.parse(raw) : [];
  } catch {
    rows = [];
  }
  if (!Array.isArray(rows) || !rows.length) return 0;
  const data = cashState();
  const seen = new Set(data.entries.map((e) => e.autoId).filter(Boolean));
  let added = 0;
  for (const row of rows) {
    const autoId = String(row.id || "");
    const amount = Number(row.amount);
    if (!autoId || !amount || seen.has(autoId)) continue;
    const type = row.type === "credit" || row.type === "income" ? "income" : "expense";
    data.entries.unshift({
      id: `c_${Date.now()}_${added}`,
      autoId,
      type,
      amount,
      category: row.merchant || row.source || "UPI",
      day: (row.at ? new Date(row.at) : new Date()).toISOString().slice(0, 10),
      source: row.source || "upi-auto"
    });
    data.balance += type === "income" ? amount : -amount;
    seen.add(autoId);
    added += 1;
  }
  if (added) saveJson(CASH_KEY, data);
  return added;
}

function renderMonthlyReport() {
  const month = summarizePeriod("month");
  const day = summarizePeriod("day");
  const box = $("#monthReportStats");
  if (box) {
    box.innerHTML = `
      <div class="stat"><small>MONTH SPENT</small><strong class="down">₹${month.spent.toFixed(0)}</strong></div>
      <div class="stat"><small>MONTH INCOME</small><strong class="up">₹${month.income.toFixed(0)}</strong></div>
      <div class="stat"><small>NET BALANCE</small><strong>₹${month.net.toFixed(0)}</strong></div>
      <div class="stat"><small>TX COUNT</small><strong>${month.count}</strong></div>
    `;
  }
  const daily = $("#dayReportHint");
  if (daily) {
    daily.textContent = `Today · spent ₹${day.spent.toFixed(0)} · income ₹${day.income.toFixed(0)} · net ₹${day.net.toFixed(0)} · ${day.count} tx`;
  }
  const cfg = getReportConfig();
  const toggle = $("#autoMonthlyToggle");
  if (toggle) {
    toggle.classList.toggle("on", Boolean(cfg.autoMonthlyTelegram));
    toggle.setAttribute("aria-pressed", String(Boolean(cfg.autoMonthlyTelegram)));
  }
}

function renderUpiTrackerStatus() {
  const hint = $("#upiTrackerHint");
  if (!hint) return;
  if (!isAndroidApp()) {
    hint.textContent = "Auto-UPI capture runs inside the SHADOW Android app after Notification Access is enabled.";
    return;
  }
  const enabled = window.AndroidBridge?.hasNotificationListener?.() === "true";
  hint.textContent = enabled
    ? "Auto-UPI Tracker is listening for GPay, PhonePe, Paytm, BHIM, Amazon Pay, and bank alerts."
    : "Tap Enable Auto-UPI Tracker, then turn on SHADOW in Android notification access.";
}

function renderMoney() {
  importAutoTransactions();
  const data = cashState();
  const day = today();
  const todays = data.entries.filter((e) => e.day === day);
  const income = todays.filter((e) => e.type === "income").reduce((s, e) => s + e.amount, 0);
  const expense = todays.filter((e) => e.type === "expense").reduce((s, e) => s + e.amount, 0);
  $("#moneyStats").innerHTML = `
    <div class="stat"><small>INCOME</small><strong class="up">₹${income.toFixed(0)}</strong></div>
    <div class="stat"><small>EXPENSE</small><strong class="down">₹${expense.toFixed(0)}</strong></div>
    <div class="stat"><small>NET</small><strong>₹${(income - expense).toFixed(0)}</strong></div>
  `;
  $("#cashList").innerHTML = data.entries.slice(0, 16).map((e) => `
    <div class="cash-row">
      <div><strong>${escapeHtml(e.category || e.type)}</strong><div class="muted">${e.day}${e.source === "upi-auto" ? " · auto UPI" : ""}</div></div>
      <div class="${e.type === "income" ? "up" : "down"}">${e.type === "income" ? "+" : "-"}₹${e.amount}</div>
    </div>
  `).join("") || '<p class="muted">No entries yet.</p>';
  renderMonthlyReport();
  renderUpiTrackerStatus();

  const habits = habitState();
  const todayMap = habits.days[day] || {};
  $("#habitList").innerHTML = HABITS.map((h) => `
    <label class="habit-row">
      <span>${h.label}<div class="muted">Streak ${streakFor(h.id, habits.days)}d</div></span>
      <input type="checkbox" data-habit="${h.id}" ${todayMap[h.id] ? "checked" : ""}>
    </label>
  `).join("");

  const saved = localStorage.getItem(UPI_KEY) || localStorage.getItem("shadow_upi_id_v5") || "";
  $("#upiSavedHint").textContent = saved ? `Saved UPI: ${saved}` : "Save your UPI ID once, then collect in seconds.";
  window.dispatchEvent(new CustomEvent("shadow:pulse"));
}

function buildUpi() {
  const pa = $("#upiId").value.trim();
  const am = Number($("#upiAmount").value);
  const tn = $("#upiNote").value.trim() || "SHADOW payment";
  if (!pa || !am) {
    toast("Enter UPI ID and amount.");
    return "";
  }
  localStorage.setItem(UPI_KEY, pa);
  const link = `upi://pay?pa=${encodeURIComponent(pa)}&pn=${encodeURIComponent("SHADOW")}&am=${encodeURIComponent(am.toFixed(2))}&cu=INR&tn=${encodeURIComponent(tn)}`;
  $("#upiLinkBox").hidden = false;
  $("#upiLinkBox").innerHTML = `<a href="${link}">${link}</a>`;
  return link;
}

export function initMoney() {
  $("#upiId").value = localStorage.getItem(UPI_KEY) || localStorage.getItem("shadow_upi_id_v5") || "";
  renderMoney();

  $("#btnIncomeSheet").addEventListener("click", () => {
    $("#cashType").value = "income";
    $("#cashSheetTitle").textContent = "Add income";
    openSheet("#cashSheet");
  });
  $("#btnExpenseSheet").addEventListener("click", () => {
    $("#cashType").value = "expense";
    $("#cashSheetTitle").textContent = "Add expense";
    openSheet("#cashSheet");
  });
  $("#btnAddCash").addEventListener("click", () => {
    const amount = Number($("#cashAmount").value);
    if (!amount) return toast("Enter an amount.");
    const data = cashState();
    const type = $("#cashType").value;
    data.entries.unshift({
      id: `c_${Date.now()}`,
      type,
      amount,
      category: $("#cashCategory").value.trim() || type,
      day: today()
    });
    data.balance += type === "income" ? amount : -amount;
    saveJson(CASH_KEY, data);
    $("#cashAmount").value = "";
    $("#cashCategory").value = "";
    closeSheets();
    renderMoney();
    toast("Cashflow saved.");
  });

  $("#btnOpenUpiSheet").addEventListener("click", () => openSheet("#upiSheet"));
  $("#btnMakeUpi").addEventListener("click", () => {
    const link = buildUpi();
    if (link) toast("UPI link ready.");
  });
  $("#btnShareUpi").addEventListener("click", () => {
    const link = buildUpi();
    if (!link) return;
    const text = `Please pay via UPI:\n${link}`;
    const cfg = getAlertConfig();
    if (window.ShadowDevice?.openWhatsApp) window.ShadowDevice.openWhatsApp(cfg.whatsapp || "", text);
    else window.open(whatsappUrl(text), "_blank", "noopener");
  });

  $("#habitList").addEventListener("change", (e) => {
    const box = e.target.closest("[data-habit]");
    if (!box) return;
    const habits = habitState();
    const day = today();
    habits.days[day] = habits.days[day] || {};
    habits.days[day][box.dataset.habit] = box.checked;
    saveJson(HABIT_KEY, habits);
    renderMoney();
  });

  $("#btnSoundMoney")?.addEventListener("click", () => $("#btnSound")?.click());

  const enableUpi = () => {
    if (window.AndroidBridge?.openNotificationListenerSettings) {
      window.AndroidBridge.openNotificationListenerSettings();
      toast("Turn on SHADOW in Notification access.");
      return;
    }
    toast("Open SHADOW from the Android app to enable Auto-UPI Tracker.");
  };
  $("#btnEnableUpiTracker")?.addEventListener("click", enableUpi);
  $("#btnEnableUpiTrackerProfile")?.addEventListener("click", enableUpi);

  $("#autoMonthlyToggle")?.addEventListener("click", () => {
    const next = !getReportConfig().autoMonthlyTelegram;
    saveReportConfig({ autoMonthlyTelegram: next });
    renderMonthlyReport();
    toast(next ? "Auto monthly Telegram summary ON." : "Auto monthly Telegram summary OFF.");
  });
  $("#autoMonthlyToggleProfile")?.addEventListener("click", () => $("#autoMonthlyToggle")?.click());

  const sendTelegramReport = async () => {
    const result = await sendMonthlyTelegramReport();
    toast(result.ok ? "Monthly report sent to Telegram." : (result.reason || "Could not send Telegram report."));
  };
  $("#btnSendMonthTelegram")?.addEventListener("click", sendTelegramReport);
  $("#btnSendMonthTelegramProfile")?.addEventListener("click", sendTelegramReport);
  $("#btnSendDayTelegram")?.addEventListener("click", async () => {
    const result = await sendDailyTelegramReport();
    toast(result.ok ? "Daily report sent to Telegram." : (result.reason || "Could not send daily Telegram report."));
  });
  $("#btnSendMonthWhatsApp")?.addEventListener("click", () => {
    shareMonthlyWhatsAppReport();
    toast("WhatsApp monthly report ready.");
  });
  $("#btnSendMonthWhatsAppProfile")?.addEventListener("click", () => {
    shareMonthlyWhatsAppReport();
    toast("WhatsApp monthly report ready.");
  });
  $("#btnSendDayWhatsApp")?.addEventListener("click", () => {
    shareDailyWhatsAppReport();
    toast("WhatsApp daily report ready.");
  });

  window.addEventListener("shadow:upi-tx", () => {
    const added = importAutoTransactions();
    if (added) {
      renderMoney();
      toast(`${added} UPI transaction${added === 1 ? "" : "s"} captured.`);
    }
  });
  window.ShadowOnAutoTransactions = () => {
    window.dispatchEvent(new CustomEvent("shadow:upi-tx"));
  };

  setInterval(() => {
    const added = importAutoTransactions();
    if (added) renderMoney();
  }, 8000);
  maybeAutoSendReports().catch(() => {});
  renderMonthlyReport();
}

export function previewExpenseReport() {
  return formatExpenseReport("month");
}
