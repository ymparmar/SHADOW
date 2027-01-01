package ai.shadow.companion

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import java.time.ZonedDateTime

object PiDelivery {
    fun tick(context: Context) {
        val prefs = LifeStore.prefs(context)
        if (!prefs.getBoolean("auto_mode", false)) return
        HealthConnectReader.refresh(context)
        val now = ZonedDateTime.now(IstCalendar.ZONE)
        val hour = now.hour
        val day = IstCalendar.dayKey()
        val quiet = hour >= 23 || hour < 7
        if (!quiet && hour >= 8 && prefs.getBoolean("brief_morning", true) && prefs.getString("sent_morning", "") != day) {
            post(context, "morning", "SHADOW morning brief", morning(context))
            prefs.edit().putString("sent_morning", day).apply()
        }
        if (!quiet && hour >= 21 && prefs.getBoolean("brief_evening", true) && prefs.getString("sent_evening", "") != day) {
            post(context, "evening", "SHADOW evening summary", evening(context))
            prefs.edit().putString("sent_evening", day).apply()
        }
        if (!quiet && now.dayOfWeek.value == 7 && hour >= 10 && prefs.getBoolean("brief_weekly", true) && prefs.getString("sent_weekly", "") != day) {
            post(context, "weekly", "SHADOW weekly report", weekly(context))
            prefs.edit().putString("sent_weekly", day).apply()
        }
        if (prefs.getBoolean("brief_nudge", true)) maybeNudge(context, hour, day)
        maybeLongSession(context)
        ShadowWidgetProvider.refresh(context)
        schedule(context)
    }

    fun schedule(context: Context) {
        if (!LifeStore.prefs(context).getBoolean("auto_mode", false)) return
        val alarm = context.getSystemService(AlarmManager::class.java) ?: return
        scheduleAt(context, alarm, 8, 0, "morning", 81)
        scheduleAt(context, alarm, 21, 0, "evening", 82)
        scheduleSunday(context, alarm)
    }

    fun morning(context: Context): String {
        val snap = LifeSnapshot.build(context)
        val sleep = snap.optJSONObject("auto")?.optJSONObject("sleep")
        val sleepText = if (sleep == null) {
            "Sleep estimate is still collecting."
        } else {
            "Sleep ${sleep.optInt("durationMin") / 60}h ${sleep.optInt("durationMin") % 60}m, confidence ${sleep.optInt("confidence")}% from ${sleep.optString("source")}."
        }
        val events = PassiveCollector.snapshot(context).optJSONArray("calendar")
        val next = events?.optJSONObject(0)?.optString("title").orEmpty()
        val calendar = if (next.isBlank()) "No calendar event loaded." else "Next: $next."
        val steps = snap.optJSONObject("passive")?.opt("steps")
        val stepText = if (steps == null || steps == org.json.JSONObject.NULL) "" else " Yesterday is closed; steps start again today."
        return "$sleepText $calendar$stepText"
    }

    fun evening(context: Context): String {
        val auto = LifeSnapshot.build(context).optJSONObject("auto")
        val diary = auto?.optString("diary").orEmpty().ifBlank { "Collecting today's phone signals." }
        val suggestion = auto?.optJSONArray("suggestions")?.optJSONObject(0)
        val extra = if (suggestion == null) "" else " ${suggestion.optString("text")} Confidence ${suggestion.optInt("confidence")}%."
        return diary + extra
    }

    fun weekly(context: Context): String {
        val snap = LifeSnapshot.build(context)
        val week = snap.optJSONObject("sleepWeek")
        val auto = snap.optJSONObject("auto")
        val nights = week?.optInt("nights") ?: 0
        if (nights < 3) return "Weekly report is waiting for 3 nights of sleep data. ${auto?.optString("diary").orEmpty()}"
        return "This week sleep averaged ${week?.optInt("averageMin")} min across $nights nights, consistency ${week?.optInt("consistency")}%. ${auto?.optString("diary").orEmpty()}"
    }

