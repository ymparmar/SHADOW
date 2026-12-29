package ai.shadow.companion

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

object AutoTradeEngine {
    private const val LIVE_ERROR_COOLDOWN_MS = 10 * 60 * 1000L
    private const val BALANCE_ERROR_COOLDOWN_MS = 30 * 60 * 1000L
    private val lock = Any()

    data class CycleResult(
        val pair: String,
        val liveMode: Boolean,
        val price: Double,
        val openPnl: Double,
        val botNote: String,
        val auto: Boolean,
        val halted: Boolean
    )

    fun runCycle(context: Context): CycleResult = synchronized(lock) {
        val app = context.applicationContext
        val state = AutoTradeStore.snapshot(app)
        resetDayIfNeeded(state)

        val pair = state.optString("pair", "BTCUSDT").uppercase().ifBlank { "BTCUSDT" }
        val liveMode = liveModeOn(state)
        var price = 0.0
        var note = state.optString("botNote", "Watching $pair")

        try {
            val refreshed = refreshMarketPrices(state, pair)
            price = refreshed.selectedPrice
            applyAutoTune(state, refreshed.selectedCloses)
            managePositions(app, state, refreshed.freshSymbols)
            if (price > 0.0) {
                val rsi = rsiFromCloses(refreshed.selectedCloses.ifEmpty { ticksOf(state, pair) })
                if (rsi != null) state.put("lastRsi", rsi)
                applyAdaptiveRegime(state)
                if (state.optBoolean("auto", false) && !state.optBoolean("halted", false)) {
                    note = if (state.optBoolean("adaptiveMode", false) && state.optBoolean("pauseEntries", false)) {
                        "Safe Pause · managing open risk only · TP/SL still active"
                    } else {
                        runStrategy(app, state, pair, price, rsi, refreshed.selectedCloses)
                    }
                } else if (state.optBoolean("halted", false)) {
                    note = "Daily guard halted the bot."
                } else {
                    note = "Auto-trade is off."
                }
            } else if (refreshed.freshSymbols.isNotEmpty()) {
                note = "Watching open positions · $pair price unavailable"
            } else {
                note = refreshed.error ?: "Price feed unavailable"
            }
        } catch (err: Exception) {
            note = err.message ?: "Price feed unavailable"
        }

        val now = System.currentTimeMillis()
        state.put("lastScanAt", now)
        state.put("nextScanAt", now + AutoTradeService.SCAN_MS)
        state.put("botNote", note)
        val openPnl = unrealized(state)
        val bumped = state.optBoolean("_bumped", false)
        state.remove("_bumped")
        AutoTradeStore.saveEngineState(app, state, price, note, bumpRevision = bumped)
        maybeHoldHeartbeat(app, now)

        CycleResult(
            pair = pair,
            liveMode = liveMode,
            price = price,
            openPnl = openPnl,
            botNote = note,
            auto = state.optBoolean("auto", false),
            halted = state.optBoolean("halted", false)
        )
    }

    private fun applyAutoTune(state: JSONObject, closes: List<Double>) {
        if (!state.optBoolean("autoTune", true)) {
            state.put("activeSl", state.optDouble("sl", AutoTradeRisk.DEFAULT_SL))
            state.put("activeTp", state.optDouble("tp", AutoTradeRisk.DEFAULT_TP))
            state.put("activeTrail", state.optDouble("trail", AutoTradeRisk.DEFAULT_TRAIL))
            state.put("activeCooldown", state.optDouble("cooldownHours", AutoTradeRisk.DEFAULT_COOLDOWN_HOURS))
            return
        }
        var fear = if (state.has("fearGreed")) state.optInt("fearGreed") else null
        var change = if (state.has("btcChangePct")) state.optDouble("btcChangePct") else null
        val last = state.optLong("sentimentAt", 0L)
        if (fear == null || System.currentTimeMillis() - last > 5 * 60_000L) {
            try {
                val hint = AutoTradeHttp.fetchSentimentHint()
                fear = hint.fearGreed
                change = hint.btcChangePct
                state.put("fearGreed", hint.fearGreed)
                state.put("btcChangePct", hint.btcChangePct)
                state.put("sentimentAt", System.currentTimeMillis())
            } catch (_: Exception) {
            }
        }
        val tune = AutoTradeRisk.autoTuneRisk(closes, fear, change, true)
        state.put("activeSl", tune.sl)
        state.put("activeTp", tune.tp)
        state.put("activeTrail", tune.trail)
        state.put("activeCooldown", tune.cooldownHours)
        state.put("tuneRegime", tune.regime)
        if (tune.vol != null) state.put("tuneVol", tune.vol)
    }

