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
  const quantity = price > 0 ? (quoteOrderQty / price).toFixed(6) : asNumber(input.quantity).toFixed(6);
  if (side === "SELL" && asNumber(quantity) <= 0) throw fail("Live sell needs a live price to size the quantity.");

  if (exchange === "binance") {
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
