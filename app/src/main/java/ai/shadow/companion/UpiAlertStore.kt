package ai.shadow.companion

import android.content.Context
import org.json.JSONObject

object UpiAlertStore {
    private const val PREFS = "shadow_upi_alerts_v72"
    private const val KEY_TOKEN = "telegram_token"
    private const val KEY_CHAT = "telegram_chat"
    private const val KEY_INSTANT = "instant_telegram"
    private const val KEY_DAILY = "daily_summary"

    fun prefs(context: Context) =
        context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun applyWebConfig(context: Context, raw: String) {
        val json = try {
            JSONObject(raw)
        } catch (_: Exception) {
            return
        }
        val editor = prefs(context).edit()
        if (json.has("telegramToken")) editor.putString(KEY_TOKEN, json.optString("telegramToken"))
        if (json.has("telegramChatId")) editor.putString(KEY_CHAT, json.optString("telegramChatId"))
        if (json.has("instantTelegram")) editor.putBoolean(KEY_INSTANT, json.optBoolean("instantTelegram", false))
        if (json.has("dailySummary")) editor.putBoolean(KEY_DAILY, json.optBoolean("dailySummary", true))
        editor.apply()
        if (dailySummaryEnabled(context)) {
            UpiSummaryScheduler.schedule(context)
        } else {
            UpiSummaryScheduler.cancel(context)
        }
    }

    fun telegramToken(context: Context): String = prefs(context).getString(KEY_TOKEN, "") ?: ""

    fun telegramChatId(context: Context): String = prefs(context).getString(KEY_CHAT, "") ?: ""

    fun instantTelegramEnabled(context: Context): Boolean =
        prefs(context).getBoolean(KEY_INSTANT, false)

    fun dailySummaryEnabled(context: Context): Boolean =
        prefs(context).getBoolean(KEY_DAILY, true)

    fun telegramReady(context: Context): Boolean =
        telegramToken(context).isNotBlank() && telegramChatId(context).isNotBlank()
}
