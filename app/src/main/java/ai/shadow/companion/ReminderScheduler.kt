package ai.shadow.companion

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import org.json.JSONObject

object ReminderScheduler {
    private const val PREFS = "shadow_reminders_v6"

    data class Reminder(
        val id: String,
        val title: String,
        val body: String,
        val intervalMinutes: Int,
        val frozen: Boolean
    )

    fun schedule(
        context: Context,
        id: String,
        title: String,
        body: String,
        intervalMinutes: Int,
        frozen: Boolean = false
    ) {
        val safeInterval = intervalMinutes.coerceIn(1, 24 * 60)
        val reminder = Reminder(
            id = id,
            title = title.ifBlank { "SHADOW Reminder" },
            body = body.ifBlank { "Reminder from SHADOW" },
            intervalMinutes = safeInterval,
            frozen = frozen
        )
        save(context, reminder)
        arm(context, reminder, firstDelayMs = 2_000L)
        if (frozen) {
            NotificationHub.showSticky(context, reminder.id, reminder.title, reminder.body)
        }
    }

    fun cancel(context: Context, id: String) {
        val alarm = context.getSystemService(AlarmManager::class.java)
        alarm.cancel(pending(context, id))
        prefs(context).edit().remove(id).apply()
        NotificationHub.cancel(context, id)
    }

    fun rescheduleAll(context: Context) {
        NotificationHub.ensureChannels(context)
        for (reminder in all(context)) {
            arm(context, reminder, firstDelayMs = reminder.intervalMinutes * 60_000L)
            if (reminder.frozen) {
                NotificationHub.showSticky(context, reminder.id, reminder.title, reminder.body)
            }
        }
    }

    fun onAlarm(context: Context, id: String) {
        val reminder = get(context, id) ?: return
        NotificationHub.showAlert(context, reminder.id, reminder.title, reminder.body)
        if (reminder.frozen) {
            NotificationHub.showSticky(context, reminder.id, reminder.title, reminder.body)
        }
        arm(context, reminder, firstDelayMs = reminder.intervalMinutes * 60_000L)
    }

    private fun arm(context: Context, reminder: Reminder, firstDelayMs: Long) {
        val triggerAt = System.currentTimeMillis() + firstDelayMs.coerceAtLeast(1_000L)
        val alarm = context.getSystemService(AlarmManager::class.java)
        val pending = pending(context, reminder.id)
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !alarm.canScheduleExactAlarms()) {
                alarm.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pending)
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                alarm.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pending)
            } else {
                alarm.setExact(AlarmManager.RTC_WAKEUP, triggerAt, pending)
            }
        } catch (_: SecurityException) {
            alarm.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pending)
        }
    }

    private fun pending(context: Context, id: String): PendingIntent {
        val intent = Intent(context, ReminderReceiver::class.java).apply {
            action = ReminderReceiver.ACTION_FIRE
            putExtra(ReminderReceiver.EXTRA_ID, id)
        }
        return PendingIntent.getBroadcast(
            context,
            NotificationHub.notificationId(id),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    private fun prefs(context: Context) =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    private fun save(context: Context, reminder: Reminder) {
        val json = JSONObject()
            .put("id", reminder.id)
            .put("title", reminder.title)
            .put("body", reminder.body)
            .put("intervalMinutes", reminder.intervalMinutes)
            .put("frozen", reminder.frozen)
            .toString()
        prefs(context).edit().putString(reminder.id, json).apply()
    }

    private fun get(context: Context, id: String): Reminder? {
        val raw = prefs(context).getString(id, null) ?: return null
        return parse(raw)
    }

    private fun all(context: Context): List<Reminder> {
        return prefs(context).all.values.mapNotNull { value ->
            parse(value as? String ?: return@mapNotNull null)
        }
    }

    private fun parse(raw: String): Reminder? {
        return try {
            val json = JSONObject(raw)
            Reminder(
                id = json.getString("id"),
                title = json.optString("title"),
                body = json.optString("body"),
                intervalMinutes = json.optInt("intervalMinutes", 15).coerceIn(1, 24 * 60),
                frozen = json.optBoolean("frozen", false)
            )
        } catch (_: Exception) {
            null
        }
    }
}
