package ai.shadow.companion

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

object PiTelegramStore {
    private const val PREFS = "shadow_telegram_pi_v86"
    val TOGGLES = listOf("morning", "live", "nudge", "evening", "weekly", "wrapped", "inbox", "actions")

    fun prefs(context: Context) =
        context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun token(context: Context): String {
        val upi = UpiAlertStore.telegramToken(context)
        if (upi.isNotBlank()) return upi
        return AutoTradeStore.snapshot(context).optString("telegramToken")
    }

    fun chatId(context: Context): String {
        val upi = UpiAlertStore.telegramChatId(context)
        if (upi.isNotBlank()) return upi
        return AutoTradeStore.snapshot(context).optString("telegramChatId")
    }

    fun ready(context: Context): Boolean = token(context).isNotBlank() && chatId(context).isNotBlank()

    fun toggle(context: Context, key: String): Boolean = prefs(context).getBoolean("tg_$key", true)

    fun setToggle(context: Context, key: String, on: Boolean) {
        if (key in TOGGLES) prefs(context).edit().putBoolean("tg_$key", on).apply()
    }

    fun offset(context: Context): Long = prefs(context).getLong("offset", 0L)

    fun setOffset(context: Context, offset: Long) {
        prefs(context).edit().putLong("offset", offset).apply()
    }

    fun primed(context: Context): Boolean = prefs(context).getBoolean("primed", false)

    fun setPrimed(context: Context) {
        prefs(context).edit().putBoolean("primed", true).apply()
    }

    fun lastLiveAt(context: Context): Long = prefs(context).getLong("last_live", 0L)

    fun markLive(context: Context) {
        prefs(context).edit().putLong("last_live", System.currentTimeMillis()).apply()
    }

    fun status(context: Context): JSONObject {
        val toggles = JSONObject()
        TOGGLES.forEach { toggles.put(it, toggle(context, it)) }
        return JSONObject()
            .put("connected", ready(context))
            .put("usingExisting", ready(context))
            .put("lastError", prefs(context).getString("last_error", "") ?: "")
            .put("queued", queue(context).length())
            .put("toggles", toggles)
    }

    fun note(context: Context, key: String, value: String) {
        prefs(context).edit().putString(key, value).apply()
    }

    fun queue(context: Context): JSONArray = try {
        JSONArray(prefs(context).getString("queue", "[]"))
    } catch (_: Exception) {
        JSONArray()
    }

    fun saveQueue(context: Context, rows: JSONArray) {
        prefs(context).edit().putString("queue", rows.toString()).apply()
    }

    fun enqueue(context: Context, item: JSONObject) {
        val rows = queue(context)
        rows.put(item)
        val trimmed = JSONArray()
        val start = maxOf(0, rows.length() - 40)
        for (i in start until rows.length()) trimmed.put(rows.optJSONObject(i))
        saveQueue(context, trimmed)
    }
}
