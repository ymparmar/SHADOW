import crypto from "node:crypto";
import { SYMBOLS } from "./crypto.js";

const HARD_MAX_ORDER_USDT = 200;
const DEFAULT_MAX_ORDER_USDT = 50;

function hmacSha256(secret, payload, encoding = "hex") {
  return crypto.createHmac("sha256", secret).update(payload).digest(encoding);
}

function asNumber(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function fail(message, status = 400, extra = {}) {
  return Object.assign(new Error(message), { status, ...extra });
}

function sanitizeKey(raw) {
  if (typeof raw !== "string") return "";
  return raw.trim().slice(0, 180);
}

function sanitizeSecret(raw) {
  if (typeof raw !== "string") return "";
  return raw.trim().slice(0, 180);
}

async function readJson(res) {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text.slice(0, 400) };
  }
}

const LOT_SIZE_CACHE_MS = 60 * 60 * 1000;
const lotSizeCache = new Map();
const FALLBACK_LOT_SIZE = {
  BTCUSDT: { stepSize: "0.00001", minQty: "0.00001" },
  ETHUSDT: { stepSize: "0.0001", minQty: "0.0001" },
  SOLUSDT: { stepSize: "0.001", minQty: "0.001" },
  BNBUSDT: { stepSize: "0.001", minQty: "0.001" },
  XRPUSDT: { stepSize: "0.1", minQty: "0.1" },
  DOGEUSDT: { stepSize: "1", minQty: "1" }
};

function baseAssetOf(symbol) {
  return String(symbol || "").toUpperCase().replace(/USDT$/, "");
}

function normalizeDecimalString(value) {
  if (typeof value === "bigint") return value.toString();
  let raw = String(value ?? "").trim();
  if (!raw) return "0";
  if (/e/i.test(raw)) {
    const n = Number(raw);
    if (!Number.isFinite(n)) return "0";
    raw = n.toFixed(16);
  }
  if (raw.startsWith("+")) raw = raw.slice(1);
  if (raw.startsWith(".")) raw = `0${raw}`;
  if (!/^-?\d+(\.\d+)?$/.test(raw)) {
    const n = Number(raw);
    if (!Number.isFinite(n)) return "0";
    raw = n.toFixed(16);
  }
  if (raw.includes(".")) raw = raw.replace(/0+$/, "").replace(/\.$/, "");
  return raw || "0";
}

function decimalScale(value) {
  const raw = normalizeDecimalString(value);
  const dot = raw.indexOf(".");
  return dot < 0 ? 0 : raw.length - dot - 1;
}

function toScaledBigInt(value, scale) {
  const raw = normalizeDecimalString(value);
  const negative = raw.startsWith("-");
  const unsigned = negative ? raw.slice(1) : raw;
  const [wholeRaw, fracRaw = ""] = unsigned.split(".");
  const whole = wholeRaw.replace(/^0+(?=\d)/, "") || "0";
  const frac = (fracRaw + "0".repeat(scale)).slice(0, scale);
  const digits = `${whole}${frac}`.replace(/^0+(?=\d)/, "") || "0";
  const scaled = BigInt(digits);
  return negative ? -scaled : scaled;
}

function fromScaledBigInt(value, scale) {
  const negative = value < 0n;
  let digits = (negative ? -value : value).toString();
  if (scale <= 0) return `${negative ? "-" : ""}${digits}`;
  digits = digits.padStart(scale + 1, "0");
  const whole = digits.slice(0, -scale) || "0";
  const frac = digits.slice(-scale).replace(/0+$/, "");
  const out = frac ? `${whole}.${frac}` : whole;
  return negative ? `-${out}` : out;
}