    private fun applyAdaptiveRegime(state: JSONObject) {
        if (!state.optBoolean("adaptiveMode", false)) {
            state.put("pauseEntries", false)
            return
        }
        val last = state.optLong("sentimentAt", 0L)
        if (System.currentTimeMillis() - last < 5 * 60_000L && state.has("pauseEntries")) return
        try {
            val hint = AutoTradeHttp.fetchSentimentHint()
            state.put("fearGreed", hint.fearGreed)
            state.put("btcChangePct", hint.btcChangePct)
            state.put("regime", hint.regime)
            state.put("pauseEntries", hint.pauseEntries)
            state.put("sentimentAt", System.currentTimeMillis())
            if (!hint.strategy.isNullOrBlank()) state.put("strategy", hint.strategy)
            state.put("regimeReason", hint.reason)
        } catch (_: Exception) {
            // Keep the last known regime if the live feed blips.
        }
    }

    private fun liveModeOn(state: JSONObject): Boolean = state.optBoolean("liveMode", false)

    private fun keysReady(state: JSONObject): Boolean {
        return state.optString("apiKey").isNotBlank() && state.optString("apiSecret").isNotBlank()
    }

    data class RefreshResult(
        val selectedPrice: Double,
        val selectedCloses: List<Double>,
        val freshSymbols: Set<String>,
        val fetchedSymbols: List<String>,
        val error: String? = null
    )

    fun symbolsToRefresh(pair: String, positions: JSONArray?): List<String> {
        val symbols = linkedSetOf<String>()
        val selected = pair.uppercase().ifBlank { "BTCUSDT" }
        symbols.add(selected)
        if (positions != null) {
            for (i in 0 until positions.length()) {
                val symbol = positions.optJSONObject(i)?.optString("symbol").orEmpty().uppercase()
                if (symbol.isNotBlank()) symbols.add(symbol)
            }
        }
        return symbols.toList()
    }

    fun refreshMarketPrices(
        state: JSONObject,
        pair: String,
        fetch: (String) -> AutoTradeHttp.MarketTick = { AutoTradeHttp.fetchMarket(it) }
    ): RefreshResult {
        val selected = pair.uppercase().ifBlank { "BTCUSDT" }
        val symbols = symbolsToRefresh(selected, state.optJSONArray("positions"))
        val fresh = linkedSetOf<String>()
        var selectedPrice = 0.0
        var selectedCloses = emptyList<Double>()
        var error: String? = null
        for (symbol in symbols) {
            try {
                val tick = fetch(symbol)
                if (tick.price > 0.0) {
                    putLastPrice(state, symbol, tick.price)
                    fresh.add(symbol)
                    if (symbol == selected) {
                        selectedPrice = tick.price
                        selectedCloses = tick.closes
                        appendTick(state, selected, tick.price)
                    }
                }
            } catch (err: Exception) {
                if (symbol == selected) error = err.message ?: "Price feed unavailable"
            }
        }
        return RefreshResult(
            selectedPrice = selectedPrice,
            selectedCloses = selectedCloses,
            freshSymbols = fresh,
            fetchedSymbols = symbols,
            error = error
        )
    }

