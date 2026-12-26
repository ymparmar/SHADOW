import { loadJson, saveJson } from "./core.js";
import { getAlertConfig, openWhatsAppAlert, sendTelegramAlert } from "./alerts.js";

const CASH_KEY = "shadow_cash_v6";
const REPORT_KEY = "shadow_report_cfg_v7";

function cashEntries() {
  return loadJson(CASH_KEY, loadJson("shadow_cash_v5", { entries: [] })).entries || [];
}

export function getReportConfig() {
  return {
    autoMonthlyTelegram: false,
    lastMonthlySent: "",
    lastDailySent: "",
    ...loadJson(REPORT_KEY, {})
  };
}

export function saveReportConfig(patch) {
  const next = { ...getReportConfig(), ...patch };
  saveJson(REPORT_KEY, next);
  return next;
}

function monthKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function dayKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

function inMonth(entry, key) {
  return String(entry.day || "").startsWith(key);
}

export function summarizePeriod(kind = "month") {
  const now = new Date();
  const key = kind === "day" ? dayKey(now) : monthKey(now);
  const entries = cashEntries().filter((e) => (kind === "day" ? e.day === key : inMonth(e, key)));
  const income = entries.filter((e) => e.type === "income").reduce((s, e) => s + Number(e.amount || 0), 0);
  const spent = entries.filter((e) => e.type === "expense").reduce((s, e) => s + Number(e.amount || 0), 0);
  const byCategory = {};
  for (const entry of entries.filter((e) => e.type === "expense")) {
    const cat = entry.category || "Expense";
    byCategory[cat] = (byCategory[cat] || 0) + Number(entry.amount || 0);
  }
  return {
    kind,
    key,
    income,
    spent,
    net: income - spent,
    count: entries.length,
    byCategory
  };
}

export function formatExpenseReport(kind = "month") {
  const summary = summarizePeriod(kind);
  const title = kind === "day" ? `SHADOW daily expense report · ${summary.key}` : `SHADOW monthly expense report · ${summary.key}`;
  const cats = Object.entries(summary.byCategory)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([name, amount]) => `• ${name}: ₹${amount.toFixed(0)}`)
    .join("\n");
  return [
    title,
    `Total Spent: ₹${summary.spent.toFixed(0)}`,
    `Total Income: ₹${summary.income.toFixed(0)}`,
    `Net Balance: ₹${summary.net.toFixed(0)}`,
    `Transactions: ${summary.count}`,
    cats ? `Breakdown:\n${cats}` : "Breakdown: no expenses logged yet."
  ].join("\n");
}

export async function sendMonthlyTelegramReport() {
  const text = formatExpenseReport("month");
  const result = await sendTelegramAlert(text);
  if (result.ok) saveReportConfig({ lastMonthlySent: monthKey() });
  return result;
}

export async function sendDailyTelegramReport() {
  const text = formatExpenseReport("day");
  const result = await sendTelegramAlert(text);
  if (result.ok) saveReportConfig({ lastDailySent: dayKey() });
  return result;
}

export function shareMonthlyWhatsAppReport() {
  openWhatsAppAlert(formatExpenseReport("month"));
}

export function shareDailyWhatsAppReport() {
  openWhatsAppAlert(formatExpenseReport("day"));
}

export async function maybeAutoSendReports() {
  const cfg = getReportConfig();
  const alerts = getAlertConfig();
  if (!cfg.autoMonthlyTelegram || !alerts.telegramToken || !alerts.telegramChatId) return;
  const month = monthKey();
  const day = dayKey();
  if (cfg.lastDailySent !== day) {
    await sendDailyTelegramReport();
  }
  const today = new Date();
  if (today.getDate() === 1 && cfg.lastMonthlySent !== month) {
    await sendMonthlyTelegramReport();
  } else if (cfg.lastMonthlySent !== month && today.getDate() >= 28) {
    await sendMonthlyTelegramReport();
  }
}
