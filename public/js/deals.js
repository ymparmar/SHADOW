import { $, escapeHtml, loadJson, saveJson, toast , apiOrigin } from "./core.js";
import { classifyProductMatch } from "./product-match.js";
import { liveUpdatedLabel } from "./freshness.js";
import { sendTelegramAlert } from "./alerts.js";

const WATCH_KEY = "shadow_deal_watch_v72";
const DEAL_CFG_KEY = "shadow_deal_cfg_v72";
const SEEN_ALERT_KEY = "shadow_deal_alert_seen_v72";
const API_ORIGIN = apiOrigin();

const STORE_COMPARE = [
  { store: "Amazon.in", url: (q) => `https://www.amazon.in/s?k=${encodeURIComponent(q)}` },
  { store: "Flipkart", url: (q) => `https://www.flipkart.com/search?q=${encodeURIComponent(q)}` },
  { store: "Myntra", url: (q) => `https://www.myntra.com/${encodeURIComponent(q)}` },
  { store: "Croma", url: (q) => `https://www.croma.com/searchB?q=${encodeURIComponent(q)}` }
];

let lastQuery = "";
let category = "all";
let mode = "shopping";
let lastCoords = null;
let searchSeq = 0;

function dealConfig() {
  return { telegramWatch: false, ...loadJson(DEAL_CFG_KEY, {}) };
}

function saveDealConfig(patch) {
  const next = { ...dealConfig(), ...patch };
  saveJson(DEAL_CFG_KEY, next);
  return next;
}

function watchlist() {
  return loadJson(WATCH_KEY, []);
}

function saveWatchlist(rows) {
  saveJson(WATCH_KEY, rows.slice(0, 40));
}

function money(value) {
  return Number.isFinite(Number(value)) ? `₹${Number(value).toLocaleString("en-IN")}` : "";
}