    private fun resetDayIfNeeded(state: JSONObject) {
        val today = IstCalendar.dayKey()
        if (state.optString("dayKey") != today) {
            state.put("dayKey", today)
            state.put("dayPnl", 0.0)
            state.put("halted", false)
        }
    }

    private fun putLastPrice(state: JSONObject, symbol: String, price: Double) {
        val last = state.optJSONObject("lastPrices") ?: JSONObject()
        last.put(symbol, price)
        state.put("lastPrices", last)
    }

    private fun ticksOf(state: JSONObject, symbol: String): List<Double> {
        val ticks = state.optJSONObject("ticks")?.optJSONArray(symbol) ?: return emptyList()
        val out = mutableListOf<Double>()
        for (i in 0 until ticks.length()) {
            val value = ticks.optDouble(i, 0.0)
            if (value > 0.0) out.add(value)
        }
        return out
    }

    private fun appendTick(state: JSONObject, symbol: String, price: Double) {
        val all = state.optJSONObject("ticks") ?: JSONObject()
        val existing = all.optJSONArray(symbol) ?: JSONArray()
        val next = JSONArray()
        val start = max(0, existing.length() - 15)
        for (i in start until existing.length()) next.put(existing.optDouble(i))
        next.put(price)
        all.put(symbol, next)
        state.put("ticks", all)
    }

    fun rsiFromCloses(closes: List<Double>, period: Int = 14): Double? {
        if (closes.size < period + 1) return null
        var gains = 0.0
        var losses = 0.0
        for (i in closes.size - period until closes.size) {
            val delta = closes[i] - closes[i - 1]
            if (delta >= 0) gains += delta else losses -= delta
        }
        if (losses == 0.0) return 100.0
        val rs = gains / losses
        return 100.0 - 100.0 / (1.0 + rs)
    }

    private fun positions(state: JSONObject): JSONArray =
        state.optJSONArray("positions") ?: JSONArray().also { state.put("positions", it) }

    private fun managePositions(context: Context, state: JSONObject, freshSymbols: Set<String>) {
        val list = positions(state)
        val snapshot = mutableListOf<JSONObject>()
        for (i in 0 until list.length()) {
            list.optJSONObject(i)?.let { snapshot.add(it) }
        }
        for (pos in snapshot) {
            val symbol = pos.optString("symbol").uppercase()
            if (symbol.isBlank() || symbol !in freshSymbols) continue
            val px = state.optJSONObject("lastPrices")?.optDouble(symbol, 0.0) ?: 0.0
            if (px <= 0.0) continue
            val decision = AutoTradeRisk.evaluateExit(pos, px, state)
            if (decision.close) closePosition(context, state, decision.position, px, decision.reason ?: "sl")
        }
    }

