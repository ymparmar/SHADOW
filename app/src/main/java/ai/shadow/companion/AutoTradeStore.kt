package ai.shadow.companion

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

object AutoTradeStore {
    const val PREFS = "shadow_autotrade_v1"
    private const val KEY_SNAPSHOT = "snapshot"
    private const val KEY_RUNNING = "running"
    private const val KEY_REVISION = "native_revision"
    private const val KEY_UPDATED_AT = "updated_at"
    private const val KEY_LIVE_ERROR_AT = "live_error_alert_at"
    private const val KEY_BALANCE_ERROR_AT = "live_balance_alert_at"
    private const val KEY_LAST_PRICE = "last_price"
    private const val KEY_BOT_NOTE = "bot_note"
    private const val KEY_LAST_SCAN = "last_scan_at"
    private const val KEY_HOLD_ALERT = "hold_alert_at"

    private val lock = Any()

    fun prefs(context: Context) =
        context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun snapshot(context: Context): JSONObject = synchronized(lock) {
        val raw = prefs(context).getString(KEY_SNAPSHOT, null)
        val json = try {
            if (raw.isNullOrBlank()) JSONObject() else JSONObject(raw)
        } catch (_: Exception) {
            JSONObject()
        }
        json.put("running", isRunning(context))
        json.put("nativeRevision", revision(context))
        json.put("updatedAt", prefs(context).getLong(KEY_UPDATED_AT, 0L))
        json.put("lastPrice", prefs(context).getFloat(KEY_LAST_PRICE, 0f).toDouble())
        json.put("botNote", prefs(context).getString(KEY_BOT_NOTE, json.optString("botNote", "")) ?: "")
        json.put("lastScanAt", prefs(context).getLong(KEY_LAST_SCAN, json.optLong("lastScanAt", 0L)))
        json
    }

    fun publicState(context: Context): JSONObject = synchronized(lock) {
        val json = snapshot(context)
        json.remove("apiKey")
        json.remove("apiSecret")
        json.remove("telegramToken")
        json
    }

    fun isAutoEnabled(context: Context): Boolean = snapshot(context).optBoolean("auto", false)

    fun isRunning(context: Context): Boolean = prefs(context).getBoolean(KEY_RUNNING, false)

    fun setRunning(context: Context, running: Boolean) = synchronized(lock) {
        prefs(context).edit().putBoolean(KEY_RUNNING, running).apply()
    }

    fun revision(context: Context): Long = prefs(context).getLong(KEY_REVISION, 0L)

    fun liveErrorAlertAt(context: Context): Long = prefs(context).getLong(KEY_LIVE_ERROR_AT, 0L)

    fun markLiveErrorAlert(context: Context, at: Long = System.currentTimeMillis()) = synchronized(lock) {
        prefs(context).edit().putLong(KEY_LIVE_ERROR_AT, at).apply()
    }

    fun balanceAlertAt(context: Context): Long = prefs(context).getLong(KEY_BALANCE_ERROR_AT, 0L)

    fun markBalanceAlert(context: Context, at: Long = System.currentTimeMillis()) = synchronized(lock) {
        prefs(context).edit().putLong(KEY_BALANCE_ERROR_AT, at).apply()
    }

    fun lastHoldAlertAt(context: Context): Long = prefs(context).getLong(KEY_HOLD_ALERT, 0L)

    fun markHoldAlert(context: Context, at: Long = System.currentTimeMillis()) = synchronized(lock) {
        prefs(context).edit().putLong(KEY_HOLD_ALERT, at).apply()
    }

    fun applyWebConfig(context: Context, raw: String, forcePositions: Boolean): JSONObject = synchronized(lock) {
        val incoming = JSONObject(raw)
        val current = snapshot(context)
        val incomingRevision = incoming.optLong("nativeRevision", 0L)
        val nativeRevision = revision(context)
        val keepNativeTrades = !forcePositions && nativeRevision > incomingRevision && current.has("positions")

        val next = JSONObject(current.toString())
        copyConfig(incoming, next)
        if (!keepNativeTrades) {
            copyTradeState(incoming, next)
        }
        persistSnapshot(context, next, bumpRevision = false)
        next
    }

    fun saveEngineState(
        context: Context,
        state: JSONObject,
        lastPrice: Double,
        botNote: String,
        bumpRevision: Boolean
    ) = synchronized(lock) {
        persistSnapshot(context, state, bumpRevision)
        prefs(context).edit()
            .putFloat(KEY_LAST_PRICE, lastPrice.toFloat())
            .putString(KEY_BOT_NOTE, botNote.take(240))
            .putLong(KEY_LAST_SCAN, state.optLong("lastScanAt", System.currentTimeMillis()))
            .apply()
    }

    fun setAuto(context: Context, auto: Boolean) = synchronized(lock) {
        val state = snapshot(context)
        state.put("auto", auto)
        persistSnapshot(context, state, bumpRevision = false)
    }

    fun setLiveMode(context: Context, liveMode: Boolean) = synchronized(lock) {
        val state = snapshot(context)
        state.put("liveMode", liveMode)
        persistSnapshot(context, state, bumpRevision = false)
    }

    private fun persistSnapshot(context: Context, state: JSONObject, bumpRevision: Boolean) {
        val editor = prefs(context).edit()
        val now = System.currentTimeMillis()
        var revision = revision(context)
        if (bumpRevision) revision += 1
        state.put("nativeRevision", revision)
        state.put("updatedAt", now)
        editor.putString(KEY_SNAPSHOT, state.toString())
        editor.putLong(KEY_REVISION, revision)
        editor.putLong(KEY_UPDATED_AT, now)
        editor.apply()
    }

    private fun copyConfig(from: JSONObject, to: JSONObject) {
        val keys = listOf(
            "auto", "liveMode", "adaptiveMode", "pair", "strategy", "size", "tp", "sl", "trail",
            "trailEnabled", "trailActivate", "beTrigger", "beOffset", "cooldownHours", "trendFilter", "autoTune",
            "dailyMaxLoss", "dailyTarget", "maxOrderUsdt", "exchange", "apiKey",
            "apiSecret", "telegramToken", "telegramChatId"
        )
        for (key in keys) {
            if (from.has(key)) to.put(key, from.get(key))
        }
        if (!to.has("pair") || to.optString("pair").isBlank()) to.put("pair", "BTCUSDT")
        if (!to.has("strategy") || to.optString("strategy").isBlank()) to.put("strategy", "momentum")
        if (!to.has("exchange") || to.optString("exchange").isBlank()) to.put("exchange", "binance")
    }

    private fun copyTradeState(from: JSONObject, to: JSONObject) {
        val keys = listOf(
            "cash", "realized", "wins", "losses", "dayKey", "dayPnl", "halted",
            "positions", "history", "lastPrices", "ticks", "lastRsi", "botNote",
            "lastScanAt", "nextScanAt", "cooldowns", "spotUsdt", "spotMinNotional"
        )
        for (key in keys) {
            if (from.has(key)) to.put(key, from.get(key))
        }
        if (!to.has("positions")) to.put("positions", JSONArray())
        if (!to.has("history")) to.put("history", JSONArray())
        if (!to.has("cash")) to.put("cash", 1000.0)
        if (!to.has("dayPnl")) to.put("dayPnl", 0.0)
    }
}
