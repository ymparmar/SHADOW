package ai.shadow.companion

import org.json.JSONObject
import kotlin.math.abs

object AutoTradeWatch {
    const val HOLD_MS = 4 * 60 * 60 * 1000L
    const val STALE_MS = 30 * 60 * 1000L

    fun venue(live: Boolean) = if (live) "LIVE" else "PAPER"

    fun holdMessage(state: JSONObject, now: Long = System.currentTimeMillis()): String? {
        val positions = state.optJSONArray("positions") ?: return null
        if (positions.length() == 0) return null
        val pos = positions.optJSONObject(0) ?: return null
        val symbol = pos.optString("symbol", state.optString("pair", "BTCUSDT"))
        val base = symbol.replace("USDT", "")
        val entry = pos.optDouble("entry", 0.0)
        val px = state.optJSONObject("lastPrices")?.optDouble(symbol, state.optDouble("lastPrice", 0.0))
            ?: state.optDouble("lastPrice", 0.0)
        val qty = pos.optDouble("qty", 0.0)
        val dir = if (pos.optString("side") == "sell") -1.0 else 1.0
        val pnlPct = if (entry > 0 && px > 0) ((px - entry) / entry) * 100.0 * dir else 0.0
        val live = state.optBoolean("liveMode", false) || pos.optString("venue") == "live"
        val sign = if (pnlPct >= 0) "+" else ""
        return "[${venue(live)}] still holding $base @ ${"%.2f".format(entry)}, P&L $sign${"%.2f".format(pnlPct)}%"
    }

    fun shouldSendHold(state: JSONObject, lastHoldAt: Long, now: Long = System.currentTimeMillis()): Boolean {
        val open = state.optJSONArray("positions")?.length() ?: 0
        if (open <= 0) return false
        if (lastHoldAt <= 0L) return true
        return now - lastHoldAt >= HOLD_MS
    }

    fun isScanStale(lastScanAt: Long, now: Long = System.currentTimeMillis()): Boolean {
        if (lastScanAt <= 0L) return true
        return now - lastScanAt >= STALE_MS
    }

    fun staleMessage(live: Boolean, lastScanAt: Long, now: Long = System.currentTimeMillis()): String {
        val ageMin = if (lastScanAt <= 0L) -1 else ((now - lastScanAt) / 60000L).toInt()
        val age = if (ageMin < 0) "never" else "${ageMin}m ago"
        return "SHADOW [${venue(live)}] Auto-Trade watchdog: no market check for 30 minutes. Last check $age. Restarting the background scanner."
    }

    fun openPnl(state: JSONObject): Double {
        val positions = state.optJSONArray("positions") ?: return 0.0
        var sum = 0.0
        for (i in 0 until positions.length()) {
            val pos = positions.optJSONObject(i) ?: continue
            val symbol = pos.optString("symbol")
            val entry = pos.optDouble("entry", 0.0)
            val qty = pos.optDouble("qty", 0.0)
            val px = state.optJSONObject("lastPrices")?.optDouble(symbol, entry) ?: entry
            val dir = if (pos.optString("side") == "sell") -1.0 else 1.0
            sum += (px - entry) * qty * dir
        }
        return sum
    }

    fun riskLine(state: JSONObject): String {
        val sl = state.optDouble("activeSl", state.optDouble("sl", 1.6))
        val tp = state.optDouble("activeTp", state.optDouble("tp", 2.4))
        return "SL ${"%.2f".format(sl)}% · TP ${"%.2f".format(tp)}%"
    }

    fun absPnl(value: Double) = abs(value)
}
