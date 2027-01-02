const SYMBOLS = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT", "DOGEUSDT"];
const COINGECKO_IDS = {
  BTCUSDT: "bitcoin",
  ETHUSDT: "ethereum",
  SOLUSDT: "solana",
  BNBUSDT: "binancecoin",
  XRPUSDT: "ripple",
  DOGEUSDT: "dogecoin"
};

const CACHE_MS = 8_000;
let cache = { at: 0, payload: null };

async function fetchJson(url, timeoutMs = 8000, fetchImpl = fetch) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      signal: controller.signal,
      headers: { Accept: "application/json" }
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

const FX_CACHE_MS = 10 * 60_000;
let fxCache = { at: 0, quote: null };

export function parseFxTimestamp(value) {
  if (value == null || value === "") return null;
  if (typeof value === "number" && Number.isFinite(value)) {
    const ms = value > 1e12 ? value : value * 1000;
    return new Date(ms).toISOString();
  }
  const raw = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return `${raw}T00:00:00.000Z`;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

export function pickFreshestFxQuote(quotes) {
  const valid = (quotes || []).filter((row) => Number.isFinite(row?.rate) && row.rate > 0 && row.sourceUpdatedAt);
  valid.sort((a, b) => Date.parse(b.sourceUpdatedAt) - Date.parse(a.sourceUpdatedAt));
  return valid[0] || null;
}

async function readFrankfurter(fetchImpl) {
  const urls = [
    "https://api.frankfurter.dev/v1/latest?from=USD&to=INR",
    "https://api.frankfurter.app/latest?from=USD&to=INR"
  ];
  let lastError = null;
  for (const url of urls) {
    try {
      const data = await fetchJson(url, 8000, fetchImpl);
      const rate = Number(data?.rates?.INR);
      const sourceUpdatedAt = parseFxTimestamp(data?.date);
      if (!Number.isFinite(rate) || rate <= 0 || !sourceUpdatedAt) throw new Error("frankfurter missing INR");
      return { rate, source: "Frankfurter", sourceUpdatedAt, url };
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error("frankfurter unavailable");
}

async function readErApi(fetchImpl) {
  const data = await fetchJson("https://open.er-api.com/v6/latest/USD", 8000, fetchImpl);
  const rate = Number(data?.rates?.INR);
  const sourceUpdatedAt = parseFxTimestamp(data?.time_last_update_unix || data?.time_last_update_utc);
  if (!Number.isFinite(rate) || rate <= 0 || !sourceUpdatedAt) throw new Error("er-api missing INR");
  return { rate, source: "open.er-api.com", sourceUpdatedAt, url: "https://open.er-api.com/v6/latest/USD" };
}

export async function fetchUsdInrQuote({ fetchImpl = fetch, now = Date.now(), refresh = false } = {}) {
  if (!refresh && fxCache.quote && now - fxCache.at < FX_CACHE_MS) {
    return { ...fxCache.quote, cached: true, stale: false };
  }
  const settled = await Promise.allSettled([readFrankfurter(fetchImpl), readErApi(fetchImpl)]);
  const quotes = settled.filter((row) => row.status === "fulfilled").map((row) => row.value);
  const freshest = pickFreshestFxQuote(quotes);
  if (freshest) {
    const quote = {
      ok: true,
      rate: freshest.rate,
      source: freshest.source,
      sourceUpdatedAt: freshest.sourceUpdatedAt,
      fetchedAt: new Date(now).toISOString(),
      stale: false,
      cached: false
    };
    fxCache = { at: now, quote };
    return quote;
  }
  if (fxCache.quote?.rate) {
    return {
      ...fxCache.quote,
      ok: true,
      cached: true,
      stale: true,
      note: `Last real USD/INR rate from ${fxCache.quote.source} on ${fxCache.quote.sourceUpdatedAt}.`
    };
  }
  const error = new Error("rate unavailable");
  error.code = "FX_UNAVAILABLE";
  throw error;
}

export async function fetchUsdInr(options) {
  const quote = await fetchUsdInrQuote(options);
  return quote.rate;
}

export function resetFxCache() {
  fxCache = { at: 0, quote: null };
}

function normalizeBinanceTickers(rows) {
  const prices = {};
  for (const row of Array.isArray(rows) ? rows : []) {
    const symbol = String(row.symbol || "");
    if (!SYMBOLS.includes(symbol)) continue;
    const price = Number(row.lastPrice ?? row.price);
    if (!Number.isFinite(price)) continue;
    prices[symbol] = {
      symbol,
      price,
      changePct: Number(row.priceChangePercent || 0),
      high: Number(row.highPrice || price),
      low: Number(row.lowPrice || price)
    };
  }
  return prices;
}

async function fetchBinance() {
  const encoded = encodeURIComponent(JSON.stringify(SYMBOLS));
  const urls = [
    `https://data-api.binance.vision/api/v3/ticker/24hr?symbols=${encoded}`,
    `https://api.binance.com/api/v3/ticker/24hr?symbols=${encoded}`
  ];
  let lastError = null;
  for (const url of urls) {
    try {
      const rows = await fetchJson(url);
      const prices = normalizeBinanceTickers(rows);
      if (Object.keys(prices).length >= 4) {
        return { source: url.includes("binance.vision") ? "binance-vision" : "binance", prices };
      }
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error("Binance price fetch failed");
}

async function fetchCoinGecko(usdInr) {
  const ids = Object.values(COINGECKO_IDS).join(",");
  const data = await fetchJson(
    `https://api.coingecko.com/api/v3/simple/price?ids=${ids}&vs_currencies=usd,inr&include_24hr_change=true`
  );
  const prices = {};
  for (const symbol of SYMBOLS) {
    const row = data?.[COINGECKO_IDS[symbol]];
    const usd = Number(row?.usd);
    if (!Number.isFinite(usd)) continue;
    prices[symbol] = {
      symbol,
      price: usd,
      changePct: Number(row?.usd_24h_change || 0),
      high: usd,
      low: usd,
      inr: Number(row?.inr) || usd * usdInr
    };
  }
  if (Object.keys(prices).length < 4) throw new Error("CoinGecko price fetch incomplete");
  return { source: "coingecko", prices };
}

export async function getCryptoPrices({ force = false } = {}) {
  if (!force && cache.payload && Date.now() - cache.at < CACHE_MS) {
    return cache.payload;
  }

  let fx = null;
  try {
    fx = await fetchUsdInrQuote();
  } catch {
    fx = null;
  }
  const usdInr = Number(fx?.rate);
  const hasFx = Number.isFinite(usdInr) && usdInr > 0;
  let market;
  try {
    market = await fetchBinance();
  } catch {
    market = await fetchCoinGecko(hasFx ? usdInr : 0);
  }

  const coins = SYMBOLS.map((symbol) => {
    const row = market.prices[symbol] || { symbol, price: 0, changePct: 0, high: 0, low: 0 };
    const price = Number(row.price) || 0;
    const geckoInr = Number(row.inr);
    return {
      symbol,
      base: symbol.replace("USDT", ""),
      priceUsd: price,
      priceInr: Number.isFinite(geckoInr) && geckoInr > 0 ? geckoInr : hasFx ? price * usdInr : null,
      changePct: Number(row.changePct) || 0,
      highUsd: Number(row.high) || price,
      lowUsd: Number(row.low) || price
    };
  });

  const payload = {
    ok: true,
    source: market.source,
    usdInr: hasFx ? usdInr : null,
    usdInrSource: fx?.source || null,
    usdInrUpdatedAt: fx?.sourceUpdatedAt || null,
    usdInrStale: Boolean(fx?.stale),
    updatedAt: new Date().toISOString(),
    refreshMs: 12000,
    coins
  };
  cache = { at: Date.now(), payload };
  return payload;
}

export async function getCryptoKlines({ symbol = "BTCUSDT", interval = "15m", limit = 48 } = {}) {
  const safeSymbol = SYMBOLS.includes(symbol) ? symbol : "BTCUSDT";
  const safeInterval = ["1m", "5m", "15m", "1h", "4h", "1d"].includes(interval) ? interval : "15m";
  const safeLimit = Math.min(200, Math.max(8, Number(limit) || 48));
  const urls = [
    `https://data-api.binance.vision/api/v3/klines?symbol=${safeSymbol}&interval=${safeInterval}&limit=${safeLimit}`,
    `https://api.binance.com/api/v3/klines?symbol=${safeSymbol}&interval=${safeInterval}&limit=${safeLimit}`
  ];
  let lastError = null;
  for (const url of urls) {
    try {
      const rows = await fetchJson(url);
      if (!Array.isArray(rows) || rows.length < 8) throw new Error("incomplete klines");
      return rows.map((row) => ({
        t: Number(row[0]),
        o: Number(row[1]),
        h: Number(row[2]),
        l: Number(row[3]),
        c: Number(row[4])
      }));
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error("Kline fetch failed");
}

export { SYMBOLS };