    private fun maybeNudge(context: Context, hour: Int, day: String) {
        val prefs = LifeStore.prefs(context)
        if (prefs.getString("sent_nudge", "") == day) return
        val usage = AppUsageCollector.snapshot(context)
        val text = AutoInfer.nudge(
            screenMin = usage.optInt("todayMin").takeIf { usage.optBoolean("hasPermission") },
            stillMin = SleepSignals.stillMinutes(context),
            lateNightMin = usage.optInt("lateNightMin").takeIf { usage.optBoolean("hasPermission") },
            hour = hour
        ) ?: return
        post(context, "nudge", "SHADOW nudge", text)
        prefs.edit().putString("sent_nudge", day).apply()
    }

    private fun maybeLongSession(context: Context) {
        val usage = AppUsageCollector.snapshot(context)
        if (!usage.optBoolean("hasPermission")) return
        val top = usage.optJSONArray("apps")?.optJSONObject(0) ?: return
        val minutes = top.optInt("minutes")
        if (minutes < 45) return
        val day = IstCalendar.dayKey()
        val prefs = LifeStore.prefs(context)
        val key = "tg_session_${top.optString("label")}"
        if (prefs.getString(key, "") == day) return
        prefs.edit().putString(key, day).apply()
        PiTelegram.deliver(context, "live", "Long session", "${top.optString("label")} is at $minutes min today.")
    }

    private fun scheduleAt(context: Context, alarm: AlarmManager, hour: Int, minute: Int, kind: String, code: Int) {
        var next = ZonedDateTime.now(IstCalendar.ZONE).withHour(hour).withMinute(minute).withSecond(0).withNano(0)
        if (!next.isAfter(ZonedDateTime.now(IstCalendar.ZONE))) next = next.plusDays(1)
        val pending = PendingIntent.getBroadcast(
            context,
            code,
            Intent(context, PiAlarmReceiver::class.java).setAction("ai.shadow.companion.PI_$kind"),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        alarm.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next.toInstant().toEpochMilli(), pending)
    }

    private fun scheduleSunday(context: Context, alarm: AlarmManager) {
        var next = ZonedDateTime.now(IstCalendar.ZONE).withHour(10).withMinute(0).withSecond(0).withNano(0)
        while (next.dayOfWeek.value != 7 || !next.isAfter(ZonedDateTime.now(IstCalendar.ZONE))) next = next.plusDays(1)
        val pending = PendingIntent.getBroadcast(
            context,
            83,
            Intent(context, PiAlarmReceiver::class.java).setAction("ai.shadow.companion.PI_weekly"),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        alarm.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next.toInstant().toEpochMilli(), pending)
    }

    private fun post(context: Context, id: String, title: String, body: String) {
        NotificationHub.ensureChannels(context)
        val launch = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra("open", "pi")
        }
        val pending = PendingIntent.getActivity(context, id.hashCode(), launch, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val notification = NotificationCompat.Builder(context, NotificationHub.CHANNEL_ALERTS)
            .setSmallIcon(R.drawable.ic_stat_shadow)
            .setContentTitle(title)
            .setContentText(body.take(140))
            .setStyle(NotificationCompat.BigTextStyle().bigText(body.take(400)))
            .setContentIntent(pending)
            .setAutoCancel(true)
            .build()
        NotificationHub.notify(context, NotificationHub.notificationId("pi-$id"), notification)
        PresenceStore.save(context, org.json.JSONObject().put("line", body.take(120)).toString())
        val kind = when (id) {
            "morning" -> "morning"
            "evening" -> "evening"
            "weekly" -> "weekly"
            else -> "nudge"
        }
        val extra = if (id == "evening") " ${nextPlan(context)}" else ""
        PiTelegram.deliver(context, kind, title, body + extra)
    }

    private fun nextPlan(context: Context): String {
        val sleep = LifeSnapshot.build(context).optJSONObject("auto")?.optJSONObject("sleep")
        val wake = sleep?.optString("wakeIst").orEmpty()
        return if (wake.isBlank()) "Next-day plan is still collecting." else "Next plan: wake near $wake."
    }
}

class PiAlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        PiDelivery.tick(context.applicationContext)
    }
}
