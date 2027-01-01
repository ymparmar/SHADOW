package ai.shadow.companion

import android.content.Context

object PiNativeActions {
    fun apply(context: Context, rule: String): String {
        val snap = LifeSnapshot.build(context)
        val suggestion = snap.optJSONObject("auto")?.optJSONArray("suggestions")?.optJSONObject(0)?.optString("text")
            ?.ifBlank { null }
            ?: "Check today's P.I. suggestion."
        val id = "tg_${rule}_${System.currentTimeMillis()}"
        val at = System.currentTimeMillis() + 15 * 60 * 1000L
        ReminderScheduler.scheduleAt(context, id, suggestion.take(80), suggestion, at)
        LifeStore.prefs(context).edit().putString("tg_last_action", id).apply()
        PiTelegram.deliver(context, "actions", "Applied", suggestion)
        return "Applied. Reminder set for 15 minutes: $suggestion"
    }

    fun snooze(context: Context, rule: String): String {
        val id = "tg_snooze_${rule}_${System.currentTimeMillis()}"
        ReminderScheduler.scheduleAt(context, id, "P.I. snoozed reminder", "Snoozed from Telegram.", System.currentTimeMillis() + 30 * 60 * 1000L)
        return "Snoozed for 30 minutes."
    }

    fun undo(context: Context, rule: String): String {
        val id = LifeStore.prefs(context).getString("tg_last_action", "") ?: ""
        if (id.isBlank()) return "Nothing to undo."
        ReminderScheduler.cancel(context, id)
        LifeStore.prefs(context).edit().remove("tg_last_action").apply()
        return "Undid the last Telegram action."
    }
}
