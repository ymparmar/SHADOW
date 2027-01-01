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

async function fetchJson(url, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: "application/json" }
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchUsdInr() {
  const sources = [
    async () => {
      const data = await fetchJson("https://api.frankfurter.app/latest?from=USD&to=INR");
      const rate = Number(data?.rates?.INR);
      if (!Number.isFinite(rate) || rate <= 0) throw new Error("frankfurter missing INR");
      return rate;
    },
    async () => {
      const data = await fetchJson("https://open.er-api.com/v6/latest/USD");
      const rate = Number(data?.rates?.INR);
      if (!Number.isFinite(rate) || rate <= 0) throw new Error("er-api missing INR");
      return rate;
    }
  ];
  for (const source of sources) {
    try {
      return await source();
    } catch {
      // try next FX source
    }
  }
  return 83.5;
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

  const usdInr = await fetchUsdInr();
  let market;
  try {
    market = await fetchBinance();
  } catch {
    market = await fetchCoinGecko(usdInr);
  }

  const coins = SYMBOLS.map((symbol) => {
    const row = market.prices[symbol] || { symbol, price: 0, changePct: 0, high: 0, low: 0 };
    const price = Number(row.price) || 0;
    return {
      symbol,
      base: symbol.replace("USDT", ""),
      priceUsd: price,
      priceInr: Number(row.inr) || price * usdInr,
      changePct: Number(row.changePct) || 0,
      highUsd: Number(row.high) || price,
      lowUsd: Number(row.low) || price
    };
  });

  const payload = {
    ok: true,
    source: market.source,
    usdInr,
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