function compareDecimal(a, b) {
  const scale = Math.max(decimalScale(a), decimalScale(b), 8);
  const left = toScaledBigInt(a, scale);
  const right = toScaledBigInt(b, scale);
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

function minDecimal(a, b) {
  return compareDecimal(a, b) <= 0 ? normalizeDecimalString(a) : normalizeDecimalString(b);
}

function floorToStep(quantity, stepSize) {
  const qty = normalizeDecimalString(quantity);
  const step = normalizeDecimalString(stepSize);
  if (compareDecimal(step, "0") <= 0) return qty;
  const scale = Math.max(decimalScale(qty), decimalScale(step), 8);
  const qtyInt = toScaledBigInt(qty, scale);
  const stepInt = toScaledBigInt(step, scale);
  if (stepInt <= 0n) return qty;
  if (qtyInt <= 0n) return "0";
  return fromScaledBigInt((qtyInt / stepInt) * stepInt, scale);
}

function fallbackLotSize(symbol) {
  return FALLBACK_LOT_SIZE[symbol] || { stepSize: "0.000001", minQty: "0.000001" };
}

async function fetchBinanceExchangeInfo(symbol) {
  const urls = [
    `https://api.binance.com/api/v3/exchangeInfo?symbol=${encodeURIComponent(symbol)}`,
    `https://data-api.binance.vision/api/v3/exchangeInfo?symbol=${encodeURIComponent(symbol)}`
  ];
  let lastError = null;
  for (const url of urls) {
    try {
      const res = await fetch(url, { headers: { Accept: "application/json" } });
      const data = await readJson(res);
      if (!res.ok) throw new Error(data.msg || `Binance exchangeInfo HTTP ${res.status}`);
      const info = Array.isArray(data.symbols) ? data.symbols.find((row) => row.symbol === symbol) || data.symbols[0] : null;
      if (!info) throw new Error("Binance exchangeInfo missing symbol");
      return info;
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error("Binance exchangeInfo fetch failed");
}

async function binanceLotSize(symbol) {
  const cached = lotSizeCache.get(symbol);
  if (cached && Date.now() - cached.at < LOT_SIZE_CACHE_MS) return cached.lot;
  try {
    const info = await fetchBinanceExchangeInfo(symbol);
    const filters = Array.isArray(info?.filters) ? info.filters : [];
    const lot = filters.find((row) => row.filterType === "LOT_SIZE") || {};
    const marketLot = filters.find((row) => row.filterType === "MARKET_LOT_SIZE") || {};
    const stepSize = normalizeDecimalString(
      compareDecimal(marketLot.stepSize || "0", "0") > 0 ? marketLot.stepSize : lot.stepSize || fallbackLotSize(symbol).stepSize
    );
    const minQty = normalizeDecimalString(
      compareDecimal(marketLot.minQty || "0", lot.minQty || "0") > 0
        ? marketLot.minQty
        : lot.minQty || fallbackLotSize(symbol).minQty
    );
    const parsed = {
      stepSize: compareDecimal(stepSize, "0") > 0 ? stepSize : fallbackLotSize(symbol).stepSize,
      minQty: compareDecimal(minQty, "0") > 0 ? minQty : fallbackLotSize(symbol).minQty
    };
    lotSizeCache.set(symbol, { at: Date.now(), lot: parsed });
    return parsed;
  } catch {
    const parsed = fallbackLotSize(symbol);
    lotSizeCache.set(symbol, { at: Date.now(), lot: parsed });
    return parsed;
  }
}

async function binanceFreeSpotBalance({ apiKey, apiSecret, asset }) {
  const timestamp = Date.now();
  const params = new URLSearchParams({
    timestamp: String(timestamp),
    recvWindow: "5000"
  });
  const signature = hmacSha256(apiSecret, params.toString());
  const url = `https://api.binance.com/api/v3/account?${params.toString()}&signature=${signature}`;
  const res = await fetch(url, {
    headers: { "X-MBX-APIKEY": apiKey, Accept: "application/json" }
  });
  const data = await readJson(res);
  if (!res.ok) {
    const msg = data.msg || data.message || `Binance account HTTP ${res.status}`;
    throw fail(`${msg} Check Spot wallet balance for this pair.`, res.status === 401 || res.status === 403 ? 403 : 400, {
      exchange: "binance",
      raw: data
    });
  }
  const row = (Array.isArray(data.balances) ? data.balances : []).find((item) => item.asset === asset);
  return normalizeDecimalString(row?.free || "0");
}

async function binanceSellQuantity({ apiKey, apiSecret, symbol, quantity }) {
  const lot = await binanceLotSize(symbol);
  const free = await binanceFreeSpotBalance({ apiKey, apiSecret, asset: baseAssetOf(symbol) });
  const capped = minDecimal(quantity, free);
  const floored = floorToStep(capped, lot.stepSize);
  if (compareDecimal(floored, "0") <= 0 || compareDecimal(floored, lot.minQty) < 0) {
    throw fail(
      `Live sell quantity ${floored} is below Binance LOT_SIZE for ${symbol}. Free Spot balance is ${free}.`,
      400,
      { exchange: "binance" }
    );
  }
  return floored;
}

async function binanceOrder({ apiKey, apiSecret, symbol, side, quoteOrderQty, quantity }) {
  const timestamp = Date.now();
  const params = new URLSearchParams({
    symbol,
    side,
    type: "MARKET",
    timestamp: String(timestamp),
    recvWindow: "5000",
    newOrderRespType: "FULL"
  });
  if (side === "BUY") params.set("quoteOrderQty", quoteOrderQty.toFixed(2));
  else params.set("quantity", quantity);
  const signature = hmacSha256(apiSecret, params.toString());
  const url = `https://api.binance.com/api/v3/order?${params.toString()}&signature=${signature}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "X-MBX-APIKEY": apiKey }
  });
  const data = await readJson(res);
  if (!res.ok) {
    const msg = data.msg || data.message || `Binance HTTP ${res.status}`;
    const hint = /permission|Invalid API-key|API-key format invalid|Signature/i.test(msg)
      ? " Check that the key is trade-only, IP-unrestricted or this server IP is allowed, and Spot trading is enabled."
      : /insufficient|balance/i.test(msg)
        ? " Check Spot wallet balance for this pair."
        : "";
    throw fail(`${msg}${hint}`, res.status === 401 || res.status === 403 ? 403 : 400, { exchange: "binance", raw: data });
  }
  const fills = Array.isArray(data.fills) ? data.fills : [];
  const executedQty = asNumber(data.executedQty);
  const quoteQty = asNumber(data.cummulativeQuoteQty);
  const fillPrice = executedQty > 0 ? quoteQty / executedQty : asNumber(fills[0]?.price);
  return {
    ok: true,
    live: true,
    exchange: "binance",
    orderId: data.orderId,
    status: data.status,
    symbol: data.symbol,
    side: data.side,
    executedQty,
    quoteQty,
    fillPrice
  };
}

async function bybitOrder({ apiKey, apiSecret, symbol, side, quoteOrderQty, quantity }) {
  const timestamp = String(Date.now());
  const recvWindow = "5000";
  const body = {
    category: "spot",
    symbol,
    side: side === "SELL" ? "Sell" : "Buy",
    orderType: "Market",
    qty: side === "BUY" ? quoteOrderQty.toFixed(2) : String(quantity),
    marketUnit: side === "BUY" ? "quoteCoin" : "baseCoin"
  };
  const payload = timestamp + apiKey + recvWindow + JSON.stringify(body);
  const sign = hmacSha256(apiSecret, payload);
  const res = await fetch("https://api.bybit.com/v5/order/create", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-BAPI-API-KEY": apiKey,
      "X-BAPI-TIMESTAMP": timestamp,
      "X-BAPI-RECV-WINDOW": recvWindow,
      "X-BAPI-SIGN": sign
    },
    body: JSON.stringify(body)
  });
  const data = await readJson(res);
  if (!res.ok || Number(data.retCode) !== 0) {
    const msg = data.retMsg || data.message || `Bybit HTTP ${res.status}`;
    throw fail(`${msg} Check Bybit trade permission and available balance.`, 400, { exchange: "bybit", raw: data });
  }
  return {
    ok: true,
    live: true,
    exchange: "bybit",
    orderId: data.result?.orderId || null,
    status: "submitted",
    symbol,
    side,
    executedQty: asNumber(quantity),
    quoteQty: quoteOrderQty,
    fillPrice: 0
  };
}

async function coindcxOrder({ apiKey, apiSecret, symbol, side, quoteOrderQty, quantity, price }) {
  const market = symbol.replace("USDT", "USDT");
  const body = {
    side: side === "SELL" ? "sell" : "buy",
    order_type: "market_order",
    market,
    total_quantity: side === "BUY" ? quoteOrderQty : asNumber(quantity),
    timestamp: Date.now()
  };
  if (price) body.price_per_unit = price;
  const payload = JSON.stringify(body);
  const signature = hmacSha256(apiSecret, payload);
  const res = await fetch("https://api.coindcx.com/exchange/v1/orders/create", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-AUTH-APIKEY": apiKey,
      "X-AUTH-SIGNATURE": signature
    },
    body: payload
  });
  const data = await readJson(res);
  if (!res.ok) {
    const msg = data.message || data.error || `CoinDCX HTTP ${res.status}`;
    throw fail(`${msg} Check CoinDCX trade permission and INR/USDT balance.`, 400, { exchange: "coindcx", raw: data });
  }
  const order = Array.isArray(data) ? data[0] : data;
  return {
    ok: true,
    live: true,
    exchange: "coindcx",
    orderId: order?.id || order?.order_id || null,
    status: order?.status || "submitted",
    symbol,
    side,
    executedQty: asNumber(order?.total_quantity || quantity),
    quoteQty: quoteOrderQty,
    fillPrice: asNumber(order?.avg_price || price)
  };
}

export async function placeLiveOrder(input = {}) {
  const apiKey = sanitizeKey(input.apiKey);
  const apiSecret = sanitizeSecret(input.apiSecret);
  if (!apiKey || !apiSecret) throw fail("Trade-only API key and secret are required.");

  const exchange = String(input.exchange || "binance").toLowerCase();
  const symbol = String(input.symbol || "BTCUSDT").toUpperCase();
  if (!SYMBOLS.includes(symbol)) throw fail("Unsupported trading pair.");

  const side = String(input.side || "").toUpperCase();
  if (side !== "BUY" && side !== "SELL") throw fail("Side must be BUY or SELL.");

  const maxOrderUsdt = Math.min(
    HARD_MAX_ORDER_USDT,
    Math.max(10, asNumber(input.maxOrderUsdt, DEFAULT_MAX_ORDER_USDT))
  );
  const quoteOrderQty = asNumber(input.quoteOrderQty);
  if (quoteOrderQty < 10) throw fail("Order size must be at least 10 USDT.");
  if (quoteOrderQty > maxOrderUsdt) {
    throw fail(`Order exceeds the max-order safety cap of ${maxOrderUsdt} USDT.`);
  }

  const dayPnl = asNumber(input.dayPnl);
  const dailyMaxLoss = Math.abs(asNumber(input.dailyMaxLoss, 50));
  if (dayPnl <= -dailyMaxLoss) {
    throw fail(`Daily loss guard blocked this live order. Day PnL ${dayPnl.toFixed(2)} USDT.`);
  }

  const price = asNumber(input.price);
  let quantity = price > 0 ? (quoteOrderQty / price).toFixed(8) : asNumber(input.quantity).toFixed(8);
  if (side === "SELL" && asNumber(quantity) <= 0) throw fail("Live sell needs a live price to size the quantity.");

  if (exchange === "binance") {
    if (side === "SELL") {
      quantity = await binanceSellQuantity({ apiKey, apiSecret, symbol, quantity });
    }
    return binanceOrder({ apiKey, apiSecret, symbol, side, quoteOrderQty, quantity });
  }
  if (exchange === "bybit") {
    return bybitOrder({ apiKey, apiSecret, symbol, side, quoteOrderQty, quantity });
  }
  if (exchange === "coindcx") {
    return coindcxOrder({ apiKey, apiSecret, symbol, side, quoteOrderQty, quantity, price });
  }
  throw fail("Unsupported exchange. Use Binance, Bybit, or CoinDCX.");
}
