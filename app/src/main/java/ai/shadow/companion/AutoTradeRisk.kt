package ai.shadow.companion

import org.json.JSONObject
import kotlin.math.max
import kotlin.math.min

object AutoTradeRisk {
    const val DEFAULT_TP = 2.4
    const val DEFAULT_SL = 1.6
    const val DEFAULT_TRAIL = 0.7
    const val DEFAULT_TRAIL_ACTIVATE = 1.2
    const val DEFAULT_BE_TRIGGER = 0.8
    const val DEFAULT_BE_OFFSET = 0.15
    const val DEFAULT_COOLDOWN_HOURS = 2.0
    const val MIN_NOTIONAL = 5.5
    const val FEE_ROUND_TRIP_PCT = 0.2
    const val BALANCE_USE_RATIO = 0.98

    data class ExitDecision(
        val close: Boolean,
        val reason: String?,
        val position: JSONObject
    )

    data class Pnl(
        val netUsd: Double,
        val netPct: Double
    )

    data class Trend(
        val ok: Boolean,
        val reason: String
    )

    data class BuySize(
        val ok: Boolean,
        val quoteOrderQty: Double,
        val freeUsdt: Double,
        val minNotional: Double,
        val reason: String
    )

    fun venueTag(live: Boolean): String = if (live) "LIVE" else "PAPER"

    fun reasonLabel(reason: String?): String {
        return when (reason?.lowercase()) {
            "tp", "take profit" -> "Take Profit"
            "sl", "stop loss" -> "Stop Loss"
            "trail", "trailing sl" -> "Trailing SL"
            "be", "break-even sl", "breakeven" -> "Break-Even SL"
            else -> "Signal"
        }
    }

    fun formatTradeAlert(
        live: Boolean,
        background: Boolean,
        side: String,
        symbol: String,
        price: Double,
        reason: String? = null,
        entry: Double? = null,
        exit: Double? = null,
        pnlPct: Double? = null,
        pnlUsd: Double? = null
    ): String {
        val prefix = if (background) "SHADOW [${venueTag(live)}] BG Trade" else "SHADOW [${venueTag(live)}] Trade"
        val sideText = side.uppercase()
        if (sideText == "SELL" && entry != null && exit != null && pnlPct != null && pnlUsd != null) {
            val pctText = "${if (pnlPct >= 0) "+" else ""}${"%.2f".format(pnlPct)}%"
            val usdText = "${if (pnlUsd >= 0) "+" else ""}${"%.2f".format(pnlUsd)} USDT"
            return "$prefix: SELL $symbol @ ${"%.2f".format(exit)} · Entry ${"%.2f".format(entry)} · Exit ${"%.2f".format(exit)} · P&L $pctText · $usdText net of ~0.2% fees · ${reasonLabel(reason)}"
        }
        val why = if (reason.isNullOrBlank()) "" else " · ${reasonLabel(reason)}"
        return "$prefix: $sideText $symbol @ ${"%.2f".format(price)}$why"
    }

    fun formatLiveFailure(live: Boolean, action: String, reason: String): String {
        return "SHADOW [${venueTag(live)}] BG Trade: $action failed · $reason"
    }

    fun formatMinBalance(available: Double, minNotional: Double = MIN_NOTIONAL): String {
        return "SHADOW [LIVE] BG Trade: Live BUY skipped · Spot USDT ${"%.3f".format(available)} available, need at least ${"%.2f".format(minNotional)} USDT. Waiting until balance is sufficient."
    }

    fun realizedPnl(side: String, entry: Double, exit: Double, qty: Double, notional: Double): Pnl {
        val dir = if (side.equals("sell", true)) -1.0 else 1.0
        val grossUsd = (exit - entry) * qty * dir
        val grossPct = if (entry > 0) ((exit - entry) / entry) * 100.0 * dir else 0.0
        val basis = if (notional > 0) notional else entry * qty
        val fees = basis * (FEE_ROUND_TRIP_PCT / 100.0)
        return Pnl(netUsd = grossUsd - fees, netPct = grossPct - FEE_ROUND_TRIP_PCT)
    }

    fun initialStop(entry: Double, slPct: Double, side: String): Double {
        return if (side.equals("sell", true)) entry * (1.0 + slPct / 100.0) else entry * (1.0 - slPct / 100.0)
    }