    private fun runStrategy(
        context: Context,
        state: JSONObject,
        symbol: String,
        price: Double,
        rsi: Double?,
        closes: List<Double>
    ): String {
        val open = positions(state)
        for (i in 0 until open.length()) {
            if (open.optJSONObject(i)?.optString("symbol") == symbol) {
                return "Managing open $symbol · RSI ${rsiText(rsi)}"
            }
        }
        if (AutoTradeRisk.isCoolingDown(state, symbol)) {
            val mins = max(1L, AutoTradeRisk.remainingCooldownMs(state, symbol) / 60_000L)
            return "Cooldown after stop-loss · $symbol · ${mins}m left"
        }
        val ticks = ticksOf(state, symbol)
        if (ticks.size < 4) {
            return "Collecting ticks ${ticks.size}/4 · RSI ${rsiText(rsi)}"
        }
        val first = ticks.first()
        val change = ((price - first) / first) * 100.0
        val strategy = state.optString("strategy", "momentum")
        val trend = AutoTradeRisk.trendAllowsBuy(
            closes.ifEmpty { ticks },
            strategy,
            state.optBoolean("trendFilter", true)
        )
        if (strategy == "momentum" && (change >= 0.12 || (rsi != null && rsi >= 55.0 && change > 0.0))) {
            if (!trend.ok) return trend.reason
            openPosition(context, state, "buy", "momentum", price)
            return "Momentum signal · RSI ${rsiText(rsi)} · Δ ${"%.2f".format(change)}%"
        }
        if (strategy == "dip" && (change <= -0.18 || (rsi != null && rsi <= 35.0))) {
            if (!trend.ok) return trend.reason
            openPosition(context, state, "buy", "dip", price)
            return "Dip signal · RSI ${rsiText(rsi)} · Δ ${"%.2f".format(change)}%"
        }
        if (strategy == "grid") {
            if (change <= -0.1 || (rsi != null && rsi <= 40.0)) {
                if (!trend.ok) return trend.reason
                openPosition(context, state, "buy", "grid", price)
                return "Grid buy · RSI ${rsiText(rsi)}"
            }
            if (change >= 0.1 || (rsi != null && rsi >= 60.0)) {
                openPosition(context, state, "sell", "grid", price)
                return "Grid sell · RSI ${rsiText(rsi)}"
            }
        }
        return "No entry · RSI ${rsiText(rsi)} · Δ ${"%.2f".format(change)}%"
    }

    private fun rsiText(rsi: Double?): String = if (rsi == null) "n/a" else "%.1f".format(rsi)

    private fun openPosition(
        context: Context,
        state: JSONObject,
        side: String,
        reason: String,
        price: Double
    ) {
        if (state.optBoolean("halted", false)) return
        val symbol = state.optString("pair", "BTCUSDT")
        val list = positions(state)
        for (i in 0 until list.length()) {
            if (list.optJSONObject(i)?.optString("symbol") == symbol) return
        }
        if (price <= 0.0) return

        var fillPx = price
        var qty: Double
        var notional: Double
        var venue = "paper"

        if (liveModeOn(state)) {
            if (!keysReady(state)) {
                keepLiveAfterError(context, state, "Trade-only API key and secret are required. Live Mode stayed on.")
                return
            }
            try {
                if (side != "sell") {
                    val skip = skipLiveBuyIfBalanceLow(context, state, symbol)
                    if (skip) return
                }
                val fill = placeLive(state, symbol, if (side == "sell") "SELL" else "BUY", price)
                fillPx = fill.fillPrice
                qty = if (fill.executedQty > 0.0) fill.executedQty else quoteSize(state) / fillPx
                notional = if (fill.quoteQty > 0.0) fill.quoteQty else qty * fillPx
                venue = "live"
            } catch (err: Exception) {
                keepLiveAfterError(context, state, err)
                return
            }
        } else {
            notional = min(state.optDouble("size", 100.0), state.optDouble("cash", 1000.0))
            if (notional < 10.0) {
                state.put("botNote", "Paper balance is too low.")
                return
            }
            qty = notional / fillPx
            state.put("cash", state.optDouble("cash", 1000.0) - notional)
        }

        val pos = JSONObject()
            .put("id", "pos_${System.currentTimeMillis()}")
            .put("symbol", symbol)
            .put("side", side)
            .put("qty", qty)
            .put("entry", fillPx)
            .put("peak", fillPx)
            .put("notional", notional)
            .put("tp", state.optDouble("activeTp", state.optDouble("tp", AutoTradeRisk.DEFAULT_TP)))
            .put("sl", state.optDouble("activeSl", state.optDouble("sl", AutoTradeRisk.DEFAULT_SL)))
            .put("trail", state.optDouble("activeTrail", state.optDouble("trail", AutoTradeRisk.DEFAULT_TRAIL)))
            .put("trailEnabled", state.optBoolean("trailEnabled", true))
            .put("trailActivate", state.optDouble("trailActivate", AutoTradeRisk.DEFAULT_TRAIL_ACTIVATE))
            .put("beTrigger", state.optDouble("beTrigger", AutoTradeRisk.DEFAULT_BE_TRIGGER))
            .put("beOffset", state.optDouble("beOffset", AutoTradeRisk.DEFAULT_BE_OFFSET))
            .put("reason", reason)
            .put("venue", venue)
        AutoTradeRisk.updatePositionRisk(pos, fillPx, state)
        list.put(pos)
        state.put("positions", list)
        state.put("_bumped", true)
        notifyFill(
            context,
            state,
            side.uppercase(),
            symbol,
            fillPx,
            live = venue == "live",
            reason = reason
        )
    }

