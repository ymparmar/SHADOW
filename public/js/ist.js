const IST = "Asia/Kolkata";

function istParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: IST,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(date);
  const pick = (type) => parts.find((part) => part.type === type)?.value || "";
  return {
    year: pick("year"),
    month: pick("month"),
    day: pick("day")
  };
}

export function istDayKey(date = new Date()) {
  const { year, month, day } = istParts(date);
  return `${year}-${month}-${day}`;
}

export function istMonthKey(date = new Date()) {
  const { year, month } = istParts(date);
  return `${year}-${month}`;
}

export function istDayOfMonth(date = new Date()) {
  return Number(istParts(date).day);
}

export function istDateTimeLabel(date = new Date()) {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: IST,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).format(date) + " IST";
}