    fun updatePositionRisk(pos: JSONObject, price: Double, state: JSONObject): JSONObject {
        val side = pos.optString("side", "buy")
        val entry = pos.optDouble("entry", price)
        val sl = pos.optDouble("sl", state.optDouble("activeSl", state.optDouble("sl", DEFAULT_SL)))
        val beTrigger = pos.optDouble("beTrigger", state.optDouble("beTrigger", DEFAULT_BE_TRIGGER))
        val beOffset = pos.optDouble("beOffset", state.optDouble("beOffset", DEFAULT_BE_OFFSET))
        val trailEnabled = if (pos.has("trailEnabled")) pos.optBoolean("trailEnabled", true) else state.optBoolean("trailEnabled", true)
        val trailActivate = pos.optDouble("trailActivate", state.optDouble("trailActivate", DEFAULT_TRAIL_ACTIVATE))
        val trailPct = pos.optDouble("trail", state.optDouble("activeTrail", state.optDouble("trail", DEFAULT_TRAIL)))
        val peak = if (side.equals("buy", true)) {
            max(pos.optDouble("peak", entry), price)
        } else {
            min(pos.optDouble("peak", entry), price)
        }
        val move = if (entry > 0) ((price - entry) / entry) * 100.0 * if (side.equals("buy", true)) 1.0 else -1.0 else 0.0
        val peakMove = if (entry > 0) ((peak - entry) / entry) * 100.0 * if (side.equals("buy", true)) 1.0 else -1.0 else 0.0
        var stopPrice = if (pos.has("stopPrice")) pos.optDouble("stopPrice") else initialStop(entry, sl, side)
        var beArmed = pos.optBoolean("beArmed", false)
        var trailArmed = pos.optBoolean("trailArmed", false)

        if (move >= beTrigger || peakMove >= beTrigger) {
            beArmed = true
            val beStop = if (side.equals("buy", true)) entry * (1.0 + beOffset / 100.0) else entry * (1.0 - beOffset / 100.0)
            stopPrice = if (side.equals("buy", true)) max(stopPrice, beStop) else min(stopPrice, beStop)
        }
        if (trailEnabled && (peakMove >= trailActivate || move >= trailActivate)) {
            trailArmed = true
            val trailStop = if (side.equals("buy", true)) peak * (1.0 - trailPct / 100.0) else peak * (1.0 + trailPct / 100.0)
            stopPrice = if (side.equals("buy", true)) max(stopPrice, trailStop) else min(stopPrice, trailStop)
        }
        pos.put("peak", peak)
        pos.put("stopPrice", stopPrice)
        pos.put("beArmed", beArmed)
        pos.put("trailArmed", trailArmed)
        pos.put("sl", sl)
        pos.put("trail", trailPct)
        pos.put("trailEnabled", trailEnabled)
        pos.put("trailActivate", trailActivate)
        pos.put("beTrigger", beTrigger)
        pos.put("beOffset", beOffset)
        return pos
    }

    fun evaluateExit(pos: JSONObject, price: Double, state: JSONObject): ExitDecision {
        val next = updatePositionRisk(pos, price, state)
        val side = next.optString("side", "buy")
        val entry = next.optDouble("entry", price)
        val tp = next.optDouble("tp", state.optDouble("activeTp", state.optDouble("tp", DEFAULT_TP)))
        val move = if (entry > 0) ((price - entry) / entry) * 100.0 * if (side.equals("buy", true)) 1.0 else -1.0 else 0.0
        if (tp > 0 && move >= tp) return ExitDecision(true, "tp", next)
        val stop = next.optDouble("stopPrice", initialStop(entry, next.optDouble("sl", DEFAULT_SL), side))
        val hit = if (side.equals("buy", true)) price <= stop else price >= stop
        if (hit) {
            val reason = when {
                next.optBoolean("trailArmed", false) -> "trail"
                next.optBoolean("beArmed", false) -> "be"
                else -> "sl"
            }
            return ExitDecision(true, reason, next)
        }
        return ExitDecision(false, null, next)
    }

    fun ema(values: List<Double>, period: Int): Double? {
        val list = values.filter { it > 0.0 }
        if (list.size < period) return null
        val k = 2.0 / (period + 1)
        var value = list.take(period).average()
        for (i in period until list.size) {
            value = list[i] * k + value * (1.0 - k)
        }
        return value
    }

    fun trendAllowsBuy(closes: List<Double>, strategy: String, enabled: Boolean): Trend {
        if (!enabled) return Trend(true, "Trend filter off")
        val list = closes.filter { it > 0.0 }
        if (list.size < 22) return Trend(true, "Trend filter warming up")
        val last = list.last()
        val lookback = list[max(0, list.size - 8)]
        val change = if (lookback > 0) ((last - lookback) / lookback) * 100.0 else 0.0
        val fast = ema(list, 9)
        val slow = ema(list, 21)
        val fallingKnife = change <= -1.8
        val downtrend = fast != null && slow != null && fast < slow && last < slow
        if (fallingKnife) return Trend(false, "Falling knife · 15m Δ ${"%.2f".format(change)}%")
        if (downtrend && strategy != "dip") {
            return Trend(false, "Downtrend filter · EMA9 below EMA21 · Δ ${"%.2f".format(change)}%")
        }
        if (downtrend && strategy == "dip" && change <= -1.2) {
            return Trend(false, "Dip blocked · sharp 15m dump Δ ${"%.2f".format(change)}%")
        }
        return Trend(true, "Trend OK")
    }