    private fun closePosition(
        context: Context,
        state: JSONObject,
        pos: JSONObject,
        priceHint: Double,
        reason: String
    ) {
        val venue = pos.optString("venue", "paper")
        var px = priceHint
        if (venue == "live" && !liveModeOn(state)) {
            state.put("botNote", "Turn Live Mode ON to close a live exchange position.")
            return
        }
        if (venue == "live" && liveModeOn(state)) {
            if (!keysReady(state)) {
                state.put("botNote", "Live Mode is on, but API keys are missing. Live position stays open.")
                return
            }
            try {
                val closeSide = if (pos.optString("side") == "buy") "SELL" else "BUY"
                val fill = placeLive(state, pos.optString("symbol"), closeSide, px, pos)
                if (fill.fillPrice > 0.0) px = fill.fillPrice
            } catch (err: Exception) {
                pingLiveFailure(
                    context,
                    state,
                    AutoTradeRisk.formatLiveFailure(true, "close ${pos.optString("symbol")}", err.message ?: "unknown error")
                )
                NotificationHub.showAlert(
                    context,
                    "shadow-bg-close-fail",
                    "SHADOW Auto-Trade",
                    "Live close failed. Position stays open. ${err.message ?: ""}".trim()
                )
                return
            }
        }

        val pnlInfo = AutoTradeRisk.realizedPnl(
            pos.optString("side", "buy"),
            pos.optDouble("entry"),
            px,
            pos.optDouble("qty"),
            pos.optDouble("notional")
        )
        val pnl = pnlInfo.netUsd
        if (venue != "live") {
            state.put("cash", state.optDouble("cash", 0.0) + pos.optDouble("notional") + pnl)
        }
        state.put("realized", state.optDouble("realized", 0.0) + pnl)
        state.put("dayPnl", state.optDouble("dayPnl", 0.0) + pnl)
        if (pnl >= 0.0) state.put("wins", state.optInt("wins", 0) + 1)
        else state.put("losses", state.optInt("losses", 0) + 1)
        if (reason == "sl") {
            AutoTradeRisk.markCooldown(
                state,
                pos.optString("symbol"),
                state.optDouble("activeCooldown", state.optDouble("cooldownHours", AutoTradeRisk.DEFAULT_COOLDOWN_HOURS))
            )
        }

        val remaining = JSONArray()
        val list = positions(state)
        val id = pos.optString("id")
        for (i in 0 until list.length()) {
            val row = list.optJSONObject(i) ?: continue
            if (row.optString("id") != id) remaining.put(row)
        }
        state.put("positions", remaining)

        val history = state.optJSONArray("history") ?: JSONArray()
        val trade = JSONObject()
            .put("symbol", pos.optString("symbol"))
            .put("side", pos.optString("side"))
            .put("entry", pos.optDouble("entry"))
            .put("exit", px)
            .put("pnl", pnl)
            .put("pnlPct", pnlInfo.netPct)
            .put("reason", reason)
            .put("venue", venue)
            .put("at", Instant.now().toString())
        val nextHistory = JSONArray().put(trade)
        for (i in 0 until min(history.length(), 79)) nextHistory.put(history.opt(i))
        state.put("history", nextHistory)

        val dayPnl = state.optDouble("dayPnl", 0.0)
        val maxLoss = abs(state.optDouble("dailyMaxLoss", 50.0))
        val target = abs(state.optDouble("dailyTarget", 40.0))
        if (dayPnl <= -maxLoss || dayPnl >= target) {
            state.put("halted", true)
            state.put("auto", false)
            AutoTradeHttp.sendTelegram(
                state.optString("telegramToken"),
                state.optString("telegramChatId"),
                "SHADOW [${if (venue == "live") "LIVE" else "PAPER"}] daily guard hit. Day PnL ${"%.2f".format(dayPnl)} USDT."
            )
            NotificationHub.showAlert(
                context,
                "shadow-bg-daily-guard",
                "SHADOW Auto-Trade halted",
                "Daily guard hit. Day PnL ${"%.2f".format(dayPnl)} USDT."
            )
        }
        state.put("_bumped", true)
        notifyFill(
            context,
            state,
            if (pos.optString("side") == "buy") "SELL" else "BUY",
            pos.optString("symbol"),
            px,
            live = venue == "live",
            reason = reason,
            entry = pos.optDouble("entry"),
            exit = px,
            pnlPct = pnlInfo.netPct,
            pnlUsd = pnlInfo.netUsd
        )
    }

