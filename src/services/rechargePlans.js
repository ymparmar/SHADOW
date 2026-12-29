const UA =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 SHADOW-Recharge/7.6";
const FETCH_MS = 15_000;
const CACHE_MS = 6 * 60 * 60_000;

export const OFFICIAL_URLS = {
  vi: {
    prepaid: "https://www.myvi.in/prepaid/best-prepaid-plans",
    postpaid: "https://www.myvi.in/postpaid/vi-postpaid-plans"
  },
  jio: {
    prepaid: "https://www.jio.com/selfcare/plans/mobility/prepaid-plans-home/",
    postpaid: "https://www.jio.com/selfcare/plans/mobility/postpaid-plans-home/"
  },
  airtel: {
    prepaid: "https://www.airtel.in/recharge-online",
    postpaid: "https://www.airtel.in/myplan-infinity/"
  },
  bsnl: {
    prepaid: "https://portal.bsnl.in/",
    postpaid: "https://portal.bsnl.in/"
  }
};

const cache = new Map();

function decodeHtml(value) {
  return String(value || "")
    .replace(/\\u0026nbsp;|\\u0026amp;|&nbsp;|&#160;/g, " ")
    .replace(/\\u003c/g, "<")
    .replace(/\\u003e/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseValidityDays(raw) {
  const text = String(raw || "").toLowerCase();
  const days = text.match(/([0-9]+)\s*day/);
  if (days) return Number(days[1]);
  if (/\b1\s*month\b|\bmonthly\b|\bmonth\b/.test(text)) return 30;
  const months = text.match(/([0-9]+)\s*month/);
  if (months) return Number(months[1]) * 30;
  const years = text.match(/([0-9]+)\s*year/);
  if (years) return Number(years[1]) * 365;
  if (/\bannual\b|\byearly\b/.test(text)) return 365;
  return null;
}

export function parseDataGb(raw, validityDays) {
  const text = String(raw || "").toLowerCase();
  if (/unlimited/.test(text) && !/[0-9.]+\s*gb/.test(text)) {
    return { totalGb: null, unlimited: true, dailyGb: null };
  }
  const perDay = text.match(/([0-9]+(?:\.[0-9]+)?)\s*gb\s*\/\s*day|([0-9]+(?:\.[0-9]+)?)\s*gb\s*per\s*day/);
  if (perDay) {
    const dailyGb = Number(perDay[1] || perDay[2]);
    const days = Number(validityDays) || 1;
    return { totalGb: Number((dailyGb * days).toFixed(2)), unlimited: /unlimited/.test(text), dailyGb };
  }
  const gb = [...text.matchAll(/([0-9]+(?:\.[0-9]+)?)\s*gb/g)].map((match) => Number(match[1]));
  if (!gb.length) return { totalGb: null, unlimited: /unlimited/.test(text), dailyGb: null };
  const totalGb = gb.reduce((sum, value) => sum + value, 0);
  const days = Number(validityDays) || null;
  return {
    totalGb,
    unlimited: /unlimited/.test(text),
    dailyGb: days ? Number((totalGb / days).toFixed(3)) : null
  };
}

export function enrichPlan(plan) {
  const price = Number(plan.priceInr);
  const validityDays = Number(plan.validityDays) || null;
  const totalGb = plan.totalGb == null ? null : Number(plan.totalGb);
  const costPerDay = Number.isFinite(price) && validityDays ? Number((price / validityDays).toFixed(2)) : null;
  const costPerGb = Number.isFinite(price) && totalGb ? Number((price / totalGb).toFixed(2)) : null;
  return {
    ...plan,
    priceInr: Number.isFinite(price) ? price : null,
    validityDays,
    totalGb,
    costPerDay,
    costPerGb
  };
}

export function parseViPrepaidLdJson(html, sourceUrl) {
  const blocks = [...String(html || "").matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/gi)];
  const plans = [];
  for (const block of blocks) {
    let data;
    try {
      data = JSON.parse(block[1]);
    } catch {
      continue;
    }
    const rows = Array.isArray(data) ? data : [data];
    for (const row of rows) {
      if (row?.["@type"] !== "Product") continue;
      const props = Object.fromEntries((row.additionalProperty || []).map((item) => [item.name, item.value]));
      const price = Number(row.offers?.price ?? row.offers?.[0]?.price);
      if (!Number.isFinite(price) || price <= 0) continue;
      const validityDays = parseValidityDays(props.Validity || row.description || "");
      const data = parseDataGb(props["Benefit: Data"] || row.description || "", validityDays);
      plans.push(enrichPlan({
        id: `vi-prepaid-${price}-${validityDays || "na"}`,
        operator: "vi",
        planType: "prepaid",
        name: decodeHtml(row.name),
        priceInr: price,
        validityDays,
        validityLabel: props.Validity || "",
        dataLabel: props["Benefit: Data"] || "",
        totalGb: data.totalGb,
        dailyGb: data.dailyGb,
        unlimited: data.unlimited,
        sourceUrl
      }));
    }
  }
  return dedupePlans(plans);
}

export function parseViPostpaidHtml(html, sourceUrl) {
  const text = decodeHtml(html).replace(/\\n/g, " ").replace(/\\t/g, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  const plans = [];
  const re = /Vi Max\s*₹\s*([0-9,]+)\s*Postpaid Plan/gi;
  const matches = [...text.matchAll(re)];
  matches.forEach((match, index) => {
    const price = Number(String(match[1]).replace(/,/g, ""));
    if (!Number.isFinite(price) || price <= 0) return;
    const start = match.index + match[0].length;
    const end = matches[index + 1]?.index ?? Math.min(text.length, start + 500);
    const chunk = text.slice(start, end);
    const dataLine = (chunk.match(/Data\s*[–-]\s*(.+?)(?:Data Rollover|No of Postpaid|$)/i) || [])[1] || "";
    if (!dataLine) return;
    const data = parseDataGb(dataLine, 30);
    plans.push(enrichPlan({
      id: `vi-postpaid-${price}`,
      operator: "vi",
      planType: "postpaid",
      name: `Vi Max ₹${price} Postpaid Plan`,
      priceInr: price,
      validityDays: 30,
      validityLabel: "1 month",
      dataLabel: dataLine.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(),
      totalGb: data.totalGb,
      dailyGb: data.dailyGb,
      unlimited: data.unlimited,
      sourceUrl
    }));
  });
  return dedupePlans(plans);
}

export function parseAirtelPostpaidHtml(html, sourceUrl) {
  const text = decodeHtml(html).replace(/<[^>]+>/g, " ");
  const plans = [];
  const re = /₹\s*([0-9,]+)\s+unlimited postpaid plan([^.]{0,180})/gi;
  let match;
  while ((match = re.exec(text))) {
    const price = Number(String(match[1]).replace(/,/g, ""));
    if (!Number.isFinite(price) || price <= 0) continue;
    plans.push(enrichPlan({
      id: `airtel-postpaid-${price}`,
      operator: "airtel",
      planType: "postpaid",
      name: `Airtel ₹${price} unlimited postpaid plan`,
      priceInr: price,
      validityDays: 30,
      validityLabel: "1 month",
      dataLabel: "unlimited data",
      totalGb: null,
      dailyGb: null,
      unlimited: true,
      sourceUrl
    }));
  }
  return dedupePlans(plans);
}

function dedupePlans(plans) {
  const seen = new Set();
  return plans.filter((plan) => {
    const key = `${plan.operator}|${plan.planType}|${plan.priceInr}|${plan.name}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function recommendPlans(plans, dailyGb) {
  const usage = Number(dailyGb);
  const ranked = [...plans].sort((a, b) => {
    const aDay = a.costPerDay ?? Number.POSITIVE_INFINITY;
    const bDay = b.costPerDay ?? Number.POSITIVE_INFINITY;
    return aDay - bDay;
  });
  let best = null;
  if (Number.isFinite(usage) && usage > 0) {
    const fits = ranked.filter((plan) => plan.unlimited || (plan.dailyGb != null && plan.dailyGb + 0.05 >= usage));
    best = (fits.length ? fits : ranked).slice().sort((a, b) => {
      const aCost = a.costPerDay ?? Number.POSITIVE_INFINITY;
      const bCost = b.costPerDay ?? Number.POSITIVE_INFINITY;
      return aCost - bCost;
    })[0] || null;
  } else {
    const monthly = ranked.filter((plan) => {
      const days = plan.validityDays || 0;
      return days >= 20 && days <= 40 && plan.costPerGb != null;
    });
    best = (monthly.length ? monthly : ranked.filter((plan) => plan.costPerGb != null))
      .slice()
      .sort((a, b) => (a.costPerGb ?? Number.POSITIVE_INFINITY) - (b.costPerGb ?? Number.POSITIVE_INFINITY))[0]
      || ranked[0]
      || null;
  }
  return {
    plans: ranked.map((plan) => ({ ...plan, bestValue: Boolean(best && plan.id === best.id) })),
    bestValueId: best?.id || null
  };
}

async function fetchText(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_MS);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "text/html,application/json,*/*" },
      signal: controller.signal,
      redirect: "follow"
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return text;
  } finally {
    clearTimeout(timer);
  }
}

async function loadOperator(operator, planType) {
  const sourceUrl = OFFICIAL_URLS[operator]?.[planType];
  if (!sourceUrl) {
    return { operator, planType, liveStatus: "unavailable", sourceUrl: "", plans: [], note: "Unknown operator." };
  }
  try {
    if (operator === "vi" && planType === "prepaid") {
      const html = await fetchText(sourceUrl);
      const plans = parseViPrepaidLdJson(html, sourceUrl);
      if (!plans.length) throw new Error("No live Vi prepaid plans parsed");
      return { operator, planType, liveStatus: "live", sourceUrl, plans, note: "Live Vi prepaid plans parsed from the official page." };
    }
    if (operator === "vi" && planType === "postpaid") {
      const html = await fetchText(sourceUrl);
      const plans = parseViPostpaidHtml(html, sourceUrl);
      if (!plans.length) throw new Error("No live Vi postpaid plans parsed");
      return { operator, planType, liveStatus: "live", sourceUrl, plans, note: "Live Vi postpaid plans parsed from the official page." };
    }
    if (operator === "airtel" && planType === "postpaid") {
      const html = await fetchText(sourceUrl);
      const plans = parseAirtelPostpaidHtml(html, sourceUrl);
      if (!plans.length) throw new Error("No live Airtel postpaid plans parsed");
      return { operator, planType, liveStatus: "live", sourceUrl, plans, note: "Live Airtel postpaid plans parsed from the official page." };
    }
    await fetchText(sourceUrl).catch(() => "");
    return {
      operator,
      planType,
      liveStatus: "unavailable",
      sourceUrl,
      plans: [],
      note: "Live fetch is blocked or the official page did not publish parseable plan prices. Use the official recharge link."
    };
  } catch (err) {
    return {
      operator,
      planType,
      liveStatus: "unavailable",
      sourceUrl,
      plans: [],
      note: `Live fetch is blocked for this operator (${err.message}). Use the official recharge link.`
    };
  }
}

export async function getRechargePlans({
  operator = "all",
  planType = "prepaid",
  dailyGb = null,
  refresh = false
} = {}) {
  const type = planType === "postpaid" ? "postpaid" : "prepaid";
  const wanted = ["vi", "jio", "airtel", "bsnl"].includes(operator) ? [operator] : ["vi", "jio", "airtel", "bsnl"];
  const cacheKey = `${wanted.join(",")}|${type}`;
  const hit = cache.get(cacheKey);
  if (!refresh && hit && Date.now() - hit.at < CACHE_MS) {
    return finalizePayload(hit.payload, dailyGb, true);
  }
  const operators = [];
  for (const name of wanted) {
    operators.push(await loadOperator(name, type));
  }
  const payload = {
    ok: operators.some((row) => row.liveStatus === "live"),
    planType: type,
    fetchedAt: new Date().toISOString(),
    cacheHours: 6,
    operators
  };
  cache.set(cacheKey, { at: Date.now(), payload });
  return finalizePayload(payload, dailyGb, false);
}

function finalizePayload(payload, dailyGb, cached) {
  const operators = payload.operators.map((row) => {
    const ranked = recommendPlans(row.plans || [], dailyGb);
    return { ...row, plans: ranked.plans, bestValueId: ranked.bestValueId };
  });
  return { ...payload, operators, dailyGb: dailyGb == null ? null : Number(dailyGb), cached };
}

export function resetRechargeCache() {
  cache.clear();
}