async function fetchJson(path) {
  const res = await fetch(`${API_ORIGIN}${path}`, { headers: { Accept: "application/json" } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

function compareRow(query) {
  return STORE_COMPARE.map((row) => `
    <a class="ghost-btn small deal-compare" href="${row.url(query)}" target="_blank" rel="noopener">${escapeHtml(row.store)}</a>
  `).join("");
}

function renderDealResults(data) {
  const exact = data.exactItems || [];
  const alternatives = data.alternatives || [];
  const summary = [];
  if (data.cheapest) summary.push(`Cheapest match: ${data.cheapest.store} · ${data.cheapest.title} · ₹${data.cheapest.priceInr}`);
  if (data.bestDiscount) summary.push(`Best discount: ${data.bestDiscount.discountPct}% off · ${data.bestDiscount.title}`);
  if (data.storesWithPrices?.length === 1) summary.push(`Only ${data.storesWithPrices[0]} returned live prices.`);
  const head = summary.length ? `<p class="muted">${escapeHtml(summary.join(" · "))}</p>` : "";
  if (exact.length || alternatives.length) {
    return head
      + exact.map((item) => dealCard(item)).join("")
      + (alternatives.length ? `<h3>Close alternatives</h3>${alternatives.map((item) => dealCard(item)).join("")}` : "");
  }
  return head + (data.items || []).map((item) => dealCard(item)).join("");
}

function dealCard(item, { watchable = true } = {}) {
  const price = Number(item.priceInr) > 0 ? money(item.priceInr) : "";
  const mrp = Number(item.mrpInr) > 0 ? money(item.mrpInr) : "";
  const discount = Number(item.discountPct) > 0 ? `${item.discountPct}% off` : "";
  const stamp = item.sourceDateLabel || (item.updatedLabel ? `Source date ${item.updatedLabel}` : "source date not published");
  return `
    <article class="deal-card">
      <div class="deal-top">
        <span class="deal-store">${escapeHtml(item.store || "Store")}</span>
        ${discount ? `<span class="deal-off">${escapeHtml(discount)}</span>` : ""}
      </div>
      <h3>${escapeHtml(item.title || "Untitled deal")}</h3>
      <div class="deal-price-row">
        ${price ? `<strong>${price}</strong>` : `<span class="muted">Live price not published</span>`}
        ${mrp ? `<s>${mrp}</s>` : ""}
      </div>
      <div class="muted">${escapeHtml(stamp)}${item.source ? ` · ${escapeHtml(item.source)}` : ""}</div>
      <div class="action-row">
        <a class="primary-btn small" href="${escapeHtml(item.url || "#")}" target="_blank" rel="noopener">Open</a>
        ${watchable ? `<button type="button" class="ghost-btn small" data-watch="${escapeHtml(item.id || item.url || item.title)}">Watch</button>` : ""}
        <button type="button" class="ghost-btn small" data-share="${escapeHtml(item.title || "")}" data-url="${escapeHtml(item.url || "")}" data-price="${escapeHtml(price)}">Share</button>
        <button type="button" class="ghost-btn small" data-tg-deal="${escapeHtml(item.title || "")}" data-url="${escapeHtml(item.url || "")}" data-price="${escapeHtml(price)}" data-store="${escapeHtml(item.store || "")}">Telegram</button>
      </div>
    </article>
  `;
}

function couponCard(item) {
  return `
    <article class="deal-card">
      <div class="deal-top">
        <span class="deal-store">${escapeHtml(item.store || "Store")}</span>
        <span class="deal-off">${escapeHtml(item.kind === "bank" ? "Bank offer" : "Coupon")}</span>
      </div>
      <h3>${escapeHtml(item.title || "Live offer")}</h3>
      <div class="muted">${item.code ? `Code ${escapeHtml(item.code)}` : escapeHtml(item.codeLabel || "Open the store page for the live code")}</div>
      <div class="muted">${escapeHtml(item.dateLabel || "Date not published by the source")}</div>
      <div class="action-row">
        <a class="primary-btn small" href="${escapeHtml(item.url || "#")}" target="_blank" rel="noopener">Open offer</a>
      </div>
    </article>
  `;
}

function renderWatchlist() {
  const box = $("#dealWatchlist");
  if (!box) return;
  const rows = watchlist();
  box.innerHTML = rows.map((item) => dealCard(item, { watchable: false })).join("")
    || '<p class="muted">No watched deals yet. Save a live result to track it here.</p>';
}

function renderCoupons(coupons = [], links = [], older = [], extra = {}) {
  const box = $("#dealCoupons");
  if (!box) return;
  const olderBlock = (older || []).length
    ? `<details class="older-offers"><summary>Older offers (${older.length})</summary>${older.map(couponCard).join("")}</details>`
    : "";
  const miss = extra.matched === false && extra.query
    ? `<p class="muted">No current offers matching "${escapeHtml(extra.query)}".</p>`
    : "";
  const other = (extra.otherCoupons || []).length
    ? `<h3>${extra.mode === "food" ? "Other current food offers" : "Other current shopping offers"}</h3>${extra.otherCoupons.map(couponCard).join("")}`
    : "";
  const matched = (coupons || []).map(couponCard).join("");
  box.innerHTML = (miss + (matched || (miss ? "" : '<p class="muted">No recently updated coupons right now. Use the store coupon pages below. SHADOW does not invent codes.</p>')) + other)
    + olderBlock;
  const linkBox = $("#dealCouponLinks");
  if (linkBox) {
    linkBox.innerHTML = (links || []).map((row) => `
      <a class="ghost-btn small" href="${escapeHtml(row.url)}" target="_blank" rel="noopener">${escapeHtml(row.label || row.store)}</a>
    `).join("");
  }
}

function renderFallbacks(fallbacks = [], query = "", nearbyUrl = "") {
  const box = $("#dealFallbacks");
  if (!box) return;
  box.innerHTML = `
    <p class="muted">Store search links are live destinations. They are labeled separately and do not invent prices.</p>
    <div class="deal-compare-row">${(fallbacks || []).map((row) => `
      <a class="ghost-btn small" href="${escapeHtml(row.url)}" target="_blank" rel="noopener">${escapeHtml(row.label || row.store)}</a>
    `).join("")}</div>
    ${query && mode === "shopping" ? `<div class="deal-compare-row">${compareRow(query)}</div>` : ""}
    <div class="action-row">
      <button type="button" class="primary-btn" id="btnNearbyShops">Compare Nearby Shops (Google Maps)</button>
    </div>
    ${nearbyUrl ? `<p class="muted"><a href="${escapeHtml(nearbyUrl)}" target="_blank" rel="noopener">Open nearby Maps search</a></p>` : ""}
  `;
  $("#btnNearbyShops")?.addEventListener("click", () => openNearby(query, nearbyUrl));
}

function getPosition() {
  return new Promise((resolve) => {
    if (lastCoords) return resolve(lastCoords);
    if (!navigator.geolocation) return resolve(null);
    if (document.featurePolicy && !document.featurePolicy.allowsFeature("geolocation")) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        lastCoords = { lat: pos.coords.latitude, lon: pos.coords.longitude };
        resolve(lastCoords);
      },
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60_000 }
    );
  });
}

async function openNearby(query, fallbackUrl) {
  const q = query || lastQuery;
  if (!q) return toast("Search a product first.");
  const coords = await getPosition();
  let url = fallbackUrl || `https://www.google.com/maps/search/${encodeURIComponent(`${q} near me`)}`;
  if (coords) {
    try {
      const geo = await fetchJson(`/api/geo/reverse?lat=${coords.lat}&lon=${coords.lon}`);
      url = `https://www.google.com/maps/search/${encodeURIComponent(`${q} shop ${geo.city || ""}`)}/@${coords.lat},${coords.lon},14z`;
      toast(geo.city ? `Nearby shops around ${geo.city}` : "Opening nearby Maps search");
    } catch {
      url = `https://www.google.com/maps/search/${encodeURIComponent(`${q} shop`)}/@${coords.lat},${coords.lon},14z`;
    }
  }
  window.open(url, "_blank", "noopener");
}