    private fun quoteSize(state: JSONObject): Double {
        val size = state.optDouble("size", 100.0)
        val cap = state.optDouble("maxOrderUsdt", 50.0)
        return min(size, cap).coerceAtLeast(AutoTradeRisk.MIN_NOTIONAL)
    }

    private fun placeLive(
        state: JSONObject,
        symbol: String,
        side: String,
        price: Double,
        pos: JSONObject? = null
    ): AutoTradeHttp.LiveFill {
        val quote = if (pos != null) {
            val notional = pos.optDouble("notional", 0.0)
            if (notional >= AutoTradeRisk.MIN_NOTIONAL) notional else quoteSize(state)
        } else {
            quoteSize(state)
        }
        val payload = JSONObject()
            .put("exchange", state.optString("exchange", "binance"))
            .put("apiKey", state.optString("apiKey"))
            .put("apiSecret", state.optString("apiSecret"))
            .put("symbol", symbol)
            .put("side", side)
            .put("quoteOrderQty", quote)
            .put("maxOrderUsdt", state.optDouble("maxOrderUsdt", 50.0))
            .put("price", price)
            .put("dayPnl", state.optDouble("dayPnl", 0.0))
            .put("clientOrderId", "shadow_${System.currentTimeMillis().toString(36)}_${symbol.lowercase()}")
            .put("dailyMaxLoss", state.optDouble("dailyMaxLoss", 50.0))
        return AutoTradeHttp.placeLiveOrder(payload)
    }

    private fun skipLiveBuyIfBalanceLow(context: Context, state: JSONObject, symbol: String): Boolean {
        return try {
            val payload = JSONObject()
                .put("exchange", state.optString("exchange", "binance"))
                .put("apiKey", state.optString("apiKey"))
                .put("apiSecret", state.optString("apiSecret"))
                .put("symbol", symbol)
            val bal = AutoTradeHttp.fetchSpotBalance(payload)
            state.put("spotUsdt", bal.usdtFree)
            state.put("spotMinNotional", bal.minNotional)
            if (bal.belowMinimum || bal.usdtFree < bal.minNotional) {
                state.put(
                    "botNote",
                    "Live BUY waiting · Spot USDT ${"%.3f".format(bal.usdtFree)} < ${"%.2f".format(bal.minNotional)} minimum."
                )
                pingBalanceFailure(context, state, AutoTradeRisk.formatMinBalance(bal.usdtFree, bal.minNotional))
                true
            } else {
                false
            }
        } catch (_: Exception) {
            // Backend live-order still sizes and rejects doomed orders.
            false
        }
    }

