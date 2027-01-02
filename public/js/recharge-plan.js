const PROMO = /\b(offer|cashback|% off|sale|win a|lucky draw|upgrade now|limited offer|recharge now and get)\b/i;
const PLAN_FACT = /\b(recharge successful|validity ends|plan expires|data exhausted|daily data)\b/i;

export function operatorKey(value) {
  const text = String(value || "").toLowerCase();
  if (/\bvi\b|vodafone|idea/.test(text)) return "vi";
  if (/\bjio\b/.test(text)) return "jio";
  if (/\bairtel\b/.test(text)) return "airtel";
  if (/\bbsnl\b/.test(text)) return "bsnl";
  return "";
}

export function isPromotionalTelecom(alert) {
  const text = `${alert?.title || ""} ${alert?.body || ""}`;
  return PROMO.test(text) && !PLAN_FACT.test(text);
}

export function planFromTelecomAlert(alert) {
  if (!alert || alert.category !== "telecom_usage" || alert.status === "dismissed") return null;
  if (isPromotionalTelecom(alert)) return null;
  const text = `${alert.title || ""} ${alert.body || ""}`;
  const operator = operatorKey(alert.service) || operatorKey(text);
  if (!operator) return null;
  const dueDate = String(alert.dueDate || "").slice(0, 10);
  const priceMatch = String(alert.amount || text).match(/([0-9]+(?:\.[0-9]{1,2})?)/);
  const daily = text.match(/([0-9]+(?:\.[0-9]+)?)\s*gb\s*(?:\/|per)\s*day/i);
  const total = text.match(/([0-9]+(?:\.[0-9]+)?)\s*gb(?!\s*(?:\/|per)\s*day)/i);
  const validity = text.match(/([0-9]+)\s*days?/i);
  const usagePct = text.match(/([0-9]{1,3})\s*%\s*(?:of\s+)?(?:daily\s+)?data/i);
  if (!dueDate && !/recharge successful/i.test(text) && !usagePct) return null;
  return {
    operator: operator === "vi" ? "Vi" : operator === "jio" ? "Jio" : operator === "airtel" ? "Airtel" : "BSNL",
    operatorKey: operator,
    planType: /postpaid/i.test(text) ? "postpaid" : "prepaid",
    price: priceMatch && /recharge successful|₹|rs\.?/i.test(text) ? `₹${priceMatch[1]}` : "",
    dataCapGb: total ? total[1] : "",
    dailyGb: daily ? daily[1] : "",
    validityDays: validity ? Number(validity[1]) : "",
    dueDate,
    operatorUsagePct: usagePct ? Number(usagePct[1]) : null,
    source: "notification",
    sourceLabel: "Operator notification",
    alertId: alert.id || alert.dedupeKey || "",
    savedAt: new Date(Number(alert.timestamp) || Date.now()).toISOString()
  };
}

export function latestPlanFromAlerts(alerts) {
  const plans = (alerts || [])
    .map(planFromTelecomAlert)
    .filter(Boolean)
    .sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt));
  return plans[0] || null;
}

export function shouldReplacePlan(current, incoming) {
  if (!incoming) return false;
  if (!current) return true;
  if (current.source === "manual" && Date.parse(current.savedAt || 0) >= Date.parse(incoming.savedAt || 0)) return false;
  return Date.parse(incoming.savedAt || 0) >= Date.parse(current.savedAt || 0);
}

export function cycleStartMs(plan) {
  if (!plan?.dueDate) return null;
  const days = Number(plan.validityDays);
  if (!Number.isFinite(days) || days <= 0) return null;
  const end = Date.parse(`${plan.dueDate}T00:00:00+05:30`);
  if (!Number.isFinite(end)) return null;
  return end - days * 24 * 60 * 60 * 1000;
}

export function usagePercent(usedGb, capGb) {
  const used = Number(usedGb);
  const cap = Number(capGb);
  if (!Number.isFinite(used) || !Number.isFinite(cap) || cap <= 0) return null;
  return Math.min(999, Math.round((used / cap) * 100));
}
