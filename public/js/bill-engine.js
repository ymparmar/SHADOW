const IST = "Asia/Kolkata";

function istDayKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: IST,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(date);
  const pick = (type) => parts.find((part) => part.type === type)?.value || "";
  return `${pick("year")}-${pick("month")}-${pick("day")}`;
}

export function daysUntil(dueDate, today = istDayKey()) {
  const due = Date.parse(`${dueDate}T00:00:00+05:30`);
  const now = Date.parse(`${today}T00:00:00+05:30`);
  if (!Number.isFinite(due) || !Number.isFinite(now)) return null;
  return Math.round((due - now) / 86400000);
}

export function dueCountdownLabel(dueDate, today = istDayKey()) {
  const days = daysUntil(dueDate, today);
  if (days == null) return "";
  if (days < 0) return `${Math.abs(days)} day${Math.abs(days) === 1 ? "" : "s"} overdue`;
  if (days === 0) return "Due today";
  if (days === 1) return "Due in 1 day";
  return `Due in ${days} days`;
}

export function reminderMilestone(dueDate, today = istDayKey()) {
  const days = daysUntil(dueDate, today);
  if (days == null) return null;
  if (days === 3) return "3d";
  if (days === 1) return "1d";
  if (days === 0) return "due";
  if (days < 0) return "overdue";
  return null;
}

export function nextDueDate(dueDate, recurrence) {
  const date = new Date(`${dueDate}T00:00:00+05:30`);
  if (!Number.isFinite(date.getTime())) return dueDate;
  if (recurrence === "weekly") date.setDate(date.getDate() + 7);
  else if (recurrence === "yearly") date.setFullYear(date.getFullYear() + 1);
  else if (recurrence === "monthly") date.setMonth(date.getMonth() + 1);
  else return dueDate;
  return istDayKey(date);
}

export function billReminderHits(bills, today = istDayKey()) {
  return (bills || []).flatMap((bill) => {
    if (bill.handled) return [];
    const milestone = reminderMilestone(bill.dueDate, today);
    if (!milestone) return [];
    const days = daysUntil(bill.dueDate, today);
    return [{
      ...bill,
      milestone,
      daysUntil: days,
      urgency: days <= 1 ? "critical" : "upcoming"
    }];
  });
}
