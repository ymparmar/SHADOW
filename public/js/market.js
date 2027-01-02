import { COINS, apiUrl, loadJson, saveJson } from "./core.js";

const CACHE_KEY = "shadow_price_cache_v6";
const GECKO = {
  BTCUSDT: "bitcoin",
  ETHUSDT: "ethereum",
  SOLUSDT: "solana",
  BNBUSDT: "binancecoin",
  XRPUSDT: "ripple",
  DOGEUSDT: "dogecoin"
};

async function fetchJson(url) {
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

const FX_CACHE_KEY = "shadow_fx_usd_inr_v864";

async function usdInrQuote() {
  try {
    const data = await fetchJson(apiUrl("/api/fx/usd-inr"));
    const rate = Number(data?.rate || data?.usdInr);
    if (data?.ok !== false && Number.isFinite(rate) && rate > 0 && data?.sourceUpdatedAt) {
      const quote = {
        rate,
        source: data.source || "backend",
        sourceUpdatedAt: data.sourceUpdatedAt,
        stale: Boolean(data.stale),
        note: data.note || ""
      };
      saveJson(FX_CACHE_KEY, quote);
      return quote;
    }
  } catch { /* backend FX unavailable */ }
  const cached = loadJson(FX_CACHE_KEY, null);
  if (cached?.rate && cached?.sourceUpdatedAt) {
    return {
      ...cached,
      stale: true,
      note: `Last real USD/INR rate from ${cached.source || "cache"} on ${cached.sourceUpdatedAt}.`
    };
  }
  return { rate: null, source: null, sourceUpdatedAt: null, stale: false, note: "rate unavailable" };
}

function pack(source, quote, rows) {
  const usdInrRate = Number(quote?.rate);
  const hasFx = Number.isFinite(usdInrRate) && usdInrRate > 0;
  return {
    ok: true,
    source,
    usdInr: hasFx ? usdInrRate : null,
    usdInrSource: quote?.source || null,
    usdInrUpdatedAt: quote?.sourceUpdatedAt || null,
    usdInrStale: Boolean(quote?.stale),
    usdInrNote: quote?.note || (hasFx ? "" : "rate unavailable"),
    updatedAt: new Date().toISOString(),
    coins: COINS.map((symbol) => {
      const row = rows[symbol] || {};
      const priceUsd = Number(row.priceUsd || 0);
      const directInr = Number(row.priceInr);
      return {
        symbol,
        base: symbol.replace("USDT", ""),
        priceUsd,
        priceInr: Number.isFinite(directInr) && directInr > 0 ? directInr : hasFx ? priceUsd * usdInrRate : null,
        changePct: Number(row.changePct || 0)
      };
    })
  };
}

async function fromBackend() {
  const data = await fetchJson(apiUrl("/api/crypto/prices"));
  if (!data?.coins?.length) throw new Error("empty backend prices");
  return data;
}

async function fromBinance(rate) {
  const encoded = encodeURIComponent(JSON.stringify(COINS));
  const urls = [
    `https://data-api.binance.vision/api/v3/ticker/24hr?symbols=${encoded}`,
    `https://api.binance.com/api/v3/ticker/24hr?symbols=${encoded}`
  ];
  for (const url of urls) {
    try {
      const rows = await fetchJson(url);
      const map = {};
      for (const row of rows) {
        map[row.symbol] = {
          priceUsd: Number(row.lastPrice),
          changePct: Number(row.priceChangePercent)
        };
      }
      if (Object.keys(map).length >= 4) return pack("binance-client", rate, map);
    } catch { /* next */ }
  }
  throw new Error("binance client failed");
}

async function fromGecko(rate) {
  const ids = Object.values(GECKO).join(",");
  const data = await fetchJson(`https://api.coingecko.com/api/v3/simple/price?ids=${ids}&vs_currencies=usd,inr&include_24hr_change=true`);
  const map = {};
  for (const symbol of COINS) {
    const row = data[GECKO[symbol]] || {};
    map[symbol] = {
      priceUsd: Number(row.usd || 0),
      priceInr: Number(row.inr || 0),
      changePct: Number(row.usd_24h_change || 0)
    };
  }
  return pack("coingecko-client", rate, map);
}

export async function fetchLivePrices() {
  try {
    const data = await fromBackend();
    saveJson(CACHE_KEY, data);
    return data;
  } catch { /* static host or backend down */ }

  const quote = await usdInrQuote();
  try {
    const data = await fromBinance(quote);
    saveJson(CACHE_KEY, data);
    return data;
  } catch { /* gecko */ }

  try {
    const data = await fromGecko(quote);
    saveJson(CACHE_KEY, data);
    return data;
  } catch {
    const cached = loadJson(CACHE_KEY, null);
    if (cached?.coins) return { ...cached, source: `${cached.source || "cache"}-stale` };
    throw new Error("Live prices unavailable");
  }
}

export async function fetchKlines(symbol = "BTCUSDT", interval = "15m", limit = 48) {
  const urls = [
    apiUrl(`/api/crypto/klines?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(interval)}&limit=${limit}`),
    `https://data-api.binance.vision/api/v3/klines?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(interval)}&limit=${limit}`,
    `https://api.binance.com/api/v3/klines?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(interval)}&limit=${limit}`
  ];
  for (const url of urls) {
    try {
      const rows = await fetchJson(url);
      const candles = (Array.isArray(rows) ? rows : rows.candles || []).map((row) => {
        if (Array.isArray(row)) {
          return { t: Number(row[0]), o: Number(row[1]), h: Number(row[2]), l: Number(row[3]), c: Number(row[4]) };
        }
        return row;
      }).filter((c) => Number.isFinite(c.c));
      if (candles.length >= 8) return candles;
    } catch { /* next */ }
  }
  throw new Error("Live chart unavailable");
}