async function maybeWatchlistTelegram(items) {
  if (!dealConfig().telegramWatch) return;
  const keys = watchlist().map((row) => String(row.title || "").toLowerCase()).filter(Boolean);
  if (!keys.length) return;
  const seen = new Set(loadJson(SEEN_ALERT_KEY, []));
  for (const item of items || []) {
    const hay = String(item.title || "").toLowerCase();
    if (!keys.some((key) => classifyProductMatch(item.title, key) === "exact")) continue;
    const id = item.id || item.url || item.title;
    if (seen.has(id)) continue;
    const price = item.priceInr ? `₹${item.priceInr}` : "price not published";
    const result = await sendTelegramAlert(`SHADOW watchlist deal\n${item.store || ""} · ${item.title}\n${price}\n${item.dateLabel || ""}\n${item.url || ""}`);
    if (result.ok) {
      seen.add(id);
      toast("Watchlist deal sent to Telegram.");
    }
  }
  saveJson(SEEN_ALERT_KEY, [...seen].slice(-80));
}

async function runSearch(query) {
  const q = String(query || "").trim();
  if (q.length < 2) {
    toast(mode === "food" ? "Type a dish, restaurant, or grocery item." : "Type a product name to compare live prices.");
    return;
  }
  lastQuery = q;
  const seq = ++searchSeq;
  const activeMode = mode;
  $("#dealSearchMeta").textContent = activeMode === "food"
    ? "Fetching live food and grocery offers…"
    : "Fetching live Indian store prices…";
  $("#dealResults").innerHTML = "";
  const coords = await getPosition();
  if (seq !== searchSeq) return;
  try {
    if (activeMode === "food") {
      const data = await fetchJson(`/api/deals/food?q=${encodeURIComponent(q)}`);
      if (seq !== searchSeq) return;
      $("#dealSearchMeta").textContent = `${data.note || "Live food results"} · extracted “${data.query}”`;
      $("#dealResults").innerHTML = renderDealResults(data)
        || '<p class="muted">No live priced food/grocery deal matched. Coupons and app search links are below.</p>';
      renderCoupons(data.coupons || [], data.couponLinks || [], data.olderCoupons || [], {
        matched: data.couponMatched,
        query: data.query,
        otherCoupons: data.otherCoupons || [],
        mode: "food"
      });
      renderFallbacks(data.fallbacks || [], data.query || q);
      return;
    }
    const loc = coords ? `&lat=${coords.lat}&lon=${coords.lon}` : "";
    const data = await fetchJson(`/api/deals/search?q=${encodeURIComponent(q)}${loc}`);
    if (seq !== searchSeq) return;
    $("#dealSearchMeta").textContent = `${liveUpdatedLabel(data.fetchedAt)} · ${data.note || "Live results"} · extracted “${data.query}”`;
    $("#dealResults").innerHTML = renderDealResults(data)
      || '<p class="muted">No live priced matches came back for this query.</p>';
    renderCoupons(data.coupons || [], data.couponLinks || [], data.olderCoupons || [], {
      matched: data.couponMatched,
      query: data.query,
      otherCoupons: data.otherCoupons || [],
      mode: "shopping"
    });
    renderFallbacks(data.fallbacks || [], data.query || q, data.nearbyMapsUrl);
    if (data.errors?.length) toast(data.errors[0]);
  } catch (err) {
    if (seq !== searchSeq) return;
    $("#dealSearchMeta").textContent = err.message || "Live deal search failed.";
    renderFallbacks([], q);
  }
}

async function runTrending() {
  $("#dealTrendMeta").textContent = "Fetching today's live Indian discounts…";
  try {
    const cat = mode === "food" ? "grocery" : category;
    const data = await fetchJson(`/api/deals/trending?category=${encodeURIComponent(cat)}&mode=${encodeURIComponent(mode)}`);
    $("#dealTrendMeta").textContent = `${liveUpdatedLabel(data.fetchedAt)} · ${data.note || "Live feed"}`;
    $("#dealTrending").innerHTML = (data.items || []).map((item) => dealCard(item)).join("")
      || '<p class="muted">No live deals in this category right now.</p>';
    await maybeWatchlistTelegram(data.items || []);
  } catch (err) {
    $("#dealTrendMeta").textContent = err.message || "Live deal feed unavailable.";
    $("#dealTrending").innerHTML = '<p class="muted">Could not load the live feed. No placeholder prices are shown.</p>';
  }
}

