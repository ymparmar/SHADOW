import { COINS, loadJson, saveJson } from "./core.js";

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

async function usdInr() {
  try {
    const data = await fetchJson("https://api.frankfurter.app/latest?from=USD&to=INR");
    if (data?.rates?.INR) return Number(data.rates.INR);
  } catch { /* fallback */ }
  try {
    const data = await fetchJson("https://open.er-api.com/v6/latest/USD");
    if (data?.rates?.INR) return Number(data.rates.INR);
  } catch { /* fallback */ }
  return 83.5;
}

function pack(source, usdInrRate, rows) {
  return {
    ok: true,
    source,
    usdInr: usdInrRate,
    updatedAt: new Date().toISOString(),
    coins: COINS.map((symbol) => {
      const row = rows[symbol] || {};
      const priceUsd = Number(row.priceUsd || 0);
      return {
        symbol,
        base: symbol.replace("USDT", ""),
        priceUsd,
        priceInr: Number(row.priceInr || priceUsd * usdInrRate),
        changePct: Number(row.changePct || 0)
      };
    })
  };
}

async function fromBackend() {
  const data = await fetchJson("/api/crypto/prices");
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

  const rate = await usdInr();
  try {
    const data = await fromBinance(rate);
    saveJson(CACHE_KEY, data);
    return data;
  } catch { /* gecko */ }

  try {
    const data = await fromGecko(rate);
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
    `/api/crypto/klines?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(interval)}&limit=${limit}`,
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
