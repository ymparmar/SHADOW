import { $, escapeHtml, loadJson, saveJson, toast } from "./core.js";
import { getAlertConfig, whatsappUrl } from "./alerts.js";

const CASH_KEY = "shadow_cash_v5";
const UPI_KEY = "shadow_upi_id_v5";
const HABIT_KEY = "shadow_habits_v5";

const HABITS = [
  { id: "focus", label: "Deep work block" },
  { id: "money", label: "Log today's cashflow" },
  { id: "health", label: "Move / stretch" }
];

function today() {
  return new Date().toISOString().slice(0, 10);
}

function cashState() {
  return loadJson(CASH_KEY, { entries: [], balance: 0 });
}

function habitState() {
  const raw = loadJson(HABIT_KEY, { days: {} });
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

function renderMoney() {
  const data = cashState();
  const day = today();
  const todays = data.entries.filter((e) => e.day === day);
  const income = todays.filter((e) => e.type === "income").reduce((s, e) => s + e.amount, 0);
  const expense = todays.filter((e) => e.type === "expense").reduce((s, e) => s + e.amount, 0);
  $("#moneyStats").innerHTML = `
    <div class="stat"><small>INCOME</small><strong class="up">₹${income.toFixed(0)}</strong></div>
    <div class="stat"><small>EXPENSE</small><strong class="down">₹${expense.toFixed(0)}</strong></div>
    <div class="stat"><small>NET / BAL</small><strong>₹${(income - expense).toFixed(0)} · ₹${Number(data.balance).toFixed(0)}</strong></div>
  `;
  $("#cashList").innerHTML = data.entries.slice(0, 16).map((e) => `
    <div class="cash-row">
      <div><strong>${escapeHtml(e.category || e.type)}</strong><div class="muted">${e.day}</div></div>
      <div class="${e.type === "income" ? "up" : "down"}">${e.type === "income" ? "+" : "-"}₹${e.amount}</div>
    </div>
  `).join("") || '<p class="muted">No entries yet.</p>';

  const habits = habitState();
  const todayMap = habits.days[day] || {};
  $("#habitList").innerHTML = HABITS.map((h) => `
    <label class="habit-row">
      <span>${h.label}<div class="muted">Streak ${streakFor(h.id, habits.days)}d</div></span>
      <input type="checkbox" data-habit="${h.id}" ${todayMap[h.id] ? "checked" : ""}>
    </label>
  `).join("");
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
  $("#upiLinkBox").textContent = link;
  return link;
}

export function initMoney() {
  $("#upiId").value = localStorage.getItem(UPI_KEY) || "";
  renderMoney();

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
    renderMoney();
    toast("Cashflow saved.");
  });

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
}