function rememberDeal(id) {
  const cards = [...document.querySelectorAll(".deal-card")];
  const match = cards.find((card) => card.querySelector(`[data-watch="${CSS.escape(id)}"]`));
  if (!match) return;
  const title = match.querySelector("h3")?.textContent || "";
  const url = match.querySelector("a.primary-btn")?.getAttribute("href") || "";
  const store = match.querySelector(".deal-store")?.textContent || "";
  const priceText = match.querySelector(".deal-price-row strong")?.textContent || "";
  const priceInr = Number(String(priceText).replace(/[^\d.]/g, "")) || null;
  const rows = watchlist().filter((row) => row.id !== id);
  rows.unshift({ id, title, url, store, priceInr, savedAt: Date.now() });
  saveWatchlist(rows);
  renderWatchlist();
  toast("Saved to deal watchlist.");
}

async function shareDeal(title, url, price) {
  const text = [title, price, url].filter(Boolean).join(" · ");
  try {
    if (navigator.share) {
      await navigator.share({ title: "SHADOW deal", text, url });
      return;
    }
  } catch { /* fallback copy */ }
  try {
    await navigator.clipboard.writeText(text);
    toast("Deal copied.");
  } catch {
    toast(text);
  }
}

async function telegramDeal(title, url, price, store) {
  const result = await sendTelegramAlert(`SHADOW deal\n${store} · ${title}\n${price || "price not published"}\n${url}`);
  toast(result.ok ? "Deal sent to Telegram." : (result.reason || "Could not send Telegram deal."));
}

export function searchDealsFromInterest(query) {
  const input = $("#dealQuery");
  if (input) input.value = query;
  return runSearch(query);
}

export function initDeals() {
  const form = $("#dealSearchForm");
  if (!form) return;
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    runSearch($("#dealQuery").value);
  });
  $("#dealModeShop")?.addEventListener("click", () => {
    mode = "shopping";
    $("#dealModeShop")?.classList.add("active");
    $("#dealModeFood")?.classList.remove("active");
    $("#dealQuery").placeholder = "iPhone 16, AirPods, I'm thinking of buying…";
    $("#dealSearchMeta").textContent = "Search any product to compare live Indian store prices.";
    runTrending();
  });
  $("#dealModeFood")?.addEventListener("click", () => {
    mode = "food";
    category = "grocery";
    $("#dealModeFood")?.classList.add("active");
    $("#dealModeShop")?.classList.remove("active");
    document.querySelectorAll("[data-deal-cat]").forEach((btn) => btn.classList.toggle("active", btn.dataset.dealCat === "grocery"));
    $("#dealQuery").placeholder = "biryani, pizza, milk, cold coffee…";
    $("#dealSearchMeta").textContent = "Search a dish, restaurant, or grocery item for live coupons and app links.";
    $("#dealResults").innerHTML = "";
    renderCoupons([], []);
    renderFallbacks([], "");
    runTrending();
  });
  $("#dealCats")?.addEventListener("click", (event) => {
    const chip = event.target.closest("[data-deal-cat]");
    if (!chip) return;
    category = chip.dataset.dealCat;
    document.querySelectorAll("[data-deal-cat]").forEach((btn) => btn.classList.toggle("active", btn === chip));
    runTrending();
  });
  $("#dealTelegramToggle")?.addEventListener("click", () => {
    const next = !dealConfig().telegramWatch;
    saveDealConfig({ telegramWatch: next });
    $("#dealTelegramToggle").classList.toggle("on", next);
    $("#dealTelegramToggle").setAttribute("aria-pressed", String(next));
    toast(next ? "Watchlist Telegram deal alerts ON." : "Watchlist Telegram deal alerts OFF.");
  });
  $("#tab-deals")?.addEventListener("click", (event) => {
    const watch = event.target.closest("[data-watch]");
    if (watch) rememberDeal(watch.dataset.watch);
    const share = event.target.closest("[data-share]");
    if (share) shareDeal(share.dataset.share, share.dataset.url, share.dataset.price);
    const tg = event.target.closest("[data-tg-deal]");
    if (tg) telegramDeal(tg.dataset.tgDeal, tg.dataset.url, tg.dataset.price, tg.dataset.store);
  });
  const toggle = $("#dealTelegramToggle");
  if (toggle) {
    toggle.classList.toggle("on", Boolean(dealConfig().telegramWatch));
    toggle.setAttribute("aria-pressed", String(Boolean(dealConfig().telegramWatch)));
  }
  renderWatchlist();
  runTrending();
  $("#btnDealRefresh")?.addEventListener("click", () => runTrending());
  window.addEventListener("shadow:tab", (event) => {
    if (event.detail === "deals") runTrending();
  });
}
