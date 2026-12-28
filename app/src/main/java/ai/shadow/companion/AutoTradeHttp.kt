package ai.shadow.companion

import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.nio.charset.StandardCharsets

object AutoTradeHttp {
    private const val LIVE_ORDER_URL = "https://shadow-v2-kohl.vercel.app/api/trade/live-order"
    private const val SPOT_BALANCE_URL = "https://shadow-v2-kohl.vercel.app/api/trade/spot-balance"
    private const val CONNECT_MS = 15_000
    private const val READ_MS = 20_000

    data class MarketTick(
        val price: Double,
        val closes: List<Double>
    )

    data class LiveFill(
        val fillPrice: Double,
        val executedQty: Double,
        val quoteQty: Double
    )

    data class SpotBalance(
        val usdtFree: Double,
        val baseFree: Double,
        val minNotional: Double,
        val belowMinimum: Boolean
    )

    class LiveOrderException(
        message: String,
        val code: String = "",
        val availableUsdt: Double? = null,
        val minNotional: Double? = null
    ) : IllegalStateException(message)

    fun fetchMarket(symbol: String): MarketTick {
        val safe = symbol.uppercase()
        val klineUrls = listOf(
            "https://api.binance.com/api/v3/klines?symbol=${enc(safe)}&interval=15m&limit=48",
            "https://data-api.binance.vision/api/v3/klines?symbol=${enc(safe)}&interval=15m&limit=48"
        )
        var lastError: Exception? = null
        for (url in klineUrls) {
            try {
                val raw = get(url)
                val candles = JSONArray(raw)
                val closes = mutableListOf<Double>()
                for (i in 0 until candles.length()) {
                    val row = candles.optJSONArray(i) ?: continue
                    val close = row.optString(4).toDoubleOrNull() ?: continue
                    if (close > 0.0) closes.add(close)
                }
                if (closes.isNotEmpty()) {
                    return MarketTick(price = closes.last(), closes = closes)
                }
            } catch (err: Exception) {
                lastError = err
            }
        }
        val priceUrls = listOf(
            "https://api.binance.com/api/v3/ticker/price?symbol=${enc(safe)}",
            "https://data-api.binance.vision/api/v3/ticker/price?symbol=${enc(safe)}"
        )
        for (url in priceUrls) {
            try {
                val json = JSONObject(get(url))
                val price = json.optString("price").toDoubleOrNull() ?: json.optDouble("price", 0.0)
                if (price > 0.0) return MarketTick(price = price, closes = emptyList())
            } catch (err: Exception) {
                lastError = err
            }
        }
        throw lastError ?: IllegalStateException("Live price unavailable for $safe")
    }

    fun placeLiveOrder(payload: JSONObject): LiveFill {
        val body = postJson(LIVE_ORDER_URL, payload)
        val json = try {
            JSONObject(body.text)
        } catch (_: Exception) {
            JSONObject()
        }
        if (body.code !in 200..299 || !json.optBoolean("ok", false)) {
            val reason = json.optString("error").ifBlank {
                json.optString("reason").ifBlank { "Live order failed (${body.code})" }
            }
            throw LiveOrderException(
                reason,
                code = json.optString("code"),
                availableUsdt = if (json.has("availableUsdt")) json.optDouble("availableUsdt") else null,
                minNotional = if (json.has("minNotional")) json.optDouble("minNotional") else null
            )
        }
        val fillPrice = json.optDouble("fillPrice", payload.optDouble("price", 0.0))
        val executedQty = json.optDouble("executedQty", 0.0)
        val quoteQty = json.optDouble("quoteQty", payload.optDouble("quoteOrderQty", 0.0))
        return LiveFill(
            fillPrice = if (fillPrice > 0.0) fillPrice else payload.optDouble("price", 0.0),
            executedQty = executedQty,
            quoteQty = quoteQty
        )
    }

    fun fetchSpotBalance(payload: JSONObject): SpotBalance {
        val body = postJson(SPOT_BALANCE_URL, payload)
        val json = try {
            JSONObject(body.text)
        } catch (_: Exception) {
            JSONObject()
        }
        if (body.code !in 200..299 || !json.optBoolean("ok", false)) {
            val reason = json.optString("error").ifBlank { "Spot balance unavailable (${body.code})" }
            throw IllegalStateException(reason)
        }
        val usdt = json.optDouble("usdtFree", 0.0)
        val minNotional = json.optDouble("minNotional", AutoTradeRisk.MIN_NOTIONAL)
        return SpotBalance(
            usdtFree = usdt,
            baseFree = json.optDouble("baseFree", 0.0),
            minNotional = minNotional,
            belowMinimum = json.optBoolean("belowMinimum", usdt < minNotional)
        )
    }

