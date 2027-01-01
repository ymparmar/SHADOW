package ai.shadow.companion

import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar
import java.util.TimeZone

object AppUsageCollector {
    private val social = setOf(
        "com.instagram.android",
        "com.whatsapp",
        "com.whatsapp.w4b",
        "com.facebook.katana",
        "com.snapchat.android",
        "com.twitter.android",
        "com.google.android.youtube"
    )

    fun snapshot(context: Context): JSONObject {
        val allowed = UsageStatsHelper.hasPermission(context)
        val json = JSONObject().put("hasPermission", allowed)
        if (!allowed || !LifeStore.sourceOn(context, "usage")) {
            return json.put("todayMin", 0).put("weekMin", 0).put("apps", JSONArray()).put("pickups", 0)
        }
        val zone = TimeZone.getTimeZone("Asia/Kolkata")
        val now = System.currentTimeMillis()
        val startToday = startOfDay(zone, 0)
        val startWeek = startOfDay(zone, 6)
        val today = foreground(context, startToday, now)
        val week = foreground(context, startWeek, now)
        val events = events(context, startToday, now)
        val apps = JSONArray()
        today.entries.sortedByDescending { it.value }.take(8).forEach { (pkg, ms) ->
            apps.put(
                JSONObject()
                    .put("package", pkg)
                    .put("label", label(context, pkg))
                    .put("minutes", (ms / 60000L).toInt())
                    .put("social", pkg in social)
            )
        }
        val todayMin = (today.values.sum() / 60000L).toInt()
        val socialMin = today.filterKeys { it in social }.values.sum() / 60000L
        val payload = json
            .put("todayMin", todayMin)
            .put("weekMin", (week.values.sum() / 60000L).toInt())
            .put("socialShare", if (todayMin == 0) 0.0 else socialMin.toDouble() / todayMin.toDouble())
            .put("lateNightMin", events.lateNightMin)
            .put("pickups", events.pickups)
            .put("apps", apps)
            .put("topApp", apps.optJSONObject(0)?.optString("label").orEmpty())
            .put("peakSocialHour", events.peakSocialHour)
            .put("peakSocialApp", events.peakSocialApp)
            .put("hours", JSONArray(events.hours.toList()))
            .put("fetchedAt", now)
        LifeStore.saveUsage(context, IstCalendar.dayKey(now), payload)
        return payload
    }

    private data class EventStats(
        val pickups: Int,
        val lateNightMin: Int,
        val peakSocialHour: Int,
        val peakSocialApp: String,
        val hours: IntArray
    )

    private fun foreground(context: Context, start: Long, end: Long): Map<String, Long> {
        val manager = context.getSystemService(UsageStatsManager::class.java) ?: return emptyMap()
        val stats = manager.queryUsageStats(UsageStatsManager.INTERVAL_DAILY, start, end) ?: return emptyMap()
        val totals = mutableMapOf<String, Long>()
        for (row in stats) {
            if (row.totalTimeInForeground <= 0L) continue
            if (row.packageName == context.packageName) continue
            totals[row.packageName] = (totals[row.packageName] ?: 0L) + row.totalTimeInForeground
        }
        return totals
    }

    private fun events(context: Context, start: Long, end: Long): EventStats {
        val manager = context.getSystemService(UsageStatsManager::class.java)
            ?: return EventStats(0, 0, -1, "", IntArray(24))
        val usage = manager.queryEvents(start, end)
        val event = UsageEvents.Event()
        var pickups = 0
        var late = 0L
        var lastPkg = ""
        var lastAt = 0L
        val socialHours = IntArray(24)
        val hours = IntArray(24)
        while (usage.hasNextEvent()) {
            usage.getNextEvent(event)
            if (event.eventType == UsageEvents.Event.KEYGUARD_HIDDEN || event.eventType == UsageEvents.Event.SCREEN_INTERACTIVE) {
                pickups += 1
            }
            if (event.eventType == UsageEvents.Event.ACTIVITY_RESUMED) {
                if (lastPkg.isNotBlank() && lastAt > 0L) {
                    val hour = java.time.Instant.ofEpochMilli(lastAt).atZone(IstCalendar.ZONE).hour
                    val slice = (event.timeStamp - lastAt).coerceAtMost(30L * 60L * 1000L)
                    if (hour >= 23 || hour < 5) late += slice
                    if (lastPkg in social) socialHours[hour] += 1
                    hours[hour] += (slice / 60000L).toInt()
                }
                lastPkg = event.packageName ?: ""
                lastAt = event.timeStamp
            }
        }
        val peak = socialHours.indices.maxByOrNull { socialHours[it] } ?: -1
        val peakHour = if (peak >= 0 && socialHours[peak] > 0) peak else -1
        return EventStats(pickups, (late / 60000L).toInt(), peakHour, if (peakHour >= 0) "Social apps" else "", hours)
    }

    private fun label(context: Context, pkg: String): String {
        return try {
            val info = context.packageManager.getApplicationInfo(pkg, 0)
            context.packageManager.getApplicationLabel(info).toString()
        } catch (_: Exception) {
            pkg.substringAfterLast('.')
        }
    }

    private fun startOfDay(zone: TimeZone, daysAgo: Int): Long {
        return Calendar.getInstance(zone).apply {
            add(Calendar.DAY_OF_YEAR, -daysAgo)
            set(Calendar.HOUR_OF_DAY, 0)
            set(Calendar.MINUTE, 0)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }.timeInMillis
    }
}