    fun cooldownUntil(now: Long, hours: Double): Long {
        return now + (max(0.0, hours) * 60.0 * 60.0 * 1000.0).toLong()
    }

    fun isCoolingDown(state: JSONObject, symbol: String, now: Long = System.currentTimeMillis()): Boolean {
        val until = state.optJSONObject("cooldowns")?.optLong(symbol, 0L) ?: 0L
        return until > now
    }

    fun remainingCooldownMs(state: JSONObject, symbol: String, now: Long = System.currentTimeMillis()): Long {
        val until = state.optJSONObject("cooldowns")?.optLong(symbol, 0L) ?: 0L
        return max(0L, until - now)
    }

    fun markCooldown(state: JSONObject, symbol: String, hours: Double, now: Long = System.currentTimeMillis()) {
        val map = state.optJSONObject("cooldowns") ?: JSONObject()
        map.put(symbol, cooldownUntil(now, hours))
        state.put("cooldowns", map)
    }

    data class Tune(
        val sl: Double,
        val tp: Double,
        val trail: Double,
        val beTrigger: Double,
        val cooldownHours: Double,
        val vol: Double?,
        val regime: String
    )

    fun realizedVolPct(closes: List<Double>): Double? {
        val list = closes.filter { it > 0.0 }
        if (list.size < 8) return null
        var sum = 0.0
        var count = 0
        for (i in 1 until list.size) {
            sum += kotlin.math.abs((list[i] - list[i - 1]) / list[i - 1]) * 100.0
            count += 1
        }
        return if (count == 0) null else sum / count
    }

    fun autoTuneRisk(
        closes: List<Double>,
        fearGreed: Int?,
        btcChangePct: Double?,
        enabled: Boolean
    ): Tune {
        if (!enabled) {
            return Tune(DEFAULT_SL, DEFAULT_TP, DEFAULT_TRAIL, DEFAULT_BE_TRIGGER, DEFAULT_COOLDOWN_HOURS, realizedVolPct(closes), "manual")
        }
        val vol = realizedVolPct(closes)
        var sl = 1.6
        var tp = 2.4
        var trail = 0.7
        var cooldown = 2.0
        var regime = "normal"
        if (vol != null && vol < 0.22) {
            regime = "calm"
            sl = 1.5
            tp = 2.2
            trail = 0.6
            cooldown = 1.5
        } else if (vol != null && vol > 0.55) {
            regime = "volatile"
            sl = 1.8
            tp = 2.8
            trail = 0.8
            cooldown = 3.0
        }
        if (fearGreed != null && fearGreed <= 25) {
            sl = min(1.8, sl + 0.1)
            cooldown = min(4.0, cooldown + 0.5)
            regime = "$regime+fear"
        }
        if (fearGreed != null && fearGreed >= 70 && (btcChangePct ?: 0.0) > 0.0) {
            tp = min(3.2, tp + 0.2)
            regime = "$regime+greed"
        }
        return Tune(sl, tp, trail, DEFAULT_BE_TRIGGER, cooldown, vol, regime)
    }

    fun applyTune(state: JSONObject, tune: Tune) {
        state.put("sl", tune.sl)
        state.put("tp", tune.tp)
        state.put("trail", tune.trail)
        state.put("beTrigger", tune.beTrigger)
        state.put("cooldownHours", tune.cooldownHours)
        state.put("tuneRegime", tune.regime)
        if (tune.vol != null) state.put("tuneVol", tune.vol)
    }

    fun sizeLiveBuy(requested: Double, maxOrderUsdt: Double, freeUsdt: Double, minNotional: Double = MIN_NOTIONAL): BuySize {
        val minNeed = max(MIN_NOTIONAL, minNotional)
        val free = max(0.0, freeUsdt)
        val cap = max(minNeed, maxOrderUsdt)
        val spendable = kotlin.math.floor(free * BALANCE_USE_RATIO * 100.0) / 100.0
        if (free < minNeed || spendable < minNeed) {
            return BuySize(false, 0.0, free, minNeed, "Available Spot USDT is ${"%.3f".format(free)}. Need at least ${"%.2f".format(minNeed)} USDT.")
        }
        val quote = min(if (requested > 0) requested else cap, min(cap, spendable))
        val rounded = kotlin.math.floor(quote * 100.0) / 100.0
        if (rounded < minNeed) {
            return BuySize(false, 0.0, free, minNeed, "Sized live BUY ${"%.2f".format(rounded)} USDT is below the ${"%.2f".format(minNeed)} USDT minimum.")
        }
        return BuySize(true, rounded, free, minNeed, "ok")
    }
}