    private fun keepLiveAfterError(context: Context, state: JSONObject, err: Exception) {
        keepLiveAfterError(context, state, err.message ?: "Live order rejected.", err as? AutoTradeHttp.LiveOrderException)
    }

    private fun keepLiveAfterError(
        context: Context,
        state: JSONObject,
        reason: String,
        liveErr: AutoTradeHttp.LiveOrderException? = null
    ) {
        val balanceSkip = liveErr?.code == "INSUFFICIENT_MIN_NOTIONAL" ||
            reason.contains("5.50") ||
            reason.contains("minimum", ignoreCase = true) ||
            reason.contains("insufficient", ignoreCase = true)
        state.put(
            "botNote",
            if (balanceSkip) "Live BUY waiting · $reason" else "Live order failed. Live Mode stayed on. $reason"
        )
        state.put("_bumped", true)
        if (balanceSkip) {
            pingBalanceFailure(
                context,
                state,
                AutoTradeRisk.formatMinBalance(
                    liveErr?.availableUsdt ?: state.optDouble("spotUsdt", 0.0),
                    liveErr?.minNotional ?: AutoTradeRisk.MIN_NOTIONAL
                )
            )
        } else {
            pingLiveFailure(context, state, AutoTradeRisk.formatLiveFailure(true, "order", reason))
        }
        NotificationHub.showAlert(
            context,
            "shadow-bg-live-fail",
            "SHADOW [LIVE] order skipped",
            reason.take(180)
        )
    }

    private fun pingLiveFailure(context: Context, state: JSONObject, text: String) {
        val now = System.currentTimeMillis()
        val last = AutoTradeStore.liveErrorAlertAt(context)
        if (now - last < LIVE_ERROR_COOLDOWN_MS) return
        AutoTradeStore.markLiveErrorAlert(context, now)
        AutoTradeHttp.sendTelegram(
            state.optString("telegramToken"),
            state.optString("telegramChatId"),
            text
        )
    }

    private fun pingBalanceFailure(context: Context, state: JSONObject, text: String) {
        val now = System.currentTimeMillis()
        val last = AutoTradeStore.balanceAlertAt(context)
        if (now - last < BALANCE_ERROR_COOLDOWN_MS) return
        AutoTradeStore.markBalanceAlert(context, now)
        AutoTradeHttp.sendTelegram(
            state.optString("telegramToken"),
            state.optString("telegramChatId"),
            text
        )
    }

    private fun notifyFill(
        context: Context,
        state: JSONObject,
        side: String,
        symbol: String,
        price: Double,
        live: Boolean = true,
        reason: String? = null,
        entry: Double? = null,
        exit: Double? = null,
        pnlPct: Double? = null,
        pnlUsd: Double? = null
    ) {
        val text = AutoTradeRisk.formatTradeAlert(
            live = live,
            background = true,
            side = side,
            symbol = symbol,
            price = price,
            reason = reason,
            entry = entry,
            exit = exit,
            pnlPct = pnlPct,
            pnlUsd = pnlUsd
        )
        NotificationHub.showAlert(context, "shadow-bg-trade-${System.currentTimeMillis()}", "SHADOW BG Trade", text)
        AutoTradeHttp.sendTelegram(
            state.optString("telegramToken"),
            state.optString("telegramChatId"),
            text
        )
    }

    private fun unrealized(state: JSONObject): Double {
        val list = positions(state)
        var sum = 0.0
        for (i in 0 until list.length()) {
            val pos = list.optJSONObject(i) ?: continue
            val px = state.optJSONObject("lastPrices")?.optDouble(pos.optString("symbol"), pos.optDouble("entry"))
                ?: pos.optDouble("entry")
            val dir = if (pos.optString("side") == "buy") 1.0 else -1.0
            sum += (px - pos.optDouble("entry")) * pos.optDouble("qty") * dir
        }
        return sum
    }
}