    data class SentimentHint(
        val fearGreed: Int,
        val btcChangePct: Double,
        val regime: String,
        val strategy: String?,
        val pauseEntries: Boolean,
        val reason: String
    )

    fun fetchSentimentHint(): SentimentHint {
        val fngRaw = get("https://api.alternative.me/fng/?limit=1")
        val fng = JSONObject(fngRaw).optJSONArray("data")?.optJSONObject(0)
        val value = fng?.optString("value")?.toIntOrNull() ?: fng?.optInt("value", -1) ?: -1
        if (value < 0) throw IllegalStateException("Fear & Greed unavailable")
        var change = 0.0
        try {
            val ticker = JSONObject(get("https://data-api.binance.vision/api/v3/ticker/24hr?symbol=BTCUSDT"))
            change = ticker.optString("priceChangePercent").toDoubleOrNull() ?: ticker.optDouble("priceChangePercent", 0.0)
        } catch (_: Exception) {
            val ticker = JSONObject(get("https://api.binance.com/api/v3/ticker/24hr?symbol=BTCUSDT"))
            change = ticker.optString("priceChangePercent").toDoubleOrNull() ?: 0.0
        }
        val pause = kotlin.math.abs(change) >= 8.0 || (change <= -3.5 && value <= 25)
        return if (pause) {
            SentimentHint(value, change, "Safe Pause", null, true, "Extreme fear or BTC move. New entries paused; TP/SL stay active.")
        } else if (value >= 55 && change >= 1.5) {
            SentimentHint(value, change, "Momentum", "momentum", false, "Live greed and BTC uptrend.")
        } else {
            SentimentHint(value, change, "Dip Buyer", "dip", false, "Neutral or mild-dip regime.")
        }
    }

    fun sendTelegram(token: String, chatId: String, text: String) {
        if (token.isBlank() || chatId.isBlank() || text.isBlank()) return
        val url = "https://api.telegram.org/bot${enc(token)}/sendMessage"
        val payload = JSONObject()
            .put("chat_id", chatId)
            .put("text", text.take(3500))
        try {
            postJson(url, payload)
        } catch (_: Exception) {
            // Alerts must never crash the trading loop.
        }
    }

    private fun enc(value: String): String =
        URLEncoder.encode(value, StandardCharsets.UTF_8.name())

    private fun get(url: String): String {
        val conn = (URL(url).openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = CONNECT_MS
            readTimeout = READ_MS
            setRequestProperty("Accept", "application/json")
            setRequestProperty("User-Agent", "SHADOW-AutoTrade/7.3")
        }
        return read(conn)
    }

    private data class HttpText(val code: Int, val text: String)

    private fun postJson(url: String, payload: JSONObject): HttpText {
        val bytes = payload.toString().toByteArray(StandardCharsets.UTF_8)
        val conn = (URL(url).openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = CONNECT_MS
            readTimeout = READ_MS
            doOutput = true
            setRequestProperty("Content-Type", "application/json; charset=utf-8")
            setRequestProperty("Accept", "application/json")
            setRequestProperty("User-Agent", "SHADOW-AutoTrade/7.3")
        }
        conn.outputStream.use { it.write(bytes) }
        val code = conn.responseCode
        val stream = if (code in 200..299) conn.inputStream else conn.errorStream
        val text = stream?.use { input ->
            BufferedReader(InputStreamReader(input, StandardCharsets.UTF_8)).readText()
        } ?: ""
        conn.disconnect()
        return HttpText(code, text)
    }

    private fun read(conn: HttpURLConnection): String {
        try {
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val text = stream?.use { input ->
                BufferedReader(InputStreamReader(input, StandardCharsets.UTF_8)).readText()
            } ?: ""
            if (code !in 200..299) {
                throw IllegalStateException("HTTP $code ${text.take(180)}")
            }
            return text
        } finally {
            conn.disconnect()
        }
    }
}
