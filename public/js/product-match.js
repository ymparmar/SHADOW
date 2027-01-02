export function normalizeProductText(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/&amp;/g, "&")
    .replace(/([0-9])\s*kgs?\b/g, "$1kg")
    .replace(/([0-9])\s*(kg|g|gb|tb|ml|l)\b/g, "$1$2")
    .replace(/[^a-z0-9+]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hasBoundedToken(hay, token) {
  return new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(token)}(?![a-z0-9])`).test(hay);
}

export function queryTokens(query) {
  return normalizeProductText(query).split(" ").filter((token) => token.length > 1 || /^[0-9]/.test(token));
}

function modelTokens(query) {
  return queryTokens(query).filter((token) => /[0-9]/.test(token));
}

function looseTokenHit(hay, token) {
  if (/[0-9]/.test(token)) return hasBoundedToken(hay, token);
  if (hay.includes(token)) return true;
  if (token.endsWith("s") && hay.includes(token.slice(0, -1))) return true;
  if (!token.endsWith("s") && hay.includes(`${token}s`)) return true;
  return false;
}

function iphoneFamily(text) {
  const match = normalizeProductText(text).match(/\biphone\s*([0-9]+)\s*(e|plus|pro max|pro)?\b/);
  if (!match) return null;
  return `${match[1]}${match[2] ? ` ${match[2]}` : ""}`;
}

function rockerzFamily(text) {
  const hay = normalizeProductText(text);
  const match = hay.match(/\brockerz\s*(plus\s*)?([0-9]+)\b/);
  if (!match) return null;
  return `${match[1] ? "plus " : ""}${match[2]}`;
}

export function classifyProductMatch(title, query) {
  const hay = normalizeProductText(title);
  const wanted = normalizeProductText(query);
  if (!hay || !wanted) return "none";
  const tokens = queryTokens(query);
  if (!tokens.length) return "none";

  const queryIphone = iphoneFamily(query);
  const titleIphone = iphoneFamily(title);
  if (queryIphone) {
    if (titleIphone === queryIphone) return "exact";
    if (titleIphone && titleIphone.startsWith(queryIphone.split(" ")[0])) return "variant";
    return "none";
  }

  const queryRockerz = rockerzFamily(query);
  const titleRockerz = rockerzFamily(title);
  if (queryRockerz) {
    if (titleRockerz === queryRockerz && tokens.every((token) => looseTokenHit(hay, token) || token === "boat")) return "exact";
    if (titleRockerz && titleRockerz.replace("plus ", "") === queryRockerz.replace("plus ", "")) return "variant";
    if (/\brockerz\b/.test(hay) && /\bboat\b/.test(wanted)) return "variant";
    return "none";
  }

  const models = modelTokens(query);
  const words = tokens.filter((token) => !/[0-9]/.test(token));
  const wordsHit = words.every((token) => looseTokenHit(hay, token));
  if (!wordsHit) {
    const closeWords = words.filter((token) => looseTokenHit(hay, token)).length;
    return closeWords && models.length ? "variant" : "none";
  }
  if (!models.length) return "exact";
  if (models.every((token) => hasBoundedToken(hay, token))) return "exact";
  return "variant";
}

export function rankProductResults(items, query) {
  const exact = [];
  const alternatives = [];
  for (const item of items || []) {
    const kind = classifyProductMatch(item.title, query);
    if (kind === "exact") exact.push({ ...item, matchKind: "exact" });
    else if (kind === "variant") alternatives.push({ ...item, matchKind: "variant" });
  }
  const byPrice = (a, b) => (a.priceInr || 1e12) - (b.priceInr || 1e12) || (b.discountPct || 0) - (a.discountPct || 0);
  exact.sort(byPrice);
  alternatives.sort(byPrice);
  const priced = exact.filter((item) => Number(item.priceInr) > 0);
  const cheapest = priced[0] || null;
  const bestDiscount = [...exact].sort((a, b) => (b.discountPct || 0) - (a.discountPct || 0) || (a.priceInr || 1e12) - (b.priceInr || 1e12))[0] || null;
  const specific = modelTokens(query).length > 0 || /\biphone\b/.test(normalizeProductText(query));
  return {
    exact,
    alternatives,
    items: specific ? [...exact, ...alternatives] : (exact.length ? exact : alternatives),
    cheapest,
    bestDiscount: bestDiscount?.discountPct ? bestDiscount : null,
    exactFound: exact.length > 0,
    specific,
    note: specific && !exact.length
      ? `Exact item "${query}" was not found in the live priced results. Close alternatives are listed separately.`
      : ""
  };
}

export function couponMatchesQuery(title, store, query) {
  const hay = normalizeProductText(`${title || ""} ${store || ""}`);
  const tokens = queryTokens(query);
  if (!tokens.length) return true;
  return tokens.every((token) => looseTokenHit(hay, token));
}
